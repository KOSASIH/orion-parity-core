/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V8.0 Historical Epoch Checkpoint Compactor.
 * Folds finalized multi-epoch CB/NCB history into a compact verifiable snapshot
 * while retaining SHA-256 inclusion proofs for every CB -> NCB taint transition
 * and reserve circuit-breaker event.
 * Rejects any compaction that drops taint (ERR_COMPACTION_TAINT_LOSS) or alters
 * aggregate CB/NCB supply by even 1n micro-unit (ERR_COMPACTION_SUPPLY_DRIFT).
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  type CircuitBreakerState,
  EXECUTION_MODE,
  MICRO_SCALE,
  sha256Hex,
} from "../../shared/src/index.ts";

export const CHECKPOINT_SCHEMA = "op-checkpoint/8.0" as const;

export const ERR_COMPACTION_TAINT_LOSS = "ERR_COMPACTION_TAINT_LOSS" as const;
export const ERR_COMPACTION_SUPPLY_DRIFT = "ERR_COMPACTION_SUPPLY_DRIFT" as const;

export interface FinalizedEpochSummary {
  readonly epoch: number;
  readonly stateRootSha256: string;
  readonly cbSupplyMicroPi: string;
  readonly ncbSupplyMicroPi: string;
  readonly taintTransitions: ReadonlyArray<string>;
  readonly reserveCoverageBps: string;
  readonly circuitBreakerState: CircuitBreakerState;
}

export interface CompactedProofEntry {
  readonly id: string;
  readonly epoch: number;
  readonly kind: "TAINT_TRANSITION" | "CIRCUIT_BREAKER_EVENT";
  readonly inclusionProofSha256: string;
}

export interface CompactedEpochSnapshot {
  readonly schema: typeof CHECKPOINT_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly epochRangeStart: number;
  readonly epochRangeEnd: number;
  readonly sourceEpochCount: number;
  readonly totalCbSupplyMicroPi: string;
  readonly totalNcbSupplyMicroPi: string;
  readonly retainedTaintIds: ReadonlyArray<string>;
  readonly retainedBreakerEpochs: ReadonlyArray<number>;
  readonly inclusionProofs: ReadonlyArray<CompactedProofEntry>;
  readonly snapshotRootSha256: string;
}

export interface CompactionResult {
  readonly ok: boolean;
  readonly errorCode?: string;
  readonly errorMessage?: string;
  readonly snapshot: CompactedEpochSnapshot | null;
  readonly sourceCbTotalMicroPi: string;
  readonly sourceNcbTotalMicroPi: string;
  readonly candidateCbTotalMicroPi: string;
  readonly candidateNcbTotalMicroPi: string;
  readonly supplyDriftMicroPi: string;
  readonly sourceTaintCount: number;
  readonly retainedTaintCount: number;
}

export function createSampleEpochHistory(): ReadonlyArray<FinalizedEpochSummary> {
  const raw: ReadonlyArray<Omit<FinalizedEpochSummary, "stateRootSha256">> = [
    {
      epoch: 1,
      cbSupplyMicroPi: (1n * MICRO_SCALE).toString(10),
      ncbSupplyMicroPi: "0",
      taintTransitions: [],
      reserveCoverageBps: "10800",
      circuitBreakerState: "CLOSED",
    },
    {
      epoch: 2,
      cbSupplyMicroPi: (2n * MICRO_SCALE).toString(10),
      ncbSupplyMicroPi: "250000",
      taintTransitions: ["TAINT-EP2-CEX-01"],
      reserveCoverageBps: "10500",
      circuitBreakerState: "CLOSED",
    },
    {
      epoch: 3,
      cbSupplyMicroPi: (1n * MICRO_SCALE).toString(10),
      ncbSupplyMicroPi: "500000",
      taintTransitions: ["TAINT-EP3-MIX-DUST-02"],
      reserveCoverageBps: "9999",
      circuitBreakerState: "CIRCUIT_BREAKER_OPEN",
    },
    {
      epoch: 4,
      cbSupplyMicroPi: (3n * MICRO_SCALE).toString(10),
      ncbSupplyMicroPi: "750000",
      taintTransitions: ["TAINT-EP4-BRIDGE-03"],
      reserveCoverageBps: "10420",
      circuitBreakerState: "CLOSED",
    },
    {
      epoch: 5,
      cbSupplyMicroPi: (1_500_000n).toString(10),
      ncbSupplyMicroPi: "0",
      taintTransitions: [],
      reserveCoverageBps: "10610",
      circuitBreakerState: "CLOSED",
    },
  ];
  return raw.map((e) => ({
    ...e,
    stateRootSha256: sha256Hex(canonicalJsonStringify(e)),
  }));
}

export function compactEpochHistory(input: {
  readonly sourceEpochs: ReadonlyArray<FinalizedEpochSummary>;
  readonly candidateSupplyDeltaCbMicroPi?: bigint;
  readonly candidateSupplyDeltaNcbMicroPi?: bigint;
  readonly omitTaintTransitionId?: string;
}): CompactionResult {
  let sourceCb = 0n;
  let sourceNcb = 0n;
  const allTaints: Array<{ id: string; epoch: number; root: string }> = [];
  const breakerEpochs: Array<{ epoch: number; bps: string; root: string }> = [];

  for (const ep of input.sourceEpochs) {
    sourceCb += BigInt(ep.cbSupplyMicroPi);
    sourceNcb += BigInt(ep.ncbSupplyMicroPi);
    for (const id of ep.taintTransitions) {
      allTaints.push({ id, epoch: ep.epoch, root: ep.stateRootSha256 });
    }
    if (ep.circuitBreakerState === "CIRCUIT_BREAKER_OPEN") {
      breakerEpochs.push({
        epoch: ep.epoch,
        bps: ep.reserveCoverageBps,
        root: ep.stateRootSha256,
      });
    }
  }

  const candidateCb = sourceCb + (input.candidateSupplyDeltaCbMicroPi ?? 0n);
  const candidateNcb = sourceNcb + (input.candidateSupplyDeltaNcbMicroPi ?? 0n);
  const supplyDrift = (candidateCb - sourceCb) + (candidateNcb - sourceNcb);

  const retainedTaints = input.omitTaintTransitionId
    ? allTaints.filter((t) => t.id !== input.omitTaintTransitionId)
    : allTaints;

  if (retainedTaints.length !== allTaints.length) {
    return {
      ok: false,
      errorCode: ERR_COMPACTION_TAINT_LOSS,
      errorMessage: `Compaction rejected: omitted taint transition "${input.omitTaintTransitionId ?? ""}". All TAINTED_EXCHANGE proofs must be retained.`,
      snapshot: null,
      sourceCbTotalMicroPi: sourceCb.toString(10),
      sourceNcbTotalMicroPi: sourceNcb.toString(10),
      candidateCbTotalMicroPi: candidateCb.toString(10),
      candidateNcbTotalMicroPi: candidateNcb.toString(10),
      supplyDriftMicroPi: supplyDrift.toString(10),
      sourceTaintCount: allTaints.length,
      retainedTaintCount: retainedTaints.length,
    };
  }

  if (candidateCb !== sourceCb || candidateNcb !== sourceNcb) {
    return {
      ok: false,
      errorCode: ERR_COMPACTION_SUPPLY_DRIFT,
      errorMessage: `Compaction rejected: supply drift detected (CB delta=${(candidateCb - sourceCb).toString(10)} μPI, NCB delta=${(candidateNcb - sourceNcb).toString(10)} μPI).`,
      snapshot: null,
      sourceCbTotalMicroPi: sourceCb.toString(10),
      sourceNcbTotalMicroPi: sourceNcb.toString(10),
      candidateCbTotalMicroPi: candidateCb.toString(10),
      candidateNcbTotalMicroPi: candidateNcb.toString(10),
      supplyDriftMicroPi: supplyDrift.toString(10),
      sourceTaintCount: allTaints.length,
      retainedTaintCount: retainedTaints.length,
    };
  }

  const inclusionProofs: CompactedProofEntry[] = [
    ...retainedTaints.map((t) => ({
      id: t.id,
      epoch: t.epoch,
      kind: "TAINT_TRANSITION" as const,
      inclusionProofSha256: sha256Hex(
        `ORION-COMPACT-PROOF|TAINT|${t.epoch}|${t.id}|${t.root}`
      ),
    })),
    ...breakerEpochs.map((b) => ({
      id: `BREAKER-EP${b.epoch}-${b.bps}BPS`,
      epoch: b.epoch,
      kind: "CIRCUIT_BREAKER_EVENT" as const,
      inclusionProofSha256: sha256Hex(
        `ORION-COMPACT-PROOF|BREAKER|${b.epoch}|${b.bps}|${b.root}`
      ),
    })),
  ];

  const sortedEpochs = [...input.sourceEpochs].sort((a, b) => a.epoch - b.epoch);
  const startEpoch = sortedEpochs[0]?.epoch ?? 0;
  const endEpoch = sortedEpochs[sortedEpochs.length - 1]?.epoch ?? 0;

  const body = {
    schema: CHECKPOINT_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    epochRangeStart: startEpoch,
    epochRangeEnd: endEpoch,
    sourceEpochCount: input.sourceEpochs.length,
    totalCbSupplyMicroPi: candidateCb.toString(10),
    totalNcbSupplyMicroPi: candidateNcb.toString(10),
    retainedTaintIds: retainedTaints.map((t) => t.id).sort(),
    retainedBreakerEpochs: breakerEpochs.map((b) => b.epoch),
    inclusionProofs,
  };

  return {
    ok: true,
    snapshot: {
      ...body,
      snapshotRootSha256: sha256Hex(canonicalJsonStringify(body)),
    },
    sourceCbTotalMicroPi: sourceCb.toString(10),
    sourceNcbTotalMicroPi: sourceNcb.toString(10),
    candidateCbTotalMicroPi: candidateCb.toString(10),
    candidateNcbTotalMicroPi: candidateNcb.toString(10),
    supplyDriftMicroPi: "0",
    sourceTaintCount: allTaints.length,
    retainedTaintCount: retainedTaints.length,
  };
}
