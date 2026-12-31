/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V5.0 Privacy-Preserving Merkle-Sum Solvency Attestor (op-solvency/5.0).
 * Commits isolated CB and NCB user liabilities in pure integer BigInt micro-units
 * without exposing raw account identifiers or individual balances.
 *
 * Guarantees:
 *   - Rejects any negative leaf balance with ERR_NEGATIVE_LIABILITY_LEAF
 *   - Computes exact CB, NCB, and USD liability totals via BigInt Merkle-sum nodes
 *   - Trips CIRCUIT_BREAKER_OPEN automatically when reserveCoverageBps < MIN_RESERVE_BPS (10,000n)
 *   - AI_DIRECT_SIGNING = false and EXECUTION_MODE = "SIMULATION / SANDBOX"
 *   - Zero IEEE-754 floating-point math
 */

import {
  AI_DIRECT_SIGNING,
  BPS_DENOMINATOR,
  canonicalJsonStringify,
  type CircuitBreakerState,
  computeUsdMicroFromMicroPi,
  EXECUTION_MODE,
  MIN_RESERVE_BPS,
  PEG_USD_MICRO,
  type ProvenanceClass,
  sha256Hex,
  type StructuredError,
} from "../../shared/src/index.ts";

export const ERR_NEGATIVE_LIABILITY_LEAF = "ERR_NEGATIVE_LIABILITY_LEAF" as const;
export const ERR_EMPTY_LIABILITY_SET = "ERR_EMPTY_LIABILITY_SET" as const;
export const ERR_INVALID_RESERVE_VALUE = "ERR_INVALID_RESERVE_VALUE" as const;

export interface LiabilityAccountInput {
  readonly rawAccountId: string;
  readonly provenanceClass: ProvenanceClass;
  readonly balanceMicroPi: bigint;
}

export interface SolvencyMerkleNode {
  readonly hash: string;
  readonly cbSumMicroPi: bigint;
  readonly ncbSumMicroPi: bigint;
}

export interface SolvencyInclusionProof {
  readonly commitmentId: string;
  readonly leafHash: string;
  readonly provenanceClass: ProvenanceClass;
  readonly siblings: ReadonlyArray<{
    readonly position: "LEFT" | "RIGHT";
    readonly hash: string;
    readonly cbSumMicroPi: string;
    readonly ncbSumMicroPi: string;
  }>;
}

export interface SolvencyCommitmentV5 {
  readonly schema: "op-solvency/5.0";
  readonly mode: "SIMULATION / SANDBOX";
  readonly aiDirectSigning: false;
  readonly epoch: number;
  readonly timestampIso: string;
  readonly leafCount: number;
  readonly merkleSumRootHash: string;
  readonly totalCbLiabilityMicroPi: string;
  readonly totalNcbLiabilityMicroPi: string;
  readonly requiredPayoutLiabilitiesUsdMicro: string;
  readonly verifiedReservesUsdMicro: string;
  readonly pegUsdMicro: string;
  readonly reserveCoverageBps: string;
  readonly minReserveBps: string;
  readonly circuitBreakerState: CircuitBreakerState;
  readonly fiatPayoutPermitted: boolean;
  readonly nonNegativeLeavesVerified: true;
  readonly anonymizedLeafHashes: ReadonlyArray<string>;
  readonly contentDigestSha256: string;
}

export interface SolvencyAttestationResult {
  readonly ok: boolean;
  readonly commitment?: SolvencyCommitmentV5;
  readonly error?: StructuredError;
}

export function createSampleSolvencyAccounts(): ReadonlyArray<LiabilityAccountInput> {
  return [
    { rawAccountId: "acct-kuningan-coop-01", provenanceClass: "CB", balanceMicroPi: 1_500_000n },
    { rawAccountId: "acct-merchant-jkt-02", provenanceClass: "CB", balanceMicroPi: 2_000_000n },
    { rawAccountId: "acct-custodian-sg-03", provenanceClass: "CB", balanceMicroPi: 500_000n },
    { rawAccountId: "acct-cex-float-04", provenanceClass: "NCB", balanceMicroPi: 750_000n },
    { rawAccountId: "acct-cex-arb-05", provenanceClass: "NCB", balanceMicroPi: 1_250_000n },
  ];
}

function hashSolvencyLeaf(
  accountId: string,
  provenanceClass: ProvenanceClass,
  balanceMicroPi: bigint,
  salt: string
): SolvencyMerkleNode {
  const blindedCommitment = sha256Hex(`ORION-SOLV-ID|${salt}|${accountId}`);
  const cbSum = provenanceClass === "CB" ? balanceMicroPi : 0n;
  const ncbSum = provenanceClass === "NCB" ? balanceMicroPi : 0n;
  const hash = sha256Hex(
    `ORION-SOLV-LEAF-V5|${blindedCommitment}|${provenanceClass}|${cbSum.toString(10)}|${ncbSum.toString(10)}`
  );
  return { hash, cbSumMicroPi: cbSum, ncbSumMicroPi: ncbSum };
}

function hashSolvencyParent(
  left: SolvencyMerkleNode,
  right: SolvencyMerkleNode
): SolvencyMerkleNode {
  const cbSumMicroPi = left.cbSumMicroPi + right.cbSumMicroPi;
  const ncbSumMicroPi = left.ncbSumMicroPi + right.ncbSumMicroPi;
  const hash = sha256Hex(
    `ORION-SOLV-NODE-V5|${left.hash}|${left.cbSumMicroPi.toString(10)}|${left.ncbSumMicroPi.toString(10)}|${right.hash}|${right.cbSumMicroPi.toString(10)}|${right.ncbSumMicroPi.toString(10)}`
  );
  return { hash, cbSumMicroPi, ncbSumMicroPi };
}

/**
 * Builds an anonymized Merkle-sum liability tree and evaluates Proof-of-Reserve
 * coverage strictly in integer BigInt micro-units.
 */
export function buildZkSolvencyCommitment(input: {
  readonly epoch: number;
  readonly timestampIso: string;
  readonly accounts: ReadonlyArray<LiabilityAccountInput>;
  readonly verifiedReservesUsdMicro: bigint;
  readonly pegUsdMicro?: bigint;
  readonly salt?: string;
}): SolvencyAttestationResult {
  if (input.accounts.length === 0) {
    return {
      ok: false,
      error: {
        code: ERR_EMPTY_LIABILITY_SET,
        message: "Cannot build op-solvency/5.0 commitment from an empty liability account set.",
      },
    };
  }

  if (input.verifiedReservesUsdMicro < 0n) {
    return {
      ok: false,
      error: {
        code: ERR_INVALID_RESERVE_VALUE,
        message: "verifiedReservesUsdMicro must be non-negative.",
      },
    };
  }

  const salt = input.salt ?? `ORION-SALT-EPOCH-${input.epoch}`;
  const pegUsdMicro = input.pegUsdMicro ?? PEG_USD_MICRO;

  // Enforce strict non-negativity on EVERY leaf so hidden negative balances cannot inflate coverage
  const leaves: SolvencyMerkleNode[] = [];
  for (let i = 0; i < input.accounts.length; i += 1) {
    const acct = input.accounts[i];
    if (!acct) continue;
    if (acct.balanceMicroPi < 0n) {
      return {
        ok: false,
        error: {
          code: ERR_NEGATIVE_LIABILITY_LEAF,
          message: `Rejected liability leaf #${i}: balanceMicroPi (${acct.balanceMicroPi.toString(10)}) is negative. Hidden negative leaves cannot inflate Proof-of-Reserve coverage.`,
          details: {
            leafIndex: String(i),
            provenanceClass: acct.provenanceClass,
            balanceMicroPi: acct.balanceMicroPi.toString(10),
          },
        },
      };
    }
    leaves.push(
      hashSolvencyLeaf(acct.rawAccountId, acct.provenanceClass, acct.balanceMicroPi, salt)
    );
  }

  // Construct Merkle-sum tree bottom-up
  let level: SolvencyMerkleNode[] = [...leaves];
  while (level.length > 1) {
    const nextLevel: SolvencyMerkleNode[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      if (!left) continue;
      const right = level[i + 1] ?? {
        hash: sha256Hex(`ORION-SOLV-PAD-V5|${left.hash}`),
        cbSumMicroPi: 0n,
        ncbSumMicroPi: 0n,
      };
      nextLevel.push(hashSolvencyParent(left, right));
    }
    level = nextLevel;
  }

  const rootNode = level[0];
  if (!rootNode) {
    return {
      ok: false,
      error: {
        code: ERR_EMPTY_LIABILITY_SET,
        message: "Failed to produce Merkle-sum root node.",
      },
    };
  }

  const requiredLiabilitiesUsdMicro = computeUsdMicroFromMicroPi(
    rootNode.cbSumMicroPi,
    pegUsdMicro
  );

  // Pure BigInt basis-point coverage calculation:
  // If required CB payout liabilities are 0n, coverage is saturated at 10_000n bps only when reserves >= 0n.
  const reserveCoverageBps =
    requiredLiabilitiesUsdMicro === 0n
      ? MIN_RESERVE_BPS
      : (input.verifiedReservesUsdMicro * BPS_DENOMINATOR) /
        requiredLiabilitiesUsdMicro;

  const circuitBreakerState: CircuitBreakerState =
    reserveCoverageBps >= MIN_RESERVE_BPS ? "CLOSED" : "CIRCUIT_BREAKER_OPEN";

  const body = {
    schema: "op-solvency/5.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    epoch: input.epoch,
    timestampIso: input.timestampIso,
    leafCount: leaves.length,
    merkleSumRootHash: rootNode.hash,
    totalCbLiabilityMicroPi: rootNode.cbSumMicroPi.toString(10),
    totalNcbLiabilityMicroPi: rootNode.ncbSumMicroPi.toString(10),
    requiredPayoutLiabilitiesUsdMicro: requiredLiabilitiesUsdMicro.toString(10),
    verifiedReservesUsdMicro: input.verifiedReservesUsdMicro.toString(10),
    pegUsdMicro: pegUsdMicro.toString(10),
    reserveCoverageBps: reserveCoverageBps.toString(10),
    minReserveBps: MIN_RESERVE_BPS.toString(10),
    circuitBreakerState,
    fiatPayoutPermitted: circuitBreakerState === "CLOSED",
    nonNegativeLeavesVerified: true as const,
    anonymizedLeafHashes: leaves.map((l) => l.hash),
  };

  return {
    ok: true,
    commitment: {
      ...body,
      contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
    },
  };
}

/**
 * Re-verifies the content digest and non-negativity / reserve threshold invariants
 * of an exported op-solvency/5.0 commitment.
 */
export function verifyZkSolvencyCommitment(
  commitment: SolvencyCommitmentV5
): { readonly valid: boolean; readonly reason: string } {
  if (commitment.aiDirectSigning !== false) {
    return { valid: false, reason: "aiDirectSigning must be false." };
  }
  if (commitment.mode !== EXECUTION_MODE) {
    return { valid: false, reason: `mode must equal ${EXECUTION_MODE}.` };
  }
  if (BigInt(commitment.totalCbLiabilityMicroPi) < 0n || BigInt(commitment.totalNcbLiabilityMicroPi) < 0n) {
    return { valid: false, reason: "Aggregate liabilities must be non-negative." };
  }
  const { contentDigestSha256, ...body } = commitment;
  const expectedDigest = sha256Hex(canonicalJsonStringify(body));
  if (expectedDigest !== contentDigestSha256) {
    return { valid: false, reason: "contentDigestSha256 mismatch." };
  }
  const coverage = BigInt(commitment.reserveCoverageBps);
  const expectedBreaker: CircuitBreakerState =
    coverage >= MIN_RESERVE_BPS ? "CLOSED" : "CIRCUIT_BREAKER_OPEN";
  if (commitment.circuitBreakerState !== expectedBreaker) {
    return { valid: false, reason: "circuitBreakerState inconsistent with reserveCoverageBps." };
  }
  return { valid: true, reason: "op-solvency/5.0 digest and reserve gate verified." };
}
