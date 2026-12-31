/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V8.0 Append-Only Write-Ahead Log (WAL) & Deterministic Crash-Recovery Engine.
 * Records every CB and NCB journal transition with monotonic sequence IDs and
 * per-record SHA-256 hash chaining. Quarantines corrupted/truncated tail frames
 * (ERR_WAL_CHECKSUM_MISMATCH), rolls back uncommitted mid-flight writes, rejects
 * out-of-order replay, and guarantees 0n balance discrepancy and intact
 * TAINTED_EXCHANGE flags across recovery.
 *
 * Pure integer BigInt math only. AI_DIRECT_SIGNING = false.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  type DiodeState,
  EXECUTION_MODE,
  MICRO_SCALE,
  type ProvenanceClass,
  sha256Hex,
} from "../../shared/src/index.ts";

export const WAL_SCHEMA = "op-wal/8.0" as const;

export const ERR_WAL_CHECKSUM_MISMATCH = "ERR_WAL_CHECKSUM_MISMATCH" as const;
export const ERR_WAL_OUT_OF_ORDER = "ERR_WAL_OUT_OF_ORDER" as const;
export const ERR_WAL_SUPPLY_DRIFT = "ERR_WAL_SUPPLY_DRIFT" as const;
export const ERR_WAL_TAINT_DROPPED = "ERR_WAL_TAINT_DROPPED" as const;

export type WalRecordKind = "JOURNAL_COMMIT" | "TAINT_TRANSITION" | "MID_FLIGHT_PREPARE";

export interface WalRecordBody {
  readonly seqId: number;
  readonly epoch: number;
  readonly kind: WalRecordKind;
  readonly accountRef: string;
  readonly book: ProvenanceClass;
  readonly diodeState: DiodeState;
  readonly deltaMicroPi: string;
  readonly committed: boolean;
  readonly prevRecordSha256: string;
  readonly aiDirectSigning: false;
}

export interface WalRecord extends WalRecordBody {
  readonly recordSha256: string;
}

export type WalFaultMode =
  | "NONE"
  | "TRUNCATED_TAIL"
  | "MID_FLIGHT_CRASH"
  | "OUT_OF_ORDER_REPLAY";

export interface WalQuarantineEntry {
  readonly seqId: number;
  readonly reasonCode: string;
  readonly message: string;
  readonly rawDigest: string;
}

export interface WalRecoveryReport {
  readonly schema: typeof WAL_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly faultMode: WalFaultMode;
  readonly totalFramesInspected: number;
  readonly replayedCommittedCount: number;
  readonly rolledBackUncommittedCount: number;
  readonly quarantinedCount: number;
  readonly quarantined: ReadonlyArray<WalQuarantineEntry>;
  readonly recoveredCbTotalMicroPi: string;
  readonly recoveredNcbTotalMicroPi: string;
  readonly expectedCbTotalMicroPi: string;
  readonly expectedNcbTotalMicroPi: string;
  readonly balanceDiscrepancyMicroPi: string;
  readonly recordedTaintCount: number;
  readonly recoveredTaintCount: number;
  readonly taintedAccounts: ReadonlyArray<string>;
  readonly recoveredStateRootSha256: string;
  readonly expectedStateRootSha256: string;
  readonly ok: boolean;
  readonly errors: ReadonlyArray<string>;
}

const GENESIS_PREV_HASH = "0".repeat(64);

export function computeWalRecordDigest(body: WalRecordBody): string {
  return sha256Hex(canonicalJsonStringify(body));
}

export function appendWalRecord(
  log: ReadonlyArray<WalRecord>,
  input: {
    readonly epoch: number;
    readonly kind: WalRecordKind;
    readonly accountRef: string;
    readonly book: ProvenanceClass;
    readonly diodeState: DiodeState;
    readonly deltaMicroPi: bigint;
    readonly committed: boolean;
  }
): ReadonlyArray<WalRecord> {
  const prev = log[log.length - 1];
  const seqId = prev ? prev.seqId + 1 : 1;
  const prevRecordSha256 = prev ? prev.recordSha256 : GENESIS_PREV_HASH;
  const body: WalRecordBody = {
    seqId,
    epoch: input.epoch,
    kind: input.kind,
    accountRef: input.accountRef,
    book: input.book,
    diodeState: input.diodeState,
    deltaMicroPi: input.deltaMicroPi.toString(10),
    committed: input.committed,
    prevRecordSha256,
    aiDirectSigning: AI_DIRECT_SIGNING,
  };
  return [
    ...log,
    {
      ...body,
      recordSha256: computeWalRecordDigest(body),
    },
  ];
}

export function createSampleCommittedWal(): ReadonlyArray<WalRecord> {
  let log: ReadonlyArray<WalRecord> = [];
  log = appendWalRecord(log, {
    epoch: 8,
    kind: "JOURNAL_COMMIT",
    accountRef: "ACCT-MERCHANT-A",
    book: "CB",
    diodeState: "LOCKED_INTERNAL",
    deltaMicroPi: 2n * MICRO_SCALE,
    committed: true,
  });
  log = appendWalRecord(log, {
    epoch: 8,
    kind: "JOURNAL_COMMIT",
    accountRef: "ACCT-COOP-B",
    book: "CB",
    diodeState: "LOCKED_INTERNAL",
    deltaMicroPi: 1_500_000n,
    committed: true,
  });
  log = appendWalRecord(log, {
    epoch: 8,
    kind: "TAINT_TRANSITION",
    accountRef: "ACCT-CEX-HOP-C",
    book: "NCB",
    diodeState: "TAINTED_EXCHANGE",
    deltaMicroPi: 750_000n,
    committed: true,
  });
  log = appendWalRecord(log, {
    epoch: 8,
    kind: "JOURNAL_COMMIT",
    accountRef: "ACCT-MERCHANT-D",
    book: "CB",
    diodeState: "LOCKED_INTERNAL",
    deltaMicroPi: 500_000n,
    committed: true,
  });
  return log;
}

export function applyWalFaultMode(
  committedWal: ReadonlyArray<WalRecord>,
  faultMode: WalFaultMode
): ReadonlyArray<WalRecord> {
  if (faultMode === "NONE") {
    return committedWal;
  }
  if (faultMode === "TRUNCATED_TAIL") {
    const withExtra = appendWalRecord(committedWal, {
      epoch: 8,
      kind: "JOURNAL_COMMIT",
      accountRef: "ACCT-CRASH-TAIL",
      book: "CB",
      diodeState: "LOCKED_INTERNAL",
      deltaMicroPi: 999_000n,
      committed: true,
    });
    const last = withExtra[withExtra.length - 1];
    if (!last) return withExtra;
    const corrupted: WalRecord = {
      ...last,
      deltaMicroPi: "99900", // simulated truncated tail byte mutation
      recordSha256: last.recordSha256.slice(0, 48) + "0000000000000000",
    };
    return [...withExtra.slice(0, -1), corrupted];
  }
  if (faultMode === "MID_FLIGHT_CRASH") {
    return appendWalRecord(committedWal, {
      epoch: 8,
      kind: "MID_FLIGHT_PREPARE",
      accountRef: "ACCT-UNCOMMITTED-X",
      book: "CB",
      diodeState: "LOCKED_INTERNAL",
      deltaMicroPi: 3_000_000n,
      committed: false,
    });
  }
  // OUT_OF_ORDER_REPLAY: append record with skipped/reversed sequence ID
  const last = committedWal[committedWal.length - 1];
  const prevHash = last ? last.recordSha256 : GENESIS_PREV_HASH;
  const badBody: WalRecordBody = {
    seqId: last ? last.seqId - 1 : 99,
    epoch: 8,
    kind: "JOURNAL_COMMIT",
    accountRef: "ACCT-OOO-Z",
    book: "CB",
    diodeState: "LOCKED_INTERNAL",
    deltaMicroPi: 123_456n.toString(10),
    committed: true,
    prevRecordSha256: prevHash,
    aiDirectSigning: AI_DIRECT_SIGNING,
  };
  return [
    ...committedWal,
    {
      ...badBody,
      recordSha256: computeWalRecordDigest(badBody),
    },
  ];
}

function computeCommittedStateSnapshot(records: ReadonlyArray<WalRecord>): {
  cbTotal: bigint;
  ncbTotal: bigint;
  taintedAccounts: string[];
  stateRootSha256: string;
} {
  let cbTotal = 0n;
  let ncbTotal = 0n;
  const taintSet = new Set<string>();
  const leafDigests: string[] = [];

  for (const r of records) {
    if (!r.committed) continue;
    const delta = BigInt(r.deltaMicroPi);
    if (r.diodeState === "TAINTED_EXCHANGE" || r.book === "NCB") {
      ncbTotal += delta;
      taintSet.add(r.accountRef);
    } else {
      cbTotal += delta;
    }
    leafDigests.push(r.recordSha256);
  }

  const taintedAccounts = Array.from(taintSet).sort();
  const stateRootSha256 = sha256Hex(
    canonicalJsonStringify({
      cbTotal: cbTotal.toString(10),
      ncbTotal: ncbTotal.toString(10),
      taintedAccounts,
      leafDigests,
    })
  );

  return { cbTotal, ncbTotal, taintedAccounts, stateRootSha256 };
}

export function recoverWalDeterministically(input: {
  readonly baselineCommittedWal: ReadonlyArray<WalRecord>;
  readonly replayedFrames: ReadonlyArray<WalRecord>;
  readonly faultMode?: WalFaultMode;
}): WalRecoveryReport {
  const faultMode: WalFaultMode = input.faultMode ?? "NONE";
  const expected = computeCommittedStateSnapshot(input.baselineCommittedWal);

  const acceptedCommitted: WalRecord[] = [];
  const quarantined: WalQuarantineEntry[] = [];
  const errors: string[] = [];
  let rolledBackUncommittedCount = 0;
  let expectedNextSeq = 1;
  let expectedPrevHash = GENESIS_PREV_HASH;

  for (const frame of input.replayedFrames) {
    const body: WalRecordBody = {
      seqId: frame.seqId,
      epoch: frame.epoch,
      kind: frame.kind,
      accountRef: frame.accountRef,
      book: frame.book,
      diodeState: frame.diodeState,
      deltaMicroPi: frame.deltaMicroPi,
      committed: frame.committed,
      prevRecordSha256: frame.prevRecordSha256,
      aiDirectSigning: frame.aiDirectSigning,
    };

    const recomputed = computeWalRecordDigest(body);
    if (frame.aiDirectSigning !== false) {
      quarantined.push({
        seqId: frame.seqId,
        reasonCode: ERR_WAL_CHECKSUM_MISMATCH,
        message: `Frame seq=${frame.seqId} rejected: aiDirectSigning must be false.`,
        rawDigest: frame.recordSha256,
      });
      break;
    }

    if (
      recomputed !== frame.recordSha256 ||
      frame.prevRecordSha256 !== expectedPrevHash
    ) {
      quarantined.push({
        seqId: frame.seqId,
        reasonCode: ERR_WAL_CHECKSUM_MISMATCH,
        message: `Truncated or corrupted WAL frame quarantined at seq=${frame.seqId}.`,
        rawDigest: frame.recordSha256,
      });
      break;
    }

    if (frame.seqId !== expectedNextSeq) {
      quarantined.push({
        seqId: frame.seqId,
        reasonCode: ERR_WAL_OUT_OF_ORDER,
        message: `Out-of-order WAL sequence detected: expected ${expectedNextSeq}, received ${frame.seqId}.`,
        rawDigest: frame.recordSha256,
      });
      break;
    }

    if (!frame.committed) {
      rolledBackUncommittedCount += 1;
      expectedPrevHash = frame.recordSha256;
      expectedNextSeq += 1;
      continue;
    }

    acceptedCommitted.push(frame);
    expectedPrevHash = frame.recordSha256;
    expectedNextSeq += 1;
  }

  const recovered = computeCommittedStateSnapshot(acceptedCommitted);
  const balanceDiscrepancy =
    (recovered.cbTotal - expected.cbTotal) +
    (recovered.ncbTotal - expected.ncbTotal);

  if (
    recovered.cbTotal !== expected.cbTotal ||
    recovered.ncbTotal !== expected.ncbTotal
  ) {
    errors.push(
      `${ERR_WAL_SUPPLY_DRIFT}: Recovered totals differ from committed baseline.`
    );
  }

  for (const acct of expected.taintedAccounts) {
    if (!recovered.taintedAccounts.includes(acct)) {
      errors.push(
        `${ERR_WAL_TAINT_DROPPED}: Tainted account ${acct} missing after WAL recovery.`
      );
    }
  }

  if (recovered.stateRootSha256 !== expected.stateRootSha256) {
    errors.push(
      `Recovered state root (${recovered.stateRootSha256}) does not match expected committed root (${expected.stateRootSha256}).`
    );
  }

  return {
    schema: WAL_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    faultMode,
    totalFramesInspected: input.replayedFrames.length,
    replayedCommittedCount: acceptedCommitted.length,
    rolledBackUncommittedCount,
    quarantinedCount: quarantined.length,
    quarantined,
    recoveredCbTotalMicroPi: recovered.cbTotal.toString(10),
    recoveredNcbTotalMicroPi: recovered.ncbTotal.toString(10),
    expectedCbTotalMicroPi: expected.cbTotal.toString(10),
    expectedNcbTotalMicroPi: expected.ncbTotal.toString(10),
    balanceDiscrepancyMicroPi: balanceDiscrepancy.toString(10),
    recordedTaintCount: expected.taintedAccounts.length,
    recoveredTaintCount: recovered.taintedAccounts.length,
    taintedAccounts: recovered.taintedAccounts,
    recoveredStateRootSha256: recovered.stateRootSha256,
    expectedStateRootSha256: expected.stateRootSha256,
    ok: errors.length === 0,
    errors,
  };
}
