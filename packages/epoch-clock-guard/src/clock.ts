/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V16.0 Monotonic Epoch Clock Guard.
 * Pure integer BigInt Hybrid Logical Clock (HLC) and monotonic epoch sequence
 * verifier detecting wall-clock rollbacks, stale epochs, and out-of-order
 * quorum attestations without floating-point timestamps.
 */

import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  OrionParityError,
  parseUnsignedBigInt,
  sha256Hex,
} from "../../shared/src/index.ts";

export interface HlcTimestamp {
  readonly wallUnixSec: bigint;
  readonly logical: bigint;
}

export interface ClockGuardState {
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: typeof AI_DIRECT_SIGNING;
  readonly epoch: number;
  readonly sequence: number;
  readonly hlc: HlcTimestamp;
  readonly maxBackwardSkewSec: bigint;
  readonly acceptedCount: number;
  readonly lastEventDigestSha256: string;
}

export interface MonotonicEpochEvent {
  readonly eventId: string;
  readonly epoch: number;
  readonly sequence: number;
  readonly wallUnixSec: bigint | string;
  readonly logical: bigint | string;
  readonly aiDirectSigning?: boolean;
}

export function compareHlc(a: HlcTimestamp, b: HlcTimestamp): -1 | 0 | 1 {
  if (a.wallUnixSec < b.wallUnixSec) return -1;
  if (a.wallUnixSec > b.wallUnixSec) return 1;
  if (a.logical < b.logical) return -1;
  if (a.logical > b.logical) return 1;
  return 0;
}

export function createInitialClockGuardState(options?: {
  readonly epoch?: number;
  readonly sequence?: number;
  readonly wallUnixSec?: bigint;
  readonly logical?: bigint;
  readonly maxBackwardSkewSec?: bigint;
}): ClockGuardState {
  return {
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    epoch: options?.epoch ?? 16,
    sequence: options?.sequence ?? 0,
    hlc: {
      wallUnixSec: options?.wallUnixSec ?? 1_798_800_000n,
      logical: options?.logical ?? 0n,
    },
    maxBackwardSkewSec: options?.maxBackwardSkewSec ?? 0n,
    acceptedCount: 0,
    lastEventDigestSha256: sha256Hex("ORION-CLOCK-GENESIS-V16"),
  };
}

/**
 * Verifies strict HLC monotonicity and epoch/sequence progression using pure BigInt math.
 */
export function verifyMonotonicEpochEvent(
  state: ClockGuardState,
  event: MonotonicEpochEvent
): ClockGuardState {
  if (event.aiDirectSigning === true) {
    throw new OrionParityError(
      "ERR_CLOCK_AI_SIGNING_FORBIDDEN",
      "Epoch clock event rejected: automated AI signing flag must remain false."
    );
  }

  const incomingWall =
    typeof event.wallUnixSec === "bigint"
      ? event.wallUnixSec
      : parseUnsignedBigInt(event.wallUnixSec, "wallUnixSec");
  const incomingLogical =
    typeof event.logical === "bigint"
      ? event.logical
      : parseUnsignedBigInt(event.logical, "logical");

  // 1. Check wall-clock rollback against allowed backward skew
  if (incomingWall + state.maxBackwardSkewSec < state.hlc.wallUnixSec) {
    throw new OrionParityError(
      "ERR_CLOCK_ROLLBACK_DETECTED",
      `Wall-clock rollback detected: incoming ${incomingWall.toString(10)}s is behind accepted ${state.hlc.wallUnixSec.toString(10)}s (max skew ${state.maxBackwardSkewSec.toString(10)}s).`,
      {
        eventId: event.eventId,
        incomingWallUnixSec: incomingWall.toString(10),
        acceptedWallUnixSec: state.hlc.wallUnixSec.toString(10),
      }
    );
  }

  // 2. Check stale epoch or out-of-order sequence
  if (event.epoch < state.epoch) {
    throw new OrionParityError(
      "ERR_STALE_EPOCH_REJECTED",
      `Stale epoch rejected: incoming epoch ${String(event.epoch)} < current ${String(state.epoch)}.`,
      {
        eventId: event.eventId,
        incomingEpoch: String(event.epoch),
        currentEpoch: String(state.epoch),
      }
    );
  }

  if (event.epoch === state.epoch && event.sequence <= state.sequence) {
    throw new OrionParityError(
      "ERR_STALE_EPOCH_REJECTED",
      `Out-of-order sequence rejected in epoch ${String(event.epoch)}: incoming seq ${String(event.sequence)} <= current ${String(state.sequence)}.`,
      {
        eventId: event.eventId,
        incomingSequence: String(event.sequence),
        currentSequence: String(state.sequence),
      }
    );
  }

  // 3. Advance HLC deterministically (pure BigInt)
  let nextHlc: HlcTimestamp;
  if (incomingWall > state.hlc.wallUnixSec) {
    nextHlc = { wallUnixSec: incomingWall, logical: incomingLogical };
  } else {
    const baseLogical =
      incomingLogical > state.hlc.logical ? incomingLogical : state.hlc.logical;
    nextHlc = { wallUnixSec: state.hlc.wallUnixSec, logical: baseLogical + 1n };
  }

  const nextDigest = sha256Hex(
    `${state.lastEventDigestSha256}|${event.eventId}|${String(event.epoch)}|${String(event.sequence)}|${nextHlc.wallUnixSec.toString(10)}|${nextHlc.logical.toString(10)}`
  );

  return {
    ...state,
    epoch: event.epoch,
    sequence: event.sequence,
    hlc: nextHlc,
    acceptedCount: state.acceptedCount + 1,
    lastEventDigestSha256: nextDigest,
  };
}
