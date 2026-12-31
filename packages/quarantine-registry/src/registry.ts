/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V9.0 Append-Only Incident & Lane Quarantine Registry.
 * Tracks fault codes, affected BigInt micro-PI exposure, containment timestamps,
 * pre/post SHA-256 state roots, and irreversible NCB taint retention across
 * recovery cycles. Clearing any containment lock requires verified post-checks,
 * reserve coverage >= MIN_RESERVE_BPS for fiat lanes, and explicit 3-of-5
 * human/hardware quorum confirmation (ERR_HEALER_QUORUM_REQUIRED).
 *
 * Pure integer BigInt math only. AI_DIRECT_SIGNING = false.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  MIN_RESERVE_BPS,
  QUORUM_THRESHOLD,
  sha256Hex,
} from "../../shared/src/index.ts";

export const QUARANTINE_SCHEMA = "op-quarantine/9.0" as const;

export const ERR_HEALER_QUORUM_REQUIRED = "ERR_HEALER_QUORUM_REQUIRED" as const;
export const ERR_HEALER_RESERVE_NOT_RESTORED = "ERR_HEALER_RESERVE_NOT_RESTORED" as const;
export const ERR_HEALER_AI_SIGNING_FORBIDDEN = "ERR_HEALER_AI_SIGNING_FORBIDDEN" as const;
export const ERR_HEALER_POSTCHECK_FAILED = "ERR_HEALER_POSTCHECK_FAILED" as const;
export const ERR_HEALER_INCIDENT_NOT_FOUND = "ERR_HEALER_INCIDENT_NOT_FOUND" as const;

export type QuarantineStatus = "QUARANTINED" | "CLEARED";

export interface QuarantineEntryBody {
  readonly seqId: number;
  readonly incidentId: string;
  readonly faultCode: string;
  readonly laneId: string;
  readonly epoch: number;
  readonly exposureMicroPi: string;
  readonly containedAtIso: string;
  readonly preStateRootSha256: string;
  readonly postStateRootSha256: string;
  readonly taintFlagsPreserved: true;
  readonly requiresReserveRestore: boolean;
  readonly actionTaken: string;
  readonly status: QuarantineStatus;
  readonly approvedSignerIds: ReadonlyArray<string>;
  readonly prevRecordSha256: string;
  readonly aiDirectSigning: false;
}

export interface QuarantineEntry extends QuarantineEntryBody {
  readonly recordSha256: string;
}

export interface QuarantineClearResult {
  readonly ok: boolean;
  readonly errorCode?: string;
  readonly errorMessage?: string;
  readonly registry: ReadonlyArray<QuarantineEntry>;
  readonly entry: QuarantineEntry | null;
}

const GENESIS_PREV_HASH = "0".repeat(64);

function hashEntryBody(body: QuarantineEntryBody): string {
  return sha256Hex(canonicalJsonStringify(body));
}

export function appendQuarantineEntry(
  registry: ReadonlyArray<QuarantineEntry>,
  input: {
    readonly incidentId: string;
    readonly faultCode: string;
    readonly laneId: string;
    readonly epoch: number;
    readonly exposureMicroPi: bigint;
    readonly containedAtIso: string;
    readonly preStateRootSha256: string;
    readonly postStateRootSha256: string;
    readonly requiresReserveRestore: boolean;
    readonly actionTaken: string;
  }
): ReadonlyArray<QuarantineEntry> {
  const prev = registry[registry.length - 1];
  const body: QuarantineEntryBody = {
    seqId: prev ? prev.seqId + 1 : 1,
    incidentId: input.incidentId,
    faultCode: input.faultCode,
    laneId: input.laneId,
    epoch: input.epoch,
    exposureMicroPi: input.exposureMicroPi.toString(10),
    containedAtIso: input.containedAtIso,
    preStateRootSha256: input.preStateRootSha256,
    postStateRootSha256: input.postStateRootSha256,
    taintFlagsPreserved: true,
    requiresReserveRestore: input.requiresReserveRestore,
    actionTaken: input.actionTaken,
    status: "QUARANTINED",
    approvedSignerIds: [],
    prevRecordSha256: prev ? prev.recordSha256 : GENESIS_PREV_HASH,
    aiDirectSigning: AI_DIRECT_SIGNING,
  };
  return [
    ...registry,
    {
      ...body,
      recordSha256: hashEntryBody(body),
    },
  ];
}

export function attemptReleaseQuarantineLock(input: {
  readonly registry: ReadonlyArray<QuarantineEntry>;
  readonly incidentId: string;
  readonly approvedSignerIds: ReadonlyArray<string>;
  readonly postChecksPassed: boolean;
  readonly reserveCoverageBps: bigint;
  readonly aiDirectSigningAttempt?: boolean;
  readonly clearedAtIso?: string;
}): QuarantineClearResult {
  const target = [...input.registry]
    .reverse()
    .find((e) => e.incidentId === input.incidentId);

  if (!target) {
    return {
      ok: false,
      errorCode: ERR_HEALER_INCIDENT_NOT_FOUND,
      errorMessage: `Incident "${input.incidentId}" not found in quarantine registry.`,
      registry: input.registry,
      entry: null,
    };
  }

  if (input.aiDirectSigningAttempt === true) {
    return {
      ok: false,
      errorCode: ERR_HEALER_AI_SIGNING_FORBIDDEN,
      errorMessage:
        "Quarantine release rejected: automated AI signing is permanently forbidden (aiDirectSigning=false).",
      registry: input.registry,
      entry: target,
    };
  }

  if (!input.postChecksPassed) {
    return {
      ok: false,
      errorCode: ERR_HEALER_POSTCHECK_FAILED,
      errorMessage:
        "Quarantine release rejected: deterministic post-check invariants have not passed.",
      registry: input.registry,
      entry: target,
    };
  }

  if (
    target.requiresReserveRestore &&
    input.reserveCoverageBps < MIN_RESERVE_BPS
  ) {
    return {
      ok: false,
      errorCode: ERR_HEALER_RESERVE_NOT_RESTORED,
      errorMessage: `Fiat containment lock cannot be released while reserve coverage (${input.reserveCoverageBps.toString(10)} bps) is below 10000 bps.`,
      registry: input.registry,
      entry: target,
    };
  }

  const uniqueSigners = Array.from(
    new Set(input.approvedSignerIds.map((s) => s.trim()).filter(Boolean))
  ).sort();
  if (uniqueSigners.length < QUORUM_THRESHOLD) {
    return {
      ok: false,
      errorCode: ERR_HEALER_QUORUM_REQUIRED,
      errorMessage: `Containment lock requires explicit 3-of-5 human/hardware quorum confirmation (received ${uniqueSigners.length}/5).`,
      registry: input.registry,
      entry: target,
    };
  }

  const prev = input.registry[input.registry.length - 1];
  const clearedBody: QuarantineEntryBody = {
    seqId: prev ? prev.seqId + 1 : 1,
    incidentId: target.incidentId,
    faultCode: target.faultCode,
    laneId: target.laneId,
    epoch: target.epoch,
    exposureMicroPi: target.exposureMicroPi,
    containedAtIso: input.clearedAtIso ?? "2026-12-31T04:10:00.000Z",
    preStateRootSha256: target.postStateRootSha256,
    postStateRootSha256: target.postStateRootSha256,
    taintFlagsPreserved: true,
    requiresReserveRestore: target.requiresReserveRestore,
    actionTaken: `CLEARED_BY_HUMAN_QUORUM (${uniqueSigners.length}/5) — NCB taint flags retained permanently`,
    status: "CLEARED",
    approvedSignerIds: uniqueSigners,
    prevRecordSha256: prev ? prev.recordSha256 : GENESIS_PREV_HASH,
    aiDirectSigning: AI_DIRECT_SIGNING,
  };

  const clearedEntry: QuarantineEntry = {
    ...clearedBody,
    recordSha256: hashEntryBody(clearedBody),
  };

  return {
    ok: true,
    registry: [...input.registry, clearedEntry],
    entry: clearedEntry,
  };
}

export function getActiveQuarantineEntries(
  registry: ReadonlyArray<QuarantineEntry>
): ReadonlyArray<QuarantineEntry> {
  const latestByIncident = new Map<string, QuarantineEntry>();
  for (const entry of registry) {
    latestByIncident.set(entry.incidentId, entry);
  }
  return Array.from(latestByIncident.values()).filter(
    (e) => e.status === "QUARANTINED"
  );
}

export function verifyQuarantineRegistryIntegrity(
  registry: ReadonlyArray<QuarantineEntry>
): { readonly valid: boolean; readonly totalExposureMicroPi: string; readonly error?: string } {
  let prevHash = GENESIS_PREV_HASH;
  let totalExposure = 0n;

  const latestByIncident = new Map<string, QuarantineEntry>();
  for (let i = 0; i < registry.length; i += 1) {
    const entry = registry[i];
    if (!entry) continue;
    const { recordSha256, ...body } = entry;
    if (entry.aiDirectSigning !== false) {
      return {
        valid: false,
        totalExposureMicroPi: "0",
        error: `Entry seq=${entry.seqId} violated aiDirectSigning=false.`,
      };
    }
    if (entry.seqId !== i + 1 || entry.prevRecordSha256 !== prevHash) {
      return {
        valid: false,
        totalExposureMicroPi: "0",
        error: `Hash-chain break at seq=${entry.seqId}.`,
      };
    }
    if (hashEntryBody(body) !== recordSha256) {
      return {
        valid: false,
        totalExposureMicroPi: "0",
        error: `Digest mismatch at seq=${entry.seqId}.`,
      };
    }
    if (entry.taintFlagsPreserved !== true) {
      return {
        valid: false,
        totalExposureMicroPi: "0",
        error: `Taint flag dropped at seq=${entry.seqId}.`,
      };
    }
    if (entry.status === "CLEARED" && entry.approvedSignerIds.length < QUORUM_THRESHOLD) {
      return {
        valid: false,
        totalExposureMicroPi: "0",
        error: `${ERR_HEALER_QUORUM_REQUIRED}: cleared entry seq=${entry.seqId} has < 3 signers.`,
      };
    }
    prevHash = recordSha256;
    latestByIncident.set(entry.incidentId, entry);
  }

  for (const e of latestByIncident.values()) {
    if (e.status === "QUARANTINED") {
      totalExposure += BigInt(e.exposureMicroPi);
    }
  }

  return {
    valid: true,
    totalExposureMicroPi: totalExposure.toString(10),
  };
}

export function buildQuarantineSummaryDigest(
  registry: ReadonlyArray<QuarantineEntry>
): string {
  return sha256Hex(
    canonicalJsonStringify({
      schema: QUARANTINE_SCHEMA,
      mode: EXECUTION_MODE,
      aiDirectSigning: AI_DIRECT_SIGNING,
      entries: registry,
    })
  );
}
