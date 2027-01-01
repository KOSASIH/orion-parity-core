/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V13.0 Bit-Exact Full-System Transcript Replay Verifier (op-transcript-replay/13.0).
 * Replays ordered CB clearing, NCB exchange hops, ecosystem bridge imports
 * (PiDualTx / AETHER-PI / pi-stable-revoluter-core), reserve changes, and WAL
 * checkpoints strictly in integer BigInt micro-units, failing immediately with
 * ERR_REPLAY_ROOT_DIVERGENCE on any 1n μPI, taint, or circuit-breaker mismatch.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  type CircuitBreakerState,
  type DiodeState,
  EXECUTION_MODE,
  OrionParityError,
  type ProvenanceClass,
  sha256Hex,
} from "../../shared/src/index.ts";
import { evaluateReserveVault } from "../../reserve-vault/src/index.ts";

export const TRANSCRIPT_SCHEMA = "op-transcript-replay/13.0" as const;
export const GENESIS_REPLAY_ROOT = "0".repeat(64);
export const ERR_REPLAY_ROOT_DIVERGENCE = "ERR_REPLAY_ROOT_DIVERGENCE" as const;
export const ERR_REPLAY_INVALID_STEP = "ERR_REPLAY_INVALID_STEP" as const;

export type ReplayStepKind =
  | "CB_CLEAR"
  | "NCB_EXCHANGE_HOP"
  | "BRIDGE_IMPORT"
  | "RESERVE_UPDATE"
  | "WAL_CHECKPOINT";

export interface ReplayStepInput {
  readonly stepId: string;
  readonly kind: ReplayStepKind;
  readonly epoch: number;
  readonly amountMicroPi: string;
  readonly originClass: ProvenanceClass;
  readonly bridgeProfile?: "pidualtx" | "aether-pi" | "stable-revoluter" | "custom";
  readonly verifiedReservesUsdMicro?: string;
  readonly circulatingCbLiabilitiesUsdMicro?: string;
  readonly memo: string;
}

export interface ReplayStateSnapshot {
  readonly cbBalanceMicroPi: string;
  readonly ncbBalanceMicroPi: string;
  readonly diodeState: DiodeState;
  readonly taintedExchangeLatched: boolean;
  readonly verifiedReservesUsdMicro: string;
  readonly circulatingCbLiabilitiesUsdMicro: string;
  readonly reserveCoverageBps: string;
  readonly circuitBreakerState: CircuitBreakerState;
  readonly walCheckpointSeq: number;
}

export interface ReplayStepRecord {
  readonly index: number;
  readonly stepId: string;
  readonly kind: ReplayStepKind;
  readonly epoch: number;
  readonly amountMicroPi: string;
  readonly prevRootSha256: string;
  readonly stepRootSha256: string;
  readonly stateAfter: ReplayStateSnapshot;
}

export interface TranscriptReplayResult {
  readonly schema: typeof TRANSCRIPT_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly genesisRootSha256: string;
  readonly headRootSha256: string;
  readonly stepCount: number;
  readonly steps: ReadonlyArray<ReplayStepRecord>;
  readonly finalState: ReplayStateSnapshot;
  readonly contentDigestSha256: string;
}

export interface ReplayVerificationOutcome {
  readonly ok: boolean;
  readonly errorCode: string | null;
  readonly divergedStepIndex: number | null;
  readonly divergedStepId: string | null;
  readonly expectedRootSha256: string | null;
  readonly actualRootSha256: string | null;
  readonly diffSummary: string | null;
  readonly replayed: TranscriptReplayResult;
}

function parseNonNegativeBigInt(raw: string, label: string): bigint {
  const cleaned = raw.trim();
  if (!/^(0|[1-9][0-9]*)$/.test(cleaned)) {
    throw new OrionParityError(
      ERR_REPLAY_INVALID_STEP,
      `${label} must be a non-negative integer decimal string (got "${raw}").`
    );
  }
  return BigInt(cleaned);
}

export function createDefaultReplayTranscript(): ReadonlyArray<ReplayStepInput> {
  return [
    {
      stepId: "STEP-01-CB-CLEAR",
      kind: "CB_CLEAR",
      epoch: 1,
      amountMicroPi: "2500000",
      originClass: "CB",
      memo: "Initial internal consensus merchant clearing",
    },
    {
      stepId: "STEP-02-BRIDGE-PIDUALTX",
      kind: "BRIDGE_IMPORT",
      epoch: 2,
      amountMicroPi: "1000000",
      originClass: "CB",
      bridgeProfile: "pidualtx",
      memo: "PiDualTx Contribution Balance import",
    },
    {
      stepId: "STEP-03-RESERVE-CLIFF",
      kind: "RESERVE_UPDATE",
      epoch: 3,
      amountMicroPi: "0",
      originClass: "CB",
      verifiedReservesUsdMicro: "999900000000",
      circulatingCbLiabilitiesUsdMicro: "1000000000000",
      memo: "Simulated 9,999 bps deficit opens circuit breaker",
    },
    {
      stepId: "STEP-04-RESERVE-RESTORE",
      kind: "RESERVE_UPDATE",
      epoch: 4,
      amountMicroPi: "0",
      originClass: "CB",
      verifiedReservesUsdMicro: "3455749000000",
      circulatingCbLiabilitiesUsdMicro: "3141590000000",
      memo: "Reserve restored to 11,000 bps (CLOSED)",
    },
    {
      stepId: "STEP-05-NCB-HOP",
      kind: "NCB_EXCHANGE_HOP",
      epoch: 5,
      amountMicroPi: "500000",
      originClass: "NCB",
      memo: "External exchange hop latches TAINTED_EXCHANGE permanently",
    },
    {
      stepId: "STEP-06-WAL-CHECKPOINT",
      kind: "WAL_CHECKPOINT",
      epoch: 6,
      amountMicroPi: "0",
      originClass: "NCB",
      bridgeProfile: "aether-pi",
      memo: "Final WAL checkpoint sealing CB/NCB state and taint flag",
    },
  ];
}

export function executeTranscriptReplay(
  inputs: ReadonlyArray<ReplayStepInput>
): TranscriptReplayResult {
  if (inputs.length === 0) {
    throw new OrionParityError(
      ERR_REPLAY_INVALID_STEP,
      "Replay transcript must contain at least one step."
    );
  }

  let cbBalance = 0n;
  let ncbBalance = 0n;
  let taintedExchangeLatched = false;
  let verifiedReserves = 3_455_749_000_000n;
  let liabilities = 3_141_590_000_000n;
  let walSeq = 0;
  let prevRoot = GENESIS_REPLAY_ROOT;

  const steps: ReplayStepRecord[] = inputs.map((step, index) => {
    const amount = parseNonNegativeBigInt(step.amountMicroPi, `${step.stepId}.amountMicroPi`);

    if (step.kind === "CB_CLEAR") {
      if (step.originClass === "NCB") {
        taintedExchangeLatched = true;
        ncbBalance += amount;
      } else {
        cbBalance += amount;
      }
    } else if (step.kind === "BRIDGE_IMPORT") {
      if (step.originClass === "NCB") {
        taintedExchangeLatched = true;
        ncbBalance += amount;
      } else {
        cbBalance += amount;
      }
    } else if (step.kind === "NCB_EXCHANGE_HOP") {
      taintedExchangeLatched = true;
      ncbBalance += amount;
    } else if (step.kind === "RESERVE_UPDATE") {
      if (step.verifiedReservesUsdMicro !== undefined) {
        verifiedReserves = parseNonNegativeBigInt(
          step.verifiedReservesUsdMicro,
          `${step.stepId}.verifiedReservesUsdMicro`
        );
      }
      if (step.circulatingCbLiabilitiesUsdMicro !== undefined) {
        liabilities = parseNonNegativeBigInt(
          step.circulatingCbLiabilitiesUsdMicro,
          `${step.stepId}.circulatingCbLiabilitiesUsdMicro`
        );
      }
    } else if (step.kind === "WAL_CHECKPOINT") {
      walSeq += 1;
    }

    const reserveEval = evaluateReserveVault({
      verifiedReservesUsdMicro: verifiedReserves,
      circulatingCbLiabilitiesUsdMicro: liabilities,
    });

    const diodeState: DiodeState = taintedExchangeLatched
      ? "TAINTED_EXCHANGE"
      : "LOCKED_INTERNAL";

    const stateAfter: ReplayStateSnapshot = {
      cbBalanceMicroPi: cbBalance.toString(10),
      ncbBalanceMicroPi: ncbBalance.toString(10),
      diodeState,
      taintedExchangeLatched,
      verifiedReservesUsdMicro: verifiedReserves.toString(10),
      circulatingCbLiabilitiesUsdMicro: liabilities.toString(10),
      reserveCoverageBps: reserveEval.reserveCoverageBps.toString(10),
      circuitBreakerState: reserveEval.circuitBreakerState,
      walCheckpointSeq: walSeq,
    };

    const stepRootSha256 = sha256Hex(
      canonicalJsonStringify({
        domain: "ORION_REPLAY_STEP_V13",
        index,
        prevRootSha256: prevRoot,
        stepId: step.stepId,
        kind: step.kind,
        epoch: step.epoch,
        amountMicroPi: amount.toString(10),
        originClass: step.originClass,
        bridgeProfile: step.bridgeProfile ?? null,
        stateAfter,
        aiDirectSigning: AI_DIRECT_SIGNING,
      })
    );

    const record: ReplayStepRecord = {
      index,
      stepId: step.stepId,
      kind: step.kind,
      epoch: step.epoch,
      amountMicroPi: amount.toString(10),
      prevRootSha256: prevRoot,
      stepRootSha256,
      stateAfter,
    };
    prevRoot = stepRootSha256;
    return record;
  });

  const last = steps[steps.length - 1]!;
  const body = {
    schema: TRANSCRIPT_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    genesisRootSha256: GENESIS_REPLAY_ROOT,
    headRootSha256: last.stepRootSha256,
    stepCount: steps.length,
    steps,
    finalState: last.stateAfter,
  };
  const contentDigestSha256 = sha256Hex(canonicalJsonStringify(body));
  return { ...body, contentDigestSha256 };
}

export function verifyTranscriptReplay(
  candidateSteps: ReadonlyArray<ReplayStepInput>,
  expectedTranscript: TranscriptReplayResult
): ReplayVerificationOutcome {
  const replayed = executeTranscriptReplay(candidateSteps);

  const checkLen = Math.min(replayed.steps.length, expectedTranscript.steps.length);
  for (let i = 0; i < checkLen; i += 1) {
    const actual = replayed.steps[i]!;
    const expected = expectedTranscript.steps[i]!;
    if (actual.stepRootSha256 !== expected.stepRootSha256) {
      const diffs: string[] = [];
      if (actual.amountMicroPi !== expected.amountMicroPi) {
        diffs.push(`amountMicroPi ${expected.amountMicroPi} -> ${actual.amountMicroPi}`);
      }
      if (actual.stateAfter.cbBalanceMicroPi !== expected.stateAfter.cbBalanceMicroPi) {
        diffs.push(`cbBalance ${expected.stateAfter.cbBalanceMicroPi} -> ${actual.stateAfter.cbBalanceMicroPi}`);
      }
      if (actual.stateAfter.ncbBalanceMicroPi !== expected.stateAfter.ncbBalanceMicroPi) {
        diffs.push(`ncbBalance ${expected.stateAfter.ncbBalanceMicroPi} -> ${actual.stateAfter.ncbBalanceMicroPi}`);
      }
      if (actual.stateAfter.diodeState !== expected.stateAfter.diodeState) {
        diffs.push(`diodeState ${expected.stateAfter.diodeState} -> ${actual.stateAfter.diodeState}`);
      }
      if (actual.stateAfter.circuitBreakerState !== expected.stateAfter.circuitBreakerState) {
        diffs.push(
          `circuitBreaker ${expected.stateAfter.circuitBreakerState} -> ${actual.stateAfter.circuitBreakerState}`
        );
      }
      if (diffs.length === 0) {
        diffs.push("step payload metadata changed");
      }
      return {
        ok: false,
        errorCode: ERR_REPLAY_ROOT_DIVERGENCE,
        divergedStepIndex: i,
        divergedStepId: actual.stepId,
        expectedRootSha256: expected.stepRootSha256,
        actualRootSha256: actual.stepRootSha256,
        diffSummary: diffs.join("; "),
        replayed,
      };
    }
  }

  if (replayed.stepCount !== expectedTranscript.stepCount) {
    return {
      ok: false,
      errorCode: ERR_REPLAY_ROOT_DIVERGENCE,
      divergedStepIndex: checkLen,
      divergedStepId: "STEP_COUNT_MISMATCH",
      expectedRootSha256: expectedTranscript.headRootSha256,
      actualRootSha256: replayed.headRootSha256,
      diffSummary: `stepCount ${String(expectedTranscript.stepCount)} -> ${String(replayed.stepCount)}`,
      replayed,
    };
  }

  return {
    ok: true,
    errorCode: null,
    divergedStepIndex: null,
    divergedStepId: null,
    expectedRootSha256: expectedTranscript.headRootSha256,
    actualRootSha256: replayed.headRootSha256,
    diffSummary: null,
    replayed,
  };
}
