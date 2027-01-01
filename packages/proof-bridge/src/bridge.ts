/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V17.0 Cross-Book Inclusion Proof Bridge.
 * Deterministic Merkle inclusion proof and nullifier uniqueness verifier
 * confirming CB/NCB transfers referenced on external community ledgers
 * without merging separate books or double-counting balances.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  OrionParityError,
  parseUnsignedBigInt,
  type ProvenanceClass,
  sha256Hex,
} from "../../shared/src/index.ts";
import {
  buildLineageMerkleTree,
  generateLineageProof,
  type LineageMerkleProof,
  verifyLineageProof,
} from "../../zk-lineage/src/index.ts";

export type BridgeSourceProject =
  | "PiDualTx"
  | "AETHER-PI"
  | "pi-stable-revoluter-core"
  | "custom";

export interface BridgeInclusionClaim {
  readonly claimId: string;
  readonly sourceProject: BridgeSourceProject;
  readonly claimedProvenance: ProvenanceClass;
  readonly originProvenance: ProvenanceClass;
  readonly externalExchangeHop: boolean;
  readonly nullifierHex: string;
  readonly claimedAmountMicroPi: string | bigint;
  readonly committedLeafAmountMicroPi: string | bigint;
  readonly cbBookSupplyBeforeMicroPi: string | bigint;
  readonly cbBookSupplyAfterMicroPi: string | bigint;
  readonly ncbBookSupplyBeforeMicroPi: string | bigint;
  readonly ncbBookSupplyAfterMicroPi: string | bigint;
  readonly committedRootSha256: string;
  readonly proof: LineageMerkleProof;
  readonly aiDirectSigning?: boolean;
}

export interface ProofBridgeRegistryState {
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: typeof AI_DIRECT_SIGNING;
  readonly spentNullifiers: ReadonlyArray<string>;
  readonly verifiedCount: number;
  readonly cbVerifiedVolumeMicroPi: bigint;
  readonly ncbVerifiedVolumeMicroPi: bigint;
  readonly lastReceiptDigestSha256: string;
}

export interface ProofBridgeReceipt {
  readonly schema: "op-proof-bridge/17.0";
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: typeof AI_DIRECT_SIGNING;
  readonly claimId: string;
  readonly sourceProject: BridgeSourceProject;
  readonly verifiedProvenance: ProvenanceClass;
  readonly nullifierHex: string;
  readonly amountMicroPi: string;
  readonly committedRootSha256: string;
  readonly booksIsolated: true;
  readonly doubleCountPrevented: true;
  readonly domesticRailsDecoupled: ReadonlyArray<"BI-FAST" | "QRIS">;
  readonly receiptDigestSha256: string;
}

function asBigInt(val: string | bigint, label: string): bigint {
  return typeof val === "bigint" ? val : parseUnsignedBigInt(val, label);
}

export function createInitialProofBridgeState(): ProofBridgeRegistryState {
  return {
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    spentNullifiers: [],
    verifiedCount: 0,
    cbVerifiedVolumeMicroPi: 0n,
    ncbVerifiedVolumeMicroPi: 0n,
    lastReceiptDigestSha256: sha256Hex("ORION-PROOF-BRIDGE-GENESIS-V17"),
  };
}

export function computeBridgeNullifier(
  sourceProject: BridgeSourceProject,
  eventId: string,
  leafHash: string
): string {
  return sha256Hex(`ORION-NULLIFIER-V17|${sourceProject}|${eventId}|${leafHash}`);
}

export function verifyCrossBookInclusionProof(
  state: ProofBridgeRegistryState,
  claim: BridgeInclusionClaim
): {
  readonly nextState: ProofBridgeRegistryState;
  readonly receipt: ProofBridgeReceipt;
} {
  if (claim.aiDirectSigning === true) {
    throw new OrionParityError(
      "ERR_BRIDGE_AI_SIGNING_FORBIDDEN",
      "Cross-book inclusion claim rejected: automated AI signing must remain false."
    );
  }

  // Irreversible taint guard: NCB origin or any exchange hop cannot claim CB status.
  if (
    (claim.originProvenance === "NCB" || claim.externalExchangeHop) &&
    claim.claimedProvenance === "CB"
  ) {
    throw new OrionParityError(
      "ERR_DIODE_IRREVERSIBLE_PROMOTION",
      `Cross-book claim ${claim.claimId} attempted to promote tainted/NCB asset to CB.`,
      {
        claimId: claim.claimId,
        originProvenance: claim.originProvenance,
        externalExchangeHop: String(claim.externalExchangeHop),
      }
    );
  }

  // Nullifier uniqueness check (prevents replay / double counting across ledgers).
  const normalizedNullifier = claim.nullifierHex.toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalizedNullifier)) {
    throw new OrionParityError(
      "ERR_BRIDGE_NULLIFIER_INVALID",
      `Bridge nullifier must be a 64-char lowercase SHA-256 hex digest: ${claim.nullifierHex}.`
    );
  }
  if (state.spentNullifiers.includes(normalizedNullifier)) {
    throw new OrionParityError(
      "ERR_BRIDGE_NULLIFIER_REUSED",
      `Bridge nullifier already consumed; replay rejected: ${normalizedNullifier}.`,
      { nullifierHex: normalizedNullifier, claimId: claim.claimId }
    );
  }

  const claimedAmt = asBigInt(claim.claimedAmountMicroPi, "claimedAmountMicroPi");
  const leafAmt = asBigInt(claim.committedLeafAmountMicroPi, "committedLeafAmountMicroPi");
  const cbBefore = asBigInt(claim.cbBookSupplyBeforeMicroPi, "cbBookSupplyBeforeMicroPi");
  const cbAfter = asBigInt(claim.cbBookSupplyAfterMicroPi, "cbBookSupplyAfterMicroPi");
  const ncbBefore = asBigInt(claim.ncbBookSupplyBeforeMicroPi, "ncbBookSupplyBeforeMicroPi");
  const ncbAfter = asBigInt(claim.ncbBookSupplyAfterMicroPi, "ncbBookSupplyAfterMicroPi");

  // Strict supply conservation: claimed transfer must equal leaf amount and books remain conserved (no cross-book minting).
  if (claimedAmt !== leafAmt || cbBefore + ncbBefore !== cbAfter + ncbAfter) {
    throw new OrionParityError(
      "ERR_BRIDGE_SUPPLY_MISMATCH",
      `Cross-book supply mismatch on ${claim.claimId}: claimed=${claimedAmt.toString(10)}, leaf=${leafAmt.toString(10)}, preTotal=${(cbBefore + ncbBefore).toString(10)}, postTotal=${(cbAfter + ncbAfter).toString(10)}.`,
      {
        claimId: claim.claimId,
        claimedAmountMicroPi: claimedAmt.toString(10),
        committedLeafAmountMicroPi: leafAmt.toString(10),
      }
    );
  }

  // Merkle inclusion proof verification against committed root.
  const merkleCheck = verifyLineageProof(claim.proof, claim.committedRootSha256);
  if (claim.proof.root !== claim.committedRootSha256 || !merkleCheck.valid) {
    throw new OrionParityError(
      "ERR_BRIDGE_MERKLE_INVALID",
      `Merkle inclusion proof failed for ${claim.claimId} against root ${claim.committedRootSha256}.`,
      {
        claimId: claim.claimId,
        committedRootSha256: claim.committedRootSha256,
      }
    );
  }

  const base = {
    schema: "op-proof-bridge/17.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    claimId: claim.claimId,
    sourceProject: claim.sourceProject,
    verifiedProvenance: claim.claimedProvenance,
    nullifierHex: normalizedNullifier,
    amountMicroPi: claimedAmt.toString(10),
    committedRootSha256: claim.committedRootSha256,
    booksIsolated: true as const,
    doubleCountPrevented: true as const,
    domesticRailsDecoupled: ["BI-FAST", "QRIS"] as const,
  };

  const receiptDigestSha256 = sha256Hex(canonicalJsonStringify(base));
  const receipt: ProofBridgeReceipt = {
    ...base,
    receiptDigestSha256,
  };

  return {
    nextState: {
      ...state,
      spentNullifiers: [...state.spentNullifiers, normalizedNullifier],
      verifiedCount: state.verifiedCount + 1,
      cbVerifiedVolumeMicroPi:
        claim.claimedProvenance === "CB"
          ? state.cbVerifiedVolumeMicroPi + claimedAmt
          : state.cbVerifiedVolumeMicroPi,
      ncbVerifiedVolumeMicroPi:
        claim.claimedProvenance === "NCB"
          ? state.ncbVerifiedVolumeMicroPi + claimedAmt
          : state.ncbVerifiedVolumeMicroPi,
      lastReceiptDigestSha256: receiptDigestSha256,
    },
    receipt,
  };
}

export function createSampleBridgeClaims(): {
  readonly committedRootSha256: string;
  readonly cbClaim: BridgeInclusionClaim;
  readonly ncbClaim: BridgeInclusionClaim;
} {
  const tree = buildLineageMerkleTree([
    {
      eventId: "BRG-EVT-CB-01",
      rawSubjectId: "merchant-kng-01",
      originClass: "CB",
      amountMicroPi: 1_500_000n,
      epoch: 17,
      channelTag: "INTERNAL_MERCHANT",
    },
    {
      eventId: "BRG-EVT-NCB-02",
      rawSubjectId: "exchange-bridge-02",
      originClass: "NCB",
      amountMicroPi: 750_000n,
      epoch: 17,
      channelTag: "EXTERNAL_EXCHANGE",
    },
  ]);

  const cbProof = generateLineageProof(tree, 0);
  const ncbProof = generateLineageProof(tree, 1);

  return {
    committedRootSha256: tree.root,
    cbClaim: {
      claimId: "CLAIM-PIDUALTX-CB-001",
      sourceProject: "PiDualTx",
      claimedProvenance: "CB",
      originProvenance: "CB",
      externalExchangeHop: false,
      nullifierHex: computeBridgeNullifier("PiDualTx", "BRG-EVT-CB-01", cbProof.leafHash),
      claimedAmountMicroPi: "1500000",
      committedLeafAmountMicroPi: "1500000",
      cbBookSupplyBeforeMicroPi: "5000000",
      cbBookSupplyAfterMicroPi: "5000000",
      ncbBookSupplyBeforeMicroPi: "2000000",
      ncbBookSupplyAfterMicroPi: "2000000",
      committedRootSha256: tree.root,
      proof: cbProof,
      aiDirectSigning: false,
    },
    ncbClaim: {
      claimId: "CLAIM-AETHER-NCB-002",
      sourceProject: "AETHER-PI",
      claimedProvenance: "NCB",
      originProvenance: "NCB",
      externalExchangeHop: true,
      nullifierHex: computeBridgeNullifier("AETHER-PI", "BRG-EVT-NCB-02", ncbProof.leafHash),
      claimedAmountMicroPi: "750000",
      committedLeafAmountMicroPi: "750000",
      cbBookSupplyBeforeMicroPi: "5000000",
      cbBookSupplyAfterMicroPi: "5000000",
      ncbBookSupplyBeforeMicroPi: "2000000",
      ncbBookSupplyAfterMicroPi: "2000000",
      committedRootSha256: tree.root,
      proof: ncbProof,
      aiDirectSigning: false,
    },
  };
}
