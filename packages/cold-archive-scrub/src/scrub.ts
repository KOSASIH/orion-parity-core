/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V17.0 Long-Horizon Cold Archive Verifier (op-cold-archive/17.0).
 * Scrubs multi-epoch bundles across schemas 1.0 through 17.0 for bit-rot,
 * missing schema versions, broken SHA-256 parent links, altered BigInt
 * micro-unit strings, dropped TAINTED_EXCHANGE markers, and AI signing.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  parseUnsignedBigInt,
  sha256Hex,
} from "../../shared/src/index.ts";

export const ARCHIVE_GENESIS_PARENT =
  "0000000000000000000000000000000000000000000000000000000000000000" as const;

export interface ColdArchiveEpochEntry {
  readonly epoch: number;
  readonly schemaVersion: string;
  readonly parentDigestSha256: string;
  readonly cbVolumeMicroPi: string;
  readonly ncbVolumeMicroPi: string;
  readonly taintedExchangeLatched: boolean;
  readonly aiDirectSigning: boolean;
  readonly contentDigestSha256: string;
}

export interface ScrubFinding {
  readonly code:
    | "ERR_ARCHIVE_AI_SIGNING_FORBIDDEN"
    | "ERR_ARCHIVE_BIT_ROT_DETECTED"
    | "ERR_ARCHIVE_BROKEN_PARENT_LINK"
    | "ERR_ARCHIVE_MISSING_SCHEMA_VERSION"
    | "ERR_ARCHIVE_INVALID_MICRO_UNIT"
    | "ERR_ARCHIVE_TAINT_DROPPED";
  readonly epoch: number;
  readonly schemaVersion: string;
  readonly detail: string;
}

export interface ColdArchiveManifestV17 {
  readonly schema: "op-cold-archive/17.0";
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: typeof AI_DIRECT_SIGNING;
  readonly archiveId: string;
  readonly entriesScrubbed: number;
  readonly schemasCovered: ReadonlyArray<string>;
  readonly missingRequiredSchemas: ReadonlyArray<string>;
  readonly totalCbMicroPi: string;
  readonly totalNcbMicroPi: string;
  readonly taintLatched: boolean;
  readonly intact: boolean;
  readonly findings: ReadonlyArray<ScrubFinding>;
  readonly domesticRailsDecoupled: ReadonlyArray<"BI-FAST" | "QRIS">;
  readonly finalHeadDigestSha256: string;
  readonly manifestDigestSha256: string;
}

function digestEntry(entry: Omit<ColdArchiveEpochEntry, "contentDigestSha256">): string {
  return sha256Hex(canonicalJsonStringify(entry));
}

export function buildArchiveEntry(
  input: Omit<ColdArchiveEpochEntry, "contentDigestSha256">
): ColdArchiveEpochEntry {
  return {
    ...input,
    contentDigestSha256: digestEntry(input),
  };
}

export function createSampleColdArchive(): ReadonlyArray<ColdArchiveEpochEntry> {
  const specs: ReadonlyArray<{
    readonly epoch: number;
    readonly schemaVersion: string;
    readonly cb: string;
    readonly ncb: string;
    readonly tainted: boolean;
  }> = [
    { epoch: 1, schemaVersion: "op-envelope/1.0", cb: "1000000", ncb: "0", tainted: false },
    { epoch: 2, schemaVersion: "op-readiness/2.0", cb: "500000", ncb: "0", tainted: false },
    { epoch: 3, schemaVersion: "op-proof-bundle/3.0", cb: "250000", ncb: "0", tainted: false },
    { epoch: 4, schemaVersion: "op-conformance/4.0", cb: "300000", ncb: "0", tainted: false },
    { epoch: 5, schemaVersion: "op-solvency/5.0", cb: "400000", ncb: "0", tainted: false },
    { epoch: 6, schemaVersion: "op-audit-pack/6.0", cb: "200000", ncb: "0", tainted: false },
    { epoch: 7, schemaVersion: "op-vectors/7.0", cb: "150000", ncb: "0", tainted: false },
    { epoch: 8, schemaVersion: "op-release/8.0", cb: "100000", ncb: "0", tainted: false },
    { epoch: 9, schemaVersion: "op-incident/9.0", cb: "100000", ncb: "50000", tainted: true },
    { epoch: 10, schemaVersion: "op-live-feed/10.0", cb: "100000", ncb: "25000", tainted: true },
    { epoch: 11, schemaVersion: "op-ecosystem/11.0", cb: "100000", ncb: "25000", tainted: true },
    { epoch: 12, schemaVersion: "op-passport/12.0", cb: "100000", ncb: "25000", tainted: true },
    { epoch: 13, schemaVersion: "op-attest-v13/13.0", cb: "100000", ncb: "25000", tainted: true },
    { epoch: 15, schemaVersion: "op-stream-audit/15.0", cb: "100000", ncb: "25000", tainted: true },
    { epoch: 16, schemaVersion: "op-dtn-bundle/16.0", cb: "100000", ncb: "25000", tainted: true },
    { epoch: 17, schemaVersion: "op-cold-archive/17.0", cb: "100000", ncb: "25000", tainted: true },
  ];

  const entries: ColdArchiveEpochEntry[] = [];
  let prevDigest: string = ARCHIVE_GENESIS_PARENT;
  for (const spec of specs) {
    const entry = buildArchiveEntry({
      epoch: spec.epoch,
      schemaVersion: spec.schemaVersion,
      parentDigestSha256: prevDigest,
      cbVolumeMicroPi: spec.cb,
      ncbVolumeMicroPi: spec.ncb,
      taintedExchangeLatched: spec.tainted,
      aiDirectSigning: false,
    });
    entries.push(entry);
    prevDigest = entry.contentDigestSha256;
  }
  return entries;
}

export const DEFAULT_REQUIRED_ARCHIVE_SCHEMAS: ReadonlyArray<string> = [
  "op-envelope/1.0",
  "op-readiness/2.0",
  "op-proof-bundle/3.0",
  "op-conformance/4.0",
  "op-solvency/5.0",
  "op-audit-pack/6.0",
  "op-vectors/7.0",
  "op-release/8.0",
  "op-incident/9.0",
  "op-live-feed/10.0",
  "op-ecosystem/11.0",
  "op-passport/12.0",
  "op-attest-v13/13.0",
  "op-stream-audit/15.0",
  "op-dtn-bundle/16.0",
  "op-cold-archive/17.0",
];

export function scrubColdArchive(
  entries: ReadonlyArray<ColdArchiveEpochEntry>,
  options?: {
    readonly archiveId?: string;
    readonly requiredSchemas?: ReadonlyArray<string>;
  }
): ColdArchiveManifestV17 {
  const findings: ScrubFinding[] = [];
  const schemasSeen = new Set<string>();
  const requiredSchemas = options?.requiredSchemas ?? DEFAULT_REQUIRED_ARCHIVE_SCHEMAS;

  let expectedParent: string = ARCHIVE_GENESIS_PARENT;
  let totalCb = 0n;
  let totalNcb = 0n;
  let taintLatched = false;
  let finalHead = expectedParent;

  for (const entry of entries) {
    if (entry.aiDirectSigning === true) {
      findings.push({
        code: "ERR_ARCHIVE_AI_SIGNING_FORBIDDEN",
        epoch: entry.epoch,
        schemaVersion: entry.schemaVersion,
        detail: `Epoch ${String(entry.epoch)} violated AI_DIRECT_SIGNING = false.`,
      });
    }

    if (entry.schemaVersion.trim().length === 0) {
      findings.push({
        code: "ERR_ARCHIVE_MISSING_SCHEMA_VERSION",
        epoch: entry.epoch,
        schemaVersion: entry.schemaVersion,
        detail: `Epoch ${String(entry.epoch)} is missing its schemaVersion.`,
      });
    } else {
      schemasSeen.add(entry.schemaVersion);
    }

    if (entry.parentDigestSha256 !== expectedParent) {
      findings.push({
        code: "ERR_ARCHIVE_BROKEN_PARENT_LINK",
        epoch: entry.epoch,
        schemaVersion: entry.schemaVersion,
        detail: `Epoch ${String(entry.epoch)} parent mismatch: expected ${expectedParent}, got ${entry.parentDigestSha256}.`,
      });
    }

    const { contentDigestSha256, ...rest } = entry;
    const expectedDigest = digestEntry(rest);
    if (contentDigestSha256 !== expectedDigest) {
      findings.push({
        code: "ERR_ARCHIVE_BIT_ROT_DETECTED",
        epoch: entry.epoch,
        schemaVersion: entry.schemaVersion,
        detail: `Epoch ${String(entry.epoch)} digest mismatch: expected ${expectedDigest}, got ${contentDigestSha256}.`,
      });
    }

    let entryNcb = 0n;
    try {
      const cb = parseUnsignedBigInt(entry.cbVolumeMicroPi, "cbVolumeMicroPi");
      entryNcb = parseUnsignedBigInt(entry.ncbVolumeMicroPi, "ncbVolumeMicroPi");
      totalCb += cb;
      totalNcb += entryNcb;
    } catch {
      findings.push({
        code: "ERR_ARCHIVE_INVALID_MICRO_UNIT",
        epoch: entry.epoch,
        schemaVersion: entry.schemaVersion,
        detail: `Epoch ${String(entry.epoch)} contains a non-integer or malformed BigInt micro-unit string.`,
      });
    }

    if (taintLatched && !entry.taintedExchangeLatched) {
      findings.push({
        code: "ERR_ARCHIVE_TAINT_DROPPED",
        epoch: entry.epoch,
        schemaVersion: entry.schemaVersion,
        detail: `Epoch ${String(entry.epoch)} dropped TAINTED_EXCHANGE latch after prior taint.`,
      });
    }
    if (entry.taintedExchangeLatched || entryNcb >= 1n) {
      taintLatched = true;
    }

    expectedParent = contentDigestSha256;
    finalHead = contentDigestSha256;
  }

  const missingRequiredSchemas = requiredSchemas.filter((s) => !schemasSeen.has(s));
  for (const missing of missingRequiredSchemas) {
    findings.push({
      code: "ERR_ARCHIVE_MISSING_SCHEMA_VERSION",
      epoch: 0,
      schemaVersion: missing,
      detail: `Required schema version missing from archive: ${missing}.`,
    });
  }

  const base = {
    schema: "op-cold-archive/17.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    archiveId: options?.archiveId ?? "ORION-COLD-ARCHIVE-V17",
    entriesScrubbed: entries.length,
    schemasCovered: Array.from(schemasSeen).sort(),
    missingRequiredSchemas,
    totalCbMicroPi: totalCb.toString(10),
    totalNcbMicroPi: totalNcb.toString(10),
    taintLatched,
    intact: findings.length === 0,
    findings,
    domesticRailsDecoupled: ["BI-FAST", "QRIS"] as const,
    finalHeadDigestSha256: finalHead,
  };

  return {
    ...base,
    manifestDigestSha256: sha256Hex(canonicalJsonStringify(base)),
  };
}
