/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V10.0 Unified App Runtime Controller.
 * Bridges browser & Node runtimes with canonical schema constants, safe CSV export
 * (neutralizing spreadsheet formula prefixes), unified search indexing, and
 * digest-verified V10.0 bundle export with AI_DIRECT_SIGNING locked to false.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  sha256Hex,
} from "../../shared/src/index.ts";
import {
  type LiveFeedSnapshotV10,
} from "../../live-feed-adapter/src/index.ts";
import {
  type ImportedDatasetReport,
} from "../../dataset-importer/src/index.ts";

export const RUNTIME_VERSION = "10.0.0" as const;
export const STORAGE_KEY_V10 = "orion-parity-state-v10" as const;

export interface ExplorerEntry {
  readonly id: string;
  readonly category: "IMPORTED_TX" | "LIVE_FEED" | "QUARANTINE" | "ARTIFACT";
  readonly provenanceLabel:
    | "LIVE_PUBLIC_API"
    | "USER_IMPORTED_FILE"
    | "SANDBOX_DETERMINISTIC";
  readonly title: string;
  readonly detail: string;
  readonly digestSha256: string;
  readonly tabIndex: number;
}

export interface UnifiedExportBundleV10 {
  readonly schema: "orion-unified-export/10.0";
  readonly runtimeVersion: typeof RUNTIME_VERSION;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly exportedAtIso: string;
  readonly epoch: number;
  readonly entryCount: number;
  readonly liveFeedSnapshot: LiveFeedSnapshotV10 | null;
  readonly importedDatasets: ReadonlyArray<ImportedDatasetReport>;
  readonly explorerEntries: ReadonlyArray<ExplorerEntry>;
  readonly contentDigestSha256: string;
}

/**
 * Escapes a single CSV cell value and neutralizes leading formula-injection
 * triggers (=, +, -, @, tab, CR) so exported spreadsheets are safe to open.
 */
export function escapeSafeCsvCell(value: string | number | boolean): string {
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportRecordsToCsv(
  headers: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<string | number | boolean>>
): string {
  const lines = [headers.map((h) => escapeSafeCsvCell(h)).join(",")];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeSafeCsvCell(cell)).join(","));
  }
  return lines.join("\n");
}

export function buildUnifiedExportBundleV10(input: {
  readonly epoch: number;
  readonly exportedAtIso?: string;
  readonly liveFeedSnapshot: LiveFeedSnapshotV10 | null;
  readonly importedDatasets: ReadonlyArray<ImportedDatasetReport>;
  readonly explorerEntries: ReadonlyArray<ExplorerEntry>;
}): UnifiedExportBundleV10 {
  const body = {
    schema: "orion-unified-export/10.0" as const,
    runtimeVersion: RUNTIME_VERSION,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    exportedAtIso: input.exportedAtIso ?? new Date().toISOString(),
    epoch: input.epoch,
    entryCount: input.explorerEntries.length,
    liveFeedSnapshot: input.liveFeedSnapshot,
    importedDatasets: input.importedDatasets,
    explorerEntries: input.explorerEntries,
  };
  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}
