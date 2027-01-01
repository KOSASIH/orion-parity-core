/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V16.0 Multi-Site Replica Merge Verifier.
 * Commutative, idempotent join-semilattice merger enforcing strict safety dominance:
 *   - TAINTED_EXCHANGE (NCB) dominates LOCKED_INTERNAL (CB) permanently.
 *   - CIRCUIT_BREAKER_OPEN (< 10_000n bps) dominates CLOSED conservatively.
 *   - Conflicting uncommitted ledger roots at identical epoch/sequence halt with
 *     ERR_REPLICA_CONFLICT_MANUAL_QUORUM until 3-of-5 human/hardware approval.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  type CircuitBreakerState,
  type DiodeState,
  EXECUTION_MODE,
  MIN_RESERVE_BPS,
  OrionParityError,
  parseUnsignedBigInt,
  type ProvenanceClass,
  QUORUM_THRESHOLD,
  sha256Hex,
} from "../../shared/src/index.ts";

export interface ReplicaSnapshot {
  readonly siteId: string;
  readonly epoch: number;
  readonly sequence: number;
  readonly provenanceClass: ProvenanceClass;
  readonly diodeState: DiodeState;
  readonly reserveCoverageBps: string | bigint;
  readonly circuitBreakerState: CircuitBreakerState;
  readonly hlcWallUnixSec: string | bigint;
  readonly hlcLogical: string | bigint;
  readonly lineageUnitIds: ReadonlyArray<string>;
  readonly uncommittedLedgerRootSha256: string;
  readonly aiDirectSigning?: boolean;
}

export interface MergedReplicaResult {
  readonly schema: "op-replica-merge/16.0";
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: typeof AI_DIRECT_SIGNING;
  readonly mergedSiteIds: ReadonlyArray<string>;
  readonly epoch: number;
  readonly sequence: number;
  readonly provenanceClass: ProvenanceClass;
  readonly diodeState: DiodeState;
  readonly reserveCoverageBps: string;
  readonly circuitBreakerState: CircuitBreakerState;
  readonly hlcWallUnixSec: string;
  readonly hlcLogical: string;
  readonly lineageUnitIds: ReadonlyArray<string>;
  readonly uncommittedLedgerRootSha256: string;
  readonly conflictResolvedByQuorum: boolean;
  readonly domesticRailsDecoupled: ReadonlyArray<"BI-FAST" | "QRIS">;
  readonly mergeDigestSha256: string;
}

function asBigInt(val: string | bigint, label: string): bigint {
  return typeof val === "bigint" ? val : parseUnsignedBigInt(val, label);
}

function uniqueSorted(items: ReadonlyArray<string>): string[] {
  return Array.from(new Set(items)).sort();
}

export function mergeReplicaSnapshots(
  a: ReplicaSnapshot,
  b: ReplicaSnapshot,
  options?: {
    readonly manualQuorumApproverIds?: ReadonlyArray<string>;
  }
): MergedReplicaResult {
  if (a.aiDirectSigning === true || b.aiDirectSigning === true) {
    throw new OrionParityError(
      "ERR_REPLICA_AI_SIGNING_FORBIDDEN",
      "Replica merge rejected: automated AI signing flag must remain false."
    );
  }

  const bpsA = asBigInt(a.reserveCoverageBps, "a.reserveCoverageBps");
  const bpsB = asBigInt(b.reserveCoverageBps, "b.reserveCoverageBps");
  const wallA = asBigInt(a.hlcWallUnixSec, "a.hlcWallUnixSec");
  const wallB = asBigInt(b.hlcWallUnixSec, "b.hlcWallUnixSec");
  const logA = asBigInt(a.hlcLogical, "a.hlcLogical");
  const logB = asBigInt(b.hlcLogical, "b.hlcLogical");

  // Conflict check: identical epoch & sequence with diverging uncommitted ledger roots
  const hasRootConflict =
    a.epoch === b.epoch &&
    a.sequence === b.sequence &&
    a.uncommittedLedgerRootSha256 !== b.uncommittedLedgerRootSha256;

  const uniqueApprovers = uniqueSorted(options?.manualQuorumApproverIds ?? []);
  if (hasRootConflict && uniqueApprovers.length < QUORUM_THRESHOLD) {
    throw new OrionParityError(
      "ERR_REPLICA_CONFLICT_MANUAL_QUORUM",
      `Conflicting uncommitted ledger roots at epoch ${String(a.epoch)} seq ${String(a.sequence)}; requires ${String(QUORUM_THRESHOLD)}-of-5 human/hardware approvals (received ${String(uniqueApprovers.length)}).`,
      {
        epoch: String(a.epoch),
        sequence: String(a.sequence),
        approverCount: String(uniqueApprovers.length),
      }
    );
  }

  // Provenance join-semilattice: TAINTED_EXCHANGE (NCB) dominates LOCKED_INTERNAL (CB)
  const tainted =
    a.diodeState === "TAINTED_EXCHANGE" ||
    b.diodeState === "TAINTED_EXCHANGE" ||
    a.provenanceClass === "NCB" ||
    b.provenanceClass === "NCB";
  const provenanceClass: ProvenanceClass = tainted ? "NCB" : "CB";
  const diodeState: DiodeState = tainted ? "TAINTED_EXCHANGE" : "LOCKED_INTERNAL";

  // Reserve gate join-semilattice: conservative minimum bps; CIRCUIT_BREAKER_OPEN dominates
  const minBps = bpsA <= bpsB ? bpsA : bpsB;
  const breakerOpen =
    a.circuitBreakerState === "CIRCUIT_BREAKER_OPEN" ||
    b.circuitBreakerState === "CIRCUIT_BREAKER_OPEN" ||
    minBps < MIN_RESERVE_BPS;
  const circuitBreakerState: CircuitBreakerState = breakerOpen
    ? "CIRCUIT_BREAKER_OPEN"
    : "CLOSED";

  // Epoch/sequence/HLC join-semilattice: component-wise max (commutative & idempotent)
  const epoch = a.epoch >= b.epoch ? a.epoch : b.epoch;
  const sequence =
    a.epoch > b.epoch
      ? a.sequence
      : b.epoch > a.epoch
        ? b.sequence
        : a.sequence >= b.sequence
          ? a.sequence
          : b.sequence;
  const hlcWallUnixSec = wallA >= wallB ? wallA : wallB;
  const hlcLogical =
    wallA > wallB
      ? logA
      : wallB > wallA
        ? logB
        : logA >= logB
          ? logA
          : logB;

  const mergedRoot =
    a.epoch > b.epoch
      ? a.uncommittedLedgerRootSha256
      : b.epoch > a.epoch
        ? b.uncommittedLedgerRootSha256
        : a.sequence > b.sequence
          ? a.uncommittedLedgerRootSha256
          : b.sequence > a.sequence
            ? b.uncommittedLedgerRootSha256
            : a.uncommittedLedgerRootSha256 === b.uncommittedLedgerRootSha256
              ? a.uncommittedLedgerRootSha256
              : sha256Hex(
                  uniqueSorted([
                    a.uncommittedLedgerRootSha256,
                    b.uncommittedLedgerRootSha256,
                  ]).join("|")
                );

  const base = {
    schema: "op-replica-merge/16.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    mergedSiteIds: uniqueSorted([a.siteId, b.siteId]),
    epoch,
    sequence,
    provenanceClass,
    diodeState,
    reserveCoverageBps: minBps.toString(10),
    circuitBreakerState,
    hlcWallUnixSec: hlcWallUnixSec.toString(10),
    hlcLogical: hlcLogical.toString(10),
    lineageUnitIds: uniqueSorted([...a.lineageUnitIds, ...b.lineageUnitIds]),
    uncommittedLedgerRootSha256: mergedRoot,
    conflictResolvedByQuorum: hasRootConflict,
    domesticRailsDecoupled: ["BI-FAST", "QRIS"] as const,
  };

  return {
    ...base,
    mergeDigestSha256: sha256Hex(canonicalJsonStringify(base)),
  };
}

export function createSampleReplicaBranches(): {
  readonly siteA: ReplicaSnapshot;
  readonly siteB: ReplicaSnapshot;
} {
  const sharedRoot = sha256Hex("SHARED-UNCOMMITTED-LEDGER-EP16");
  return {
    siteA: {
      siteId: "SITE-KNG-WESTJAVA",
      epoch: 16,
      sequence: 4,
      provenanceClass: "CB",
      diodeState: "LOCKED_INTERNAL",
      reserveCoverageBps: "10850",
      circuitBreakerState: "CLOSED",
      hlcWallUnixSec: "1798800120",
      hlcLogical: "2",
      lineageUnitIds: ["UNIT-001", "UNIT-002"],
      uncommittedLedgerRootSha256: sharedRoot,
      aiDirectSigning: false,
    },
    siteB: {
      siteId: "SITE-JKT-CENTRAL",
      epoch: 16,
      sequence: 4,
      provenanceClass: "NCB",
      diodeState: "TAINTED_EXCHANGE",
      reserveCoverageBps: "9999",
      circuitBreakerState: "CIRCUIT_BREAKER_OPEN",
      hlcWallUnixSec: "1798800150",
      hlcLogical: "1",
      lineageUnitIds: ["UNIT-002", "UNIT-003"],
      uncommittedLedgerRootSha256: sharedRoot,
      aiDirectSigning: false,
    },
  };
}
