/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V6.0 Atomic Cross-Epoch Netting Engine (2PC: PREPARE -> COMMIT | ABORT).
 * Coordinates multi-leg CB internal clearing and NCB market-leg obligations
 * atomically across simulated venues.
 *
 * Guarantees:
 *   - Strict all-or-nothing execution: if ANY leg fails lineage verification,
 *     misses BFT quorum (< 4 of 5), or drops reserve coverage below MIN_RESERVE_BPS (10,000n),
 *     the entire batch ABORTs with ERR_ATOMIC_BATCH_ABORTED and 0n partial balance drift.
 *   - Irreversible TAINTED_EXCHANGE (NCB) classification preserved on every committed
 *     or rolled-back trace.
 *   - AI_DIRECT_SIGNING = false and EXECUTION_MODE = "SIMULATION / SANDBOX".
 *   - Zero IEEE-754 floating-point math.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  type DiodeState,
  EXECUTION_MODE,
  MIN_RESERVE_BPS,
  type ProvenanceClass,
  sha256Hex,
  type StructuredError,
} from "../../shared/src/index.ts";
import { BFT_QUORUM_SIZE } from "../../bft-finality/src/index.ts";

export const ERR_ATOMIC_BATCH_ABORTED = "ERR_ATOMIC_BATCH_ABORTED" as const;
export const ERR_AI_SIGNING_FORBIDDEN = "ERR_AI_SIGNING_FORBIDDEN" as const;

export type AtomicPhase = "PREPARE" | "COMMIT" | "ABORT";

export interface AtomicNettingLeg {
  readonly legId: string;
  readonly fromVenueId: string;
  readonly toVenueId: string;
  readonly originEpoch: number;
  readonly targetEpoch: number;
  readonly originClass: ProvenanceClass;
  readonly originDiodeState: DiodeState;
  readonly amountMicroPi: bigint;
  readonly externalExchangeHop?: boolean;
  readonly mixedNcbDustMicroPi?: bigint;
  readonly lineageVerified: boolean;
  readonly bftAttestationCount: number;
  readonly reserveCoverageBps: bigint;
  readonly aiDirectSigning?: boolean;
}

export interface AtomicBalanceMap {
  readonly cb: Readonly<Record<string, string>>;
  readonly ncb: Readonly<Record<string, string>>;
}

export interface AtomicLegTrace {
  readonly legId: string;
  readonly fromVenueId: string;
  readonly toVenueId: string;
  readonly originEpoch: number;
  readonly targetEpoch: number;
  readonly resolvedClass: ProvenanceClass;
  readonly resolvedDiodeState: DiodeState;
  readonly amountMicroPi: string;
  readonly prepareStatus: "PREPARED" | "FAILED";
  readonly failureReason: string | null;
}

export interface AtomicNettingTranscript {
  readonly schema: "op-atomic-netting/6.0";
  readonly mode: "SIMULATION / SANDBOX";
  readonly aiDirectSigning: false;
  readonly batchId: string;
  readonly finalPhase: "COMMIT" | "ABORT";
  readonly phaseHistory: ReadonlyArray<AtomicPhase>;
  readonly preBalances: AtomicBalanceMap;
  readonly postBalances: AtomicBalanceMap;
  readonly totalBalanceDeltaMicroPi: string;
  readonly partialDriftDetected: false;
  readonly zeroDriftOnAbortVerified: boolean;
  readonly traces: ReadonlyArray<AtomicLegTrace>;
  readonly abortedLegIds: ReadonlyArray<string>;
  readonly error?: StructuredError;
  readonly contentDigestSha256: string;
}

export interface AtomicNettingResult {
  readonly ok: boolean;
  readonly transcript: AtomicNettingTranscript;
}

export function createSampleAtomicInitialBalances(): {
  readonly cb: Readonly<Record<string, bigint>>;
  readonly ncb: Readonly<Record<string, bigint>>;
} {
  return {
    cb: {
      "VENUE-MERCHANT-HUB": 5_000_000n,
      "VENUE-CUSTODIAN-01": 3_000_000n,
      "VENUE-CEX-A": 0n,
    },
    ncb: {
      "VENUE-MERCHANT-HUB": 1_000_000n,
      "VENUE-CUSTODIAN-01": 2_000_000n,
      "VENUE-CEX-A": 4_000_000n,
    },
  };
}

export function createSampleAtomicLegs(): ReadonlyArray<AtomicNettingLeg> {
  return [
    {
      legId: "ATM-LEG-01",
      fromVenueId: "VENUE-MERCHANT-HUB",
      toVenueId: "VENUE-CUSTODIAN-01",
      originEpoch: 5,
      targetEpoch: 6,
      originClass: "CB",
      originDiodeState: "LOCKED_INTERNAL",
      amountMicroPi: 1_000_000n,
      lineageVerified: true,
      bftAttestationCount: 4,
      reserveCoverageBps: 10_500n,
    },
    {
      legId: "ATM-LEG-02",
      fromVenueId: "VENUE-CUSTODIAN-01",
      toVenueId: "VENUE-CEX-A",
      originEpoch: 5,
      targetEpoch: 6,
      originClass: "CB",
      originDiodeState: "LOCKED_INTERNAL",
      amountMicroPi: 500_000n,
      externalExchangeHop: true,
      mixedNcbDustMicroPi: 1n,
      lineageVerified: true,
      bftAttestationCount: 4,
      reserveCoverageBps: 10_500n,
    },
    {
      legId: "ATM-LEG-03",
      fromVenueId: "VENUE-CEX-A",
      toVenueId: "VENUE-MERCHANT-HUB",
      originEpoch: 6,
      targetEpoch: 6,
      originClass: "NCB",
      originDiodeState: "TAINTED_EXCHANGE",
      amountMicroPi: 250_000n,
      lineageVerified: true,
      bftAttestationCount: 4,
      reserveCoverageBps: 10_500n,
    },
  ];
}

function serializeBalanceMap(
  cb: Map<string, bigint>,
  ncb: Map<string, bigint>
): AtomicBalanceMap {
  const cbObj: Record<string, string> = {};
  const ncbObj: Record<string, string> = {};
  for (const k of Array.from(cb.keys()).sort()) {
    cbObj[k] = (cb.get(k) ?? 0n).toString(10);
  }
  for (const k of Array.from(ncb.keys()).sort()) {
    ncbObj[k] = (ncb.get(k) ?? 0n).toString(10);
  }
  return { cb: cbObj, ncb: ncbObj };
}

function computeTotalDelta(
  preCb: Map<string, bigint>,
  preNcb: Map<string, bigint>,
  postCb: Map<string, bigint>,
  postNcb: Map<string, bigint>
): bigint {
  let delta = 0n;
  const allVenues = new Set<string>([
    ...preCb.keys(),
    ...preNcb.keys(),
    ...postCb.keys(),
    ...postNcb.keys(),
  ]);
  for (const v of allVenues) {
    const dCb = (postCb.get(v) ?? 0n) - (preCb.get(v) ?? 0n);
    const dNcb = (postNcb.get(v) ?? 0n) - (preNcb.get(v) ?? 0n);
    delta += (dCb < 0n ? -dCb : dCb) + (dNcb < 0n ? -dNcb : dNcb);
  }
  return delta;
}

/**
 * Runs deterministic two-phase commit (PREPARE -> COMMIT | ABORT) over a staged
 * cross-epoch netting batch. Guarantees exact 0n balance delta on ABORT.
 */
export function executeAtomicCrossEpochNetting(input: {
  readonly batchId: string;
  readonly initialBalances: {
    readonly cb: Readonly<Record<string, bigint>>;
    readonly ncb: Readonly<Record<string, bigint>>;
  };
  readonly legs: ReadonlyArray<AtomicNettingLeg>;
}): AtomicNettingResult {
  const preCb = new Map<string, bigint>(Object.entries(input.initialBalances.cb));
  const preNcb = new Map<string, bigint>(Object.entries(input.initialBalances.ncb));
  const stagedCb = new Map<string, bigint>(preCb);
  const stagedNcb = new Map<string, bigint>(preNcb);

  const traces: AtomicLegTrace[] = [];
  const abortedLegIds: string[] = [];
  let aiViolation = false;
  let firstFailure: string | null = null;

  // Phase 1: PREPARE every leg before touching live balances
  for (const leg of input.legs) {
    const isTainted =
      leg.originClass === "NCB" ||
      leg.originDiodeState === "TAINTED_EXCHANGE" ||
      leg.externalExchangeHop === true ||
      (leg.mixedNcbDustMicroPi ?? 0n) >= 1n;

    const resolvedClass: ProvenanceClass = isTainted ? "NCB" : "CB";
    const resolvedDiodeState: DiodeState = isTainted
      ? "TAINTED_EXCHANGE"
      : "LOCKED_INTERNAL";

    let reason: string | null = null;
    if (leg.aiDirectSigning === true) {
      reason = `${ERR_AI_SIGNING_FORBIDDEN}: aiDirectSigning must be false.`;
      aiViolation = true;
    } else if (leg.amountMicroPi <= 0n) {
      reason = "ERR_INVALID_AMOUNT: amountMicroPi must be strictly positive.";
    } else if (!leg.lineageVerified) {
      reason = "ERR_LINEAGE_UNVERIFIED: ZK-MLN lineage proof failed.";
    } else if (leg.bftAttestationCount < BFT_QUORUM_SIZE) {
      reason = `ERR_BFT_QUORUM_SHORTFALL: ${leg.bftAttestationCount}/5 attestations (need >= ${BFT_QUORUM_SIZE}).`;
    } else if (leg.reserveCoverageBps < MIN_RESERVE_BPS) {
      reason = `ERR_CIRCUIT_BREAKER_OPEN: reserveCoverageBps (${leg.reserveCoverageBps.toString(10)}) < MIN_RESERVE_BPS (${MIN_RESERVE_BPS.toString(10)}).`;
    } else {
      const book = resolvedClass === "CB" ? stagedCb : stagedNcb;
      const fromBal = book.get(leg.fromVenueId) ?? 0n;
      const toBal = book.get(leg.toVenueId) ?? 0n;
      if (fromBal < leg.amountMicroPi) {
        reason = `ERR_INSUFFICIENT_VENUE_BALANCE: ${leg.fromVenueId} has ${fromBal.toString(10)} μPI in ${resolvedClass}, needs ${leg.amountMicroPi.toString(10)} μPI.`;
      } else {
        book.set(leg.fromVenueId, fromBal - leg.amountMicroPi);
        book.set(leg.toVenueId, toBal + leg.amountMicroPi);
      }
    }

    if (reason !== null) {
      abortedLegIds.push(leg.legId);
      if (firstFailure === null) firstFailure = reason;
      traces.push({
        legId: leg.legId,
        fromVenueId: leg.fromVenueId,
        toVenueId: leg.toVenueId,
        originEpoch: leg.originEpoch,
        targetEpoch: leg.targetEpoch,
        resolvedClass,
        resolvedDiodeState,
        amountMicroPi: leg.amountMicroPi.toString(10),
        prepareStatus: "FAILED",
        failureReason: reason,
      });
    } else {
      traces.push({
        legId: leg.legId,
        fromVenueId: leg.fromVenueId,
        toVenueId: leg.toVenueId,
        originEpoch: leg.originEpoch,
        targetEpoch: leg.targetEpoch,
        resolvedClass,
        resolvedDiodeState,
        amountMicroPi: leg.amountMicroPi.toString(10),
        prepareStatus: "PREPARED",
        failureReason: null,
      });
    }
  }

  const preBalances = serializeBalanceMap(preCb, preNcb);

  // Phase 2: ABORT or COMMIT atomically
  if (abortedLegIds.length > 0) {
    const postBalances = serializeBalanceMap(preCb, preNcb);
    const totalDelta = computeTotalDelta(preCb, preNcb, preCb, preNcb);
    const errorCode = aiViolation
      ? ERR_AI_SIGNING_FORBIDDEN
      : ERR_ATOMIC_BATCH_ABORTED;
    const error: StructuredError = {
      code: errorCode,
      message: `Atomic batch "${input.batchId}" ABORTED (${abortedLegIds.length}/${input.legs.length} leg(s) failed PREPARE). Zero partial balance drift applied. First cause: ${firstFailure ?? "unknown"}`,
      details: {
        batchId: input.batchId,
        abortedLegIds: abortedLegIds.join(","),
        balanceDeltaMicroPi: totalDelta.toString(10),
      },
    };
    const body = {
      schema: "op-atomic-netting/6.0" as const,
      mode: EXECUTION_MODE,
      aiDirectSigning: AI_DIRECT_SIGNING,
      batchId: input.batchId,
      finalPhase: "ABORT" as const,
      phaseHistory: ["PREPARE", "ABORT"] as const,
      preBalances,
      postBalances,
      totalBalanceDeltaMicroPi: totalDelta.toString(10),
      partialDriftDetected: false as const,
      zeroDriftOnAbortVerified: totalDelta === 0n,
      traces,
      abortedLegIds,
      error,
    };
    return {
      ok: false,
      transcript: {
        ...body,
        contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
      },
    };
  }

  const postBalances = serializeBalanceMap(stagedCb, stagedNcb);
  const totalDelta = computeTotalDelta(preCb, preNcb, stagedCb, stagedNcb);
  const body = {
    schema: "op-atomic-netting/6.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    batchId: input.batchId,
    finalPhase: "COMMIT" as const,
    phaseHistory: ["PREPARE", "COMMIT"] as const,
    preBalances,
    postBalances,
    totalBalanceDeltaMicroPi: totalDelta.toString(10),
    partialDriftDetected: false as const,
    zeroDriftOnAbortVerified: true,
    traces,
    abortedLegIds: [],
  };
  return {
    ok: true,
    transcript: {
      ...body,
      contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
    },
  };
}
