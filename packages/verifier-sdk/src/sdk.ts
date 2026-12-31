/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V2.0 Verifier SDK — Zero-dependency deterministic verification helpers for
 * external wallets, merchant apps, and exchange sandbox adapters.
 *
 * Enforces:
 *   - EXECUTION_MODE = "SIMULATION / SANDBOX"
 *   - AI_DIRECT_SIGNING = false
 *   - Pure BigInt integer accounting (zero floating-point calculations)
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  MIN_RESERVE_BPS,
  type ProvenanceClass,
  sha256Hex,
} from "../../shared/src/index.ts";
import {
  computeBookTrialBalance,
  type DualLedgerState,
  verifyDualLedgerIntegrity,
} from "../../dual-ledger/src/index.ts";
import {
  type OpEnvelopeV1,
  verifyOpEnvelopeReadOnly,
} from "../../pq-attest/src/index.ts";

export type SdkVerdict =
  | "ALLOW_INTERNAL_CB"
  | "ROUTE_MARKET_NCB"
  | "REJECT_TAMPERED_LINEAGE"
  | "REJECT_PROMOTION_ATTEMPT"
  | "HOLD_RESERVE_DEFICIT";

export interface SdkVerificationResult {
  readonly schema: "op-sdk-verdict/2.0";
  readonly mode: "SIMULATION / SANDBOX";
  readonly aiDirectSigning: false;
  readonly verdict: SdkVerdict;
  readonly allowed: boolean;
  readonly reason: string;
  readonly verificationDigestSha256: string;
  readonly elapsedMs: string;
  readonly details: Readonly<Record<string, string>>;
}

export interface DepositTagInput {
  readonly rawHeaderText?: string;
  readonly mode?: string;
  readonly schema?: string;
  readonly epoch?: number;
  readonly provenanceClass?: string;
  readonly diodeState?: string;
  readonly requestedTargetClass?: string;
  readonly amountMicroPi?: string;
  readonly ncbComponentMicroPi?: string;
  readonly reserveCoverageBps?: string;
  readonly circuitBreakerState?: string;
  readonly zkLineageRoot?: string;
  readonly aiDirectSigning?: boolean | string;
}

const HEX64_RE = /^[0-9a-f]{64}$/;
const UINT_RE = /^(0|[1-9][0-9]*)$/;

function nowMs(): bigint {
  return BigInt(Date.now());
}

function finalizeResult(
  startMs: bigint,
  verdict: SdkVerdict,
  allowed: boolean,
  reason: string,
  details: Readonly<Record<string, string>>
): SdkVerificationResult {
  const endMs = nowMs();
  const elapsed = endMs >= startMs ? endMs - startMs : 0n;
  const body = {
    schema: "op-sdk-verdict/2.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    verdict,
    allowed,
    reason,
    elapsedMs: elapsed.toString(10),
    details,
  };
  const verificationDigestSha256 = sha256Hex(canonicalJsonStringify(body));
  return {
    ...body,
    verificationDigestSha256,
  };
}

/**
 * Parses an Exchange Provenance Tag header block (text/plain) into structured fields.
 */
export function parseExchangeTagHeader(headerText: string): DepositTagInput {
  const map = new Map<string, string>();
  const lines = headerText.split(/\r?\n/);
  for (const line of lines) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    map.set(key, val);
  }
  const epochStr = map.get("x-orion-epoch");
  return {
    mode: map.get("x-orion-mode"),
    schema: map.get("x-orion-schema"),
    epoch: epochStr && UINT_RE.test(epochStr) ? parseInt(epochStr, 10) : undefined,
    provenanceClass: map.get("x-orion-provenance-class"),
    diodeState: map.get("x-orion-diode-state"),
    amountMicroPi: map.get("x-orion-amount-micro-pi"),
    reserveCoverageBps: map.get("x-orion-reserve-bps"),
    circuitBreakerState: map.get("x-orion-circuit-breaker"),
    zkLineageRoot: map.get("x-orion-zk-lineage-root"),
    aiDirectSigning: map.get("x-orion-ai-direct-signing"),
  };
}

/**
 * Deterministic verification of an exchange deposit provenance tag or structured JSON tag.
 * Enforces:
 *   - AI direct signing must be false
 *   - ZK-MLN root must be a valid 64-hex SHA-256 digest
 *   - Any NCB component >= 1n micro-PI downgrades the entire merged asset to NCB
 *   - NCB -> CB promotion attempts are rejected with REJECT_PROMOTION_ATTEMPT
 *   - Reserve coverage < 10_000n bps holds payouts with HOLD_RESERVE_DEFICIT
 */
export function verifyDepositTag(input: DepositTagInput | string): SdkVerificationResult {
  const start = nowMs();
  const parsed: DepositTagInput =
    typeof input === "string" ? parseExchangeTagHeader(input) : input;

  if (parsed.aiDirectSigning === true || parsed.aiDirectSigning === "true") {
    return finalizeResult(
      start,
      "REJECT_TAMPERED_LINEAGE",
      false,
      "Governance violation: aiDirectSigning must be false in all provenance tags.",
      { errorCode: "ERR_AI_SIGNING_FORBIDDEN" }
    );
  }

  if (!parsed.zkLineageRoot || !HEX64_RE.test(parsed.zkLineageRoot)) {
    return finalizeResult(
      start,
      "REJECT_TAMPERED_LINEAGE",
      false,
      "Missing or malformed 64-character SHA-256 zkLineageRoot digest.",
      { errorCode: "ERR_INVALID_ZK_ROOT" }
    );
  }

  if (!parsed.amountMicroPi || !UINT_RE.test(parsed.amountMicroPi)) {
    return finalizeResult(
      start,
      "REJECT_TAMPERED_LINEAGE",
      false,
      "Invalid or missing unsigned BigInt string for amountMicroPi.",
      { errorCode: "ERR_INVALID_AMOUNT" }
    );
  }

  const amountMicroPi = BigInt(parsed.amountMicroPi);
  const ncbComponentMicroPi =
    parsed.ncbComponentMicroPi && UINT_RE.test(parsed.ncbComponentMicroPi)
      ? BigInt(parsed.ncbComponentMicroPi)
      : 0n;

  const provenanceClass = (parsed.provenanceClass ?? "").toUpperCase();
  const diodeState = (parsed.diodeState ?? "").toUpperCase();
  const requestedTarget = (parsed.requestedTargetClass ?? "").toUpperCase();

  if (provenanceClass !== "CB" && provenanceClass !== "NCB") {
    return finalizeResult(
      start,
      "REJECT_TAMPERED_LINEAGE",
      false,
      `Unknown provenanceClass "${parsed.provenanceClass ?? ""}". Expected CB or NCB.`,
      { errorCode: "ERR_INVALID_CLASS" }
    );
  }

  const taintedByMix = ncbComponentMicroPi >= 1n;
  const effectiveClass: ProvenanceClass =
    provenanceClass === "NCB" || diodeState === "TAINTED_EXCHANGE" || taintedByMix
      ? "NCB"
      : "CB";

  // Hard promotion block: NCB / TAINTED_EXCHANGE / mixed NCB input cannot target CB
  if (effectiveClass === "NCB" && requestedTarget === "CB") {
    return finalizeResult(
      start,
      "REJECT_PROMOTION_ATTEMPT",
      false,
      "Promotion attempt rejected: asset carries NCB or TAINTED_EXCHANGE lineage and cannot be promoted to CB.",
      {
        errorCode: "ERR_DIODE_IRREVERSIBLE_PROMOTION",
        effectiveClass: "NCB",
        requestedTargetClass: "CB",
        ncbComponentMicroPi: ncbComponentMicroPi.toString(10),
        amountMicroPi: amountMicroPi.toString(10),
      }
    );
  }

  // Reserve coverage gate check for internal CB clearing / fiat-adjacent payouts
  const reserveRaw = parsed.reserveCoverageBps ?? "0";
  if (!UINT_RE.test(reserveRaw)) {
    return finalizeResult(
      start,
      "REJECT_TAMPERED_LINEAGE",
      false,
      "Malformed reserveCoverageBps value; expected unsigned integer string.",
      { errorCode: "ERR_INVALID_RESERVE_BPS" }
    );
  }
  const reserveBps = BigInt(reserveRaw);
  const breakerOpen =
    parsed.circuitBreakerState === "CIRCUIT_BREAKER_OPEN" ||
    reserveBps < MIN_RESERVE_BPS;

  if (effectiveClass === "CB" && breakerOpen) {
    return finalizeResult(
      start,
      "HOLD_RESERVE_DEFICIT",
      false,
      `Reserve coverage (${reserveBps.toString(10)} bps) is below MIN_RESERVE_BPS (${MIN_RESERVE_BPS.toString(10)} bps). Settlement held.`,
      {
        errorCode: "ERR_CIRCUIT_BREAKER_OPEN",
        reserveCoverageBps: reserveBps.toString(10),
        minReserveBps: MIN_RESERVE_BPS.toString(10),
        effectiveClass: "CB",
      }
    );
  }

  if (effectiveClass === "NCB") {
    const mixReason = taintedByMix
      ? `Mixed input detected (${ncbComponentMicroPi.toString(10)} micro-PI NCB); 100% of ${amountMicroPi.toString(10)} micro-PI downgraded irreversibly to NCB.`
      : "Asset carries NCB / TAINTED_EXCHANGE provenance; routed exclusively to open-market NCB book.";
    return finalizeResult(start, "ROUTE_MARKET_NCB", true, mixReason, {
      effectiveClass: "NCB",
      diodeState: "TAINTED_EXCHANGE",
      amountMicroPi: amountMicroPi.toString(10),
      ncbComponentMicroPi: ncbComponentMicroPi.toString(10),
      reserveCoverageBps: reserveBps.toString(10),
      zkLineageRoot: parsed.zkLineageRoot,
    });
  }

  return finalizeResult(
    start,
    "ALLOW_INTERNAL_CB",
    true,
    "Clean CB provenance verified with healthy reserve coverage (>= 10,000 bps). Permitted inside LOCKED_INTERNAL clearing.",
    {
      effectiveClass: "CB",
      diodeState: "LOCKED_INTERNAL",
      amountMicroPi: amountMicroPi.toString(10),
      reserveCoverageBps: reserveBps.toString(10),
      zkLineageRoot: parsed.zkLineageRoot,
    }
  );
}

/**
 * Reconciles isolated CB and NCB books, verifying hash-chain continuity,
 * strict book isolation, non-negative postings, and sum(debits) === sum(credits).
 */
export function reconcileDualBooks(state: DualLedgerState): SdkVerificationResult {
  const start = nowMs();
  const integrity = verifyDualLedgerIntegrity(state);
  const cb = computeBookTrialBalance(state, "CB");
  const ncb = computeBookTrialBalance(state, "NCB");

  if (!integrity.valid) {
    return finalizeResult(
      start,
      "REJECT_TAMPERED_LINEAGE",
      false,
      integrity.error ?? "Dual-book ledger reconciliation failed integrity check.",
      {
        errorCode: "ERR_LEDGER_RECONCILIATION_FAILED",
        cbBalanced: String(integrity.cbBalanced),
        ncbBalanced: String(integrity.ncbBalanced),
        chainValid: String(integrity.chainValid),
      }
    );
  }

  return finalizeResult(
    start,
    "ALLOW_INTERNAL_CB",
    true,
    "Both isolated CB and NCB books reconciled cleanly with valid SHA-256 hash chain.",
    {
      entryCount: String(state.entries.length),
      cbDebitsMicroPi: cb.totalDebitsMicroPi.toString(10),
      cbCreditsMicroPi: cb.totalCreditsMicroPi.toString(10),
      ncbDebitsMicroPi: ncb.totalDebitsMicroPi.toString(10),
      ncbCreditsMicroPi: ncb.totalCreditsMicroPi.toString(10),
      chainValid: "true",
    }
  );
}

/**
 * Verifies an op-envelope/1.0 JSON payload (object or serialized string),
 * checking canonical SHA-256 digest, M-of-N human/hardware quorum, BigInt
 * valuation math, reserve circuit breaker consistency, and aiDirectSigning=false.
 */
export function verifyEnvelopeDigest(
  envelopeInput: OpEnvelopeV1 | string
): SdkVerificationResult {
  const start = nowMs();
  let env: OpEnvelopeV1;
  if (typeof envelopeInput === "string") {
    try {
      env = JSON.parse(envelopeInput) as OpEnvelopeV1;
    } catch {
      return finalizeResult(
        start,
        "REJECT_TAMPERED_LINEAGE",
        false,
        "Input payload is not valid JSON.",
        { errorCode: "ERR_INVALID_JSON" }
      );
    }
  } else {
    env = envelopeInput;
  }

  if (!env || typeof env !== "object" || !env.quorum) {
    return finalizeResult(
      start,
      "REJECT_TAMPERED_LINEAGE",
      false,
      "Missing op-envelope/1.0 structure or quorum block.",
      { errorCode: "ERR_MALFORMED_ENVELOPE" }
    );
  }

  const report = verifyOpEnvelopeReadOnly(env);
  if (!report.valid) {
    const errCode = !report.aiSigningLockedFalse
      ? "ERR_AI_SIGNING_FORBIDDEN"
      : !report.digestValid
        ? "ERR_ENVELOPE_DIGEST_MISMATCH"
        : !report.reserveGateConsistent
          ? "ERR_RESERVE_GATE_CONFLICT"
          : "ERR_ENVELOPE_INVALID";
    return finalizeResult(
      start,
      "REJECT_TAMPERED_LINEAGE",
      false,
      report.errors.join(" "),
      {
        errorCode: errCode,
        digestValid: String(report.digestValid),
        aiSigningLockedFalse: String(report.aiSigningLockedFalse),
        quorumValid: String(report.quorumValid),
        signaturesValid: String(report.signaturesValid),
        valuationValid: String(report.valuationValid),
        reserveGateConsistent: String(report.reserveGateConsistent),
      }
    );
  }

  const reserveBps = BigInt(env.reserveCoverageBps);
  if (reserveBps < MIN_RESERVE_BPS || env.circuitBreakerState === "CIRCUIT_BREAKER_OPEN") {
    return finalizeResult(
      start,
      "HOLD_RESERVE_DEFICIT",
      false,
      `Envelope digest is authentic, but reserve coverage (${reserveBps.toString(10)} bps) is below MIN_RESERVE_BPS (10,000 bps).`,
      {
        canonicalDigestSha256: env.canonicalDigestSha256,
        reserveCoverageBps: env.reserveCoverageBps,
        circuitBreakerState: env.circuitBreakerState,
        quorumApproved: String(env.quorum.approvedCount),
      }
    );
  }

  if (env.provenanceClass === "NCB" || env.diodeState === "TAINTED_EXCHANGE") {
    return finalizeResult(
      start,
      "ROUTE_MARKET_NCB",
      true,
      "Valid op-envelope/1.0 with NCB / TAINTED_EXCHANGE provenance; route to external market clearing.",
      {
        canonicalDigestSha256: env.canonicalDigestSha256,
        provenanceClass: env.provenanceClass,
        diodeState: env.diodeState,
        quorumApproved: String(env.quorum.approvedCount),
        quorumSatisfied: String(env.quorum.quorumSatisfied),
      }
    );
  }

  return finalizeResult(
    start,
    "ALLOW_INTERNAL_CB",
    true,
    "Valid op-envelope/1.0 with clean CB provenance, healthy reserve coverage, and intact SHA-256 digest.",
    {
      canonicalDigestSha256: env.canonicalDigestSha256,
      provenanceClass: env.provenanceClass,
      diodeState: env.diodeState,
      quorumApproved: String(env.quorum.approvedCount),
      quorumSatisfied: String(env.quorum.quorumSatisfied),
    }
  );
}
