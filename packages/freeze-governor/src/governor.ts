/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V17.0 Timelocked Quorum Freeze Governor.
 * Deterministic emergency pause & recovery state machine:
 *   RUNNING -> FROZEN_EMERGENCY -> TIMELOCK_COOLDOWN -> RUNNING
 * Governed strictly by 3-of-5 distinct human/hardware reviewer slots
 * (aiDirectSigning: false) and monotonic BigInt epoch clocks.
 */

import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  MIN_RESERVE_BPS,
  OrionParityError,
  parseUnsignedBigInt,
  QUORUM_THRESHOLD,
  sha256Hex,
} from "../../shared/src/index.ts";
import {
  type ClockGuardState,
  createInitialClockGuardState,
  verifyMonotonicEpochEvent,
} from "../../epoch-clock-guard/src/index.ts";

export type FreezeGovernorPhase =
  | "RUNNING"
  | "FROZEN_EMERGENCY"
  | "TIMELOCK_COOLDOWN";

export type FreezeReasonCode =
  | "RESERVE_BREACH"
  | "FORK_DETECTED"
  | "NULLIFIER_REPLAY"
  | "MANUAL_EMERGENCY";

export interface FreezeGovernorState {
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: typeof AI_DIRECT_SIGNING;
  readonly phase: FreezeGovernorPhase;
  readonly clock: ClockGuardState;
  readonly timelockDurationEpochs: number;
  readonly cooldownStartedEpoch: number | null;
  readonly unlockEligibleEpoch: number | null;
  readonly freezeReason: FreezeReasonCode | null;
  readonly activeApproverIds: ReadonlyArray<string>;
  readonly transitionCount: number;
  readonly stateDigestSha256: string;
}

function uniqueSorted(ids: ReadonlyArray<string>): string[] {
  return Array.from(
    new Set(ids.map((id) => id.trim()).filter((id) => id.length > 0))
  ).sort();
}

function digestState(
  phase: FreezeGovernorPhase,
  epoch: number,
  sequence: number,
  unlockEligibleEpoch: number | null,
  reason: FreezeReasonCode | null,
  approvers: ReadonlyArray<string>
): string {
  return sha256Hex(
    [
      "ORION-FREEZE-V17",
      EXECUTION_MODE,
      String(AI_DIRECT_SIGNING),
      phase,
      String(epoch),
      String(sequence),
      unlockEligibleEpoch === null ? "NONE" : String(unlockEligibleEpoch),
      reason ?? "NONE",
      approvers.join(","),
    ].join("|")
  );
}

export function createInitialFreezeGovernorState(options?: {
  readonly epoch?: number;
  readonly timelockDurationEpochs?: number;
  readonly wallUnixSec?: bigint;
}): FreezeGovernorState {
  const epoch = options?.epoch ?? 17;
  const timelockDurationEpochs = options?.timelockDurationEpochs ?? 3;
  const clock = createInitialClockGuardState({
    epoch,
    sequence: 0,
    wallUnixSec: options?.wallUnixSec ?? 1_798_900_000n,
    logical: 0n,
    maxBackwardSkewSec: 0n,
  });

  return {
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    phase: "RUNNING",
    clock,
    timelockDurationEpochs,
    cooldownStartedEpoch: null,
    unlockEligibleEpoch: null,
    freezeReason: null,
    activeApproverIds: [],
    transitionCount: 0,
    stateDigestSha256: digestState("RUNNING", epoch, 0, null, null, []),
  };
}

export function triggerEmergencyFreeze(
  state: FreezeGovernorState,
  input: {
    readonly reason: FreezeReasonCode;
    readonly epoch: number;
    readonly sequence: number;
    readonly wallUnixSec: bigint | string;
    readonly logical?: bigint | string;
    readonly aiDirectSigning?: boolean;
  }
): FreezeGovernorState {
  if (input.aiDirectSigning === true) {
    throw new OrionParityError(
      "ERR_FREEZE_AI_SIGNING_FORBIDDEN",
      "Emergency freeze rejected: automated AI signing flag must remain false."
    );
  }

  const nextClock = verifyMonotonicEpochEvent(state.clock, {
    eventId: `FREEZE-${input.reason}-${String(input.epoch)}-${String(input.sequence)}`,
    epoch: input.epoch,
    sequence: input.sequence,
    wallUnixSec: input.wallUnixSec,
    logical: input.logical ?? 0n,
    aiDirectSigning: false,
  });

  return {
    ...state,
    phase: "FROZEN_EMERGENCY",
    clock: nextClock,
    cooldownStartedEpoch: null,
    unlockEligibleEpoch: null,
    freezeReason: input.reason,
    activeApproverIds: [],
    transitionCount: state.transitionCount + 1,
    stateDigestSha256: digestState(
      "FROZEN_EMERGENCY",
      nextClock.epoch,
      nextClock.sequence,
      null,
      input.reason,
      []
    ),
  };
}

export function startTimelockCooldown(
  state: FreezeGovernorState,
  input: {
    readonly approverIds: ReadonlyArray<string>;
    readonly epoch: number;
    readonly sequence: number;
    readonly wallUnixSec: bigint | string;
    readonly logical?: bigint | string;
    readonly aiDirectSigning?: boolean;
  }
): FreezeGovernorState {
  if (input.aiDirectSigning === true) {
    throw new OrionParityError(
      "ERR_FREEZE_AI_SIGNING_FORBIDDEN",
      "Timelock cooldown rejected: automated AI signing flag must remain false."
    );
  }
  if (state.phase !== "FROZEN_EMERGENCY") {
    throw new OrionParityError(
      "ERR_FREEZE_INVALID_TRANSITION",
      `Cannot start timelock cooldown from phase ${state.phase}; expected FROZEN_EMERGENCY.`
    );
  }

  const approvers = uniqueSorted(input.approverIds);
  if (approvers.length < QUORUM_THRESHOLD) {
    throw new OrionParityError(
      "ERR_FREEZE_QUORUM_SHORTFALL",
      `Starting timelock cooldown requires ${String(QUORUM_THRESHOLD)}-of-5 distinct human/hardware approvers (received ${String(approvers.length)}).`,
      { approverCount: String(approvers.length) }
    );
  }

  const nextClock = verifyMonotonicEpochEvent(state.clock, {
    eventId: `COOLDOWN-${String(input.epoch)}-${String(input.sequence)}`,
    epoch: input.epoch,
    sequence: input.sequence,
    wallUnixSec: input.wallUnixSec,
    logical: input.logical ?? 0n,
    aiDirectSigning: false,
  });

  const unlockEligibleEpoch = nextClock.epoch + state.timelockDurationEpochs;

  return {
    ...state,
    phase: "TIMELOCK_COOLDOWN",
    clock: nextClock,
    cooldownStartedEpoch: nextClock.epoch,
    unlockEligibleEpoch,
    activeApproverIds: approvers,
    transitionCount: state.transitionCount + 1,
    stateDigestSha256: digestState(
      "TIMELOCK_COOLDOWN",
      nextClock.epoch,
      nextClock.sequence,
      unlockEligibleEpoch,
      state.freezeReason,
      approvers
    ),
  };
}

export function completeUnfreeze(
  state: FreezeGovernorState,
  input: {
    readonly approverIds: ReadonlyArray<string>;
    readonly reserveCoverageBps: bigint | string;
    readonly epoch: number;
    readonly sequence: number;
    readonly wallUnixSec: bigint | string;
    readonly logical?: bigint | string;
    readonly aiDirectSigning?: boolean;
  }
): FreezeGovernorState {
  if (input.aiDirectSigning === true) {
    throw new OrionParityError(
      "ERR_FREEZE_AI_SIGNING_FORBIDDEN",
      "Unfreeze rejected: automated AI signing flag must remain false."
    );
  }
  if (state.phase !== "TIMELOCK_COOLDOWN" || state.unlockEligibleEpoch === null) {
    throw new OrionParityError(
      "ERR_FREEZE_INVALID_TRANSITION",
      `Cannot complete unfreeze from phase ${state.phase}; must pass through TIMELOCK_COOLDOWN.`
    );
  }

  const approvers = uniqueSorted(input.approverIds);
  if (approvers.length < QUORUM_THRESHOLD) {
    throw new OrionParityError(
      "ERR_FREEZE_QUORUM_SHORTFALL",
      `Unfreeze requires ${String(QUORUM_THRESHOLD)}-of-5 distinct human/hardware approvers (received ${String(approvers.length)}).`,
      { approverCount: String(approvers.length) }
    );
  }

  // Advance monotonic clock check first so stale epochs cannot spoof expiry.
  const nextClock = verifyMonotonicEpochEvent(state.clock, {
    eventId: `UNFREEZE-${String(input.epoch)}-${String(input.sequence)}`,
    epoch: input.epoch,
    sequence: input.sequence,
    wallUnixSec: input.wallUnixSec,
    logical: input.logical ?? 0n,
    aiDirectSigning: false,
  });

  if (nextClock.epoch < state.unlockEligibleEpoch) {
    throw new OrionParityError(
      "ERR_TIMELOCK_NOT_ELAPSED",
      `Timelock has not elapsed: current epoch ${String(nextClock.epoch)} < eligible epoch ${String(state.unlockEligibleEpoch)}.`,
      {
        currentEpoch: String(nextClock.epoch),
        unlockEligibleEpoch: String(state.unlockEligibleEpoch),
      }
    );
  }

  const bps =
    typeof input.reserveCoverageBps === "bigint"
      ? input.reserveCoverageBps
      : parseUnsignedBigInt(input.reserveCoverageBps, "reserveCoverageBps");
  if (bps < MIN_RESERVE_BPS) {
    throw new OrionParityError(
      "ERR_CIRCUIT_BREAKER_OPEN",
      `Unfreeze blocked while reserve coverage (${bps.toString(10)} bps) is below MIN_RESERVE_BPS (${MIN_RESERVE_BPS.toString(10)} bps).`,
      {
        reserveCoverageBps: bps.toString(10),
        minReserveBps: MIN_RESERVE_BPS.toString(10),
      }
    );
  }

  return {
    ...state,
    phase: "RUNNING",
    clock: nextClock,
    cooldownStartedEpoch: null,
    unlockEligibleEpoch: null,
    freezeReason: null,
    activeApproverIds: approvers,
    transitionCount: state.transitionCount + 1,
    stateDigestSha256: digestState(
      "RUNNING",
      nextClock.epoch,
      nextClock.sequence,
      null,
      null,
      approvers
    ),
  };
}
