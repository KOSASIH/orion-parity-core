/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V10.0 Real Dataset Importer (CSV / JSON).
 * Validates user-supplied transaction logs using pure-string BigInt parsing,
 * rejects malformed decimals, negative amounts, and aiDirectSigning=true rows,
 * classifies every accepted row through parity-diode (irreversible CB -> NCB taint),
 * builds blinded ZK-MLN lineage Merkle proofs, posts isolated CB/NCB double-entry
 * journal records, and runs arbitrage-guard cycle detection.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  type DiodeState,
  EXECUTION_MODE,
  type HopType,
  OrionParityError,
  type ProvenanceClass,
  sha256Hex,
} from "../../shared/src/index.ts";
import {
  parseDecimalToMicroBigInt,
  PROVENANCE_USER_IMPORTED_FILE,
} from "../../live-feed-adapter/src/index.ts";
import {
  createDiodeToken,
  evaluateDiodeHop,
} from "../../parity-diode/src/index.ts";
import {
  createDualLedgerState,
  type DualLedgerState,
  postJournalEntry,
} from "../../dual-ledger/src/index.ts";
import { buildLineageMerkleTree } from "../../zk-lineage/src/index.ts";
import {
  type ArbitrageEvaluationReport,
  evaluateArbitragePolicy,
  type TransferGraphEdge,
} from "../../arbitrage-guard/src/index.ts";

export const IMPORTED_DATASET_SCHEMA = "op-dataset-import/10.0" as const;

export const ERR_IMPORT_AI_SIGNING_FORBIDDEN = "ERR_IMPORT_AI_SIGNING_FORBIDDEN" as const;
export const ERR_IMPORT_MALFORMED_ROW = "ERR_IMPORT_MALFORMED_ROW" as const;
export const ERR_IMPORT_NEGATIVE_OR_ZERO_AMOUNT = "ERR_IMPORT_NEGATIVE_OR_ZERO_AMOUNT" as const;
export const ERR_IMPORT_INVALID_FORMAT = "ERR_IMPORT_INVALID_FORMAT" as const;

const VALID_HOP_TYPES: ReadonlyArray<HopType> = [
  "INTERNAL_MERCHANT",
  "ECOSYSTEM_CLEARING",
  "EXTERNAL_EXCHANGE",
  "ATTEMPT_PROMOTION_CB",
];

export interface RowValidationError {
  readonly rowIndex: number;
  readonly code: string;
  readonly message: string;
  readonly rawSnippet: string;
}

export interface ImportedRowResult {
  readonly rowIndex: number;
  readonly txId: string;
  readonly fromParty: string;
  readonly toParty: string;
  readonly requestedClass: ProvenanceClass;
  readonly classifiedBook: ProvenanceClass;
  readonly diodeState: DiodeState;
  readonly hopType: HopType;
  readonly amountMicroPi: string;
  readonly channelTag: string;
  readonly timestampUnixSec: string;
  readonly diodeAllowed: boolean;
  readonly diodeNote: string;
  readonly taintedByDiode: boolean;
}

export interface ImportedDatasetReport {
  readonly schema: typeof IMPORTED_DATASET_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly provenanceLabel: typeof PROVENANCE_USER_IMPORTED_FILE;
  readonly sourceFileName: string;
  readonly format: "CSV" | "JSON";
  readonly importedAtIso: string;
  readonly rawInputSha256: string;
  readonly totalRows: number;
  readonly acceptedCount: number;
  readonly rejectedCount: number;
  readonly cbCount: number;
  readonly ncbCount: number;
  readonly taintedDowngradeCount: number;
  readonly acceptedRows: ReadonlyArray<ImportedRowResult>;
  readonly errors: ReadonlyArray<RowValidationError>;
  readonly cbTotalMicroPi: string;
  readonly ncbTotalMicroPi: string;
  readonly zkLineageRootSha256: string;
  readonly ledger: DualLedgerState;
  readonly arbitrageReport: ArbitrageEvaluationReport;
  readonly reportDigestSha256: string;
}

function splitCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === "," && !inQuotes) {
      fields.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  fields.push(current.trim());
  return fields;
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function pickField(
  record: Readonly<Record<string, unknown>>,
  aliases: ReadonlyArray<string>
): unknown {
  for (const [k, v] of Object.entries(record)) {
    const norm = normalizeHeader(k);
    if (aliases.includes(norm)) return v;
  }
  return undefined;
}

function parseHopType(raw: unknown): HopType {
  const text = String(raw ?? "").trim().toUpperCase();
  if ((VALID_HOP_TYPES as readonly string[]).includes(text)) {
    return text as HopType;
  }
  if (text === "" || text === "INTERNAL" || text === "MERCHANT") {
    return "INTERNAL_MERCHANT";
  }
  if (text === "CLEARING" || text === "ECOSYSTEM") {
    return "ECOSYSTEM_CLEARING";
  }
  if (text === "EXCHANGE" || text === "EXTERNAL" || text === "CEX") {
    return "EXTERNAL_EXCHANGE";
  }
  if (text === "PROMOTE" || text === "PROMOTION") {
    return "ATTEMPT_PROMOTION_CB";
  }
  throw new OrionParityError(
    ERR_IMPORT_MALFORMED_ROW,
    `Unknown hopType "${text}". Expected one of ${VALID_HOP_TYPES.join(", ")}.`
  );
}

function parseTimestampSec(raw: unknown, fallbackSec: bigint): bigint {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return fallbackSec;
  }
  const s = String(raw).trim();
  if (!/^[0-9]+$/.test(s)) {
    throw new OrionParityError(
      ERR_IMPORT_MALFORMED_ROW,
      `timestampUnixSec must be an unsigned integer string (got "${s}").`
    );
  }
  return BigInt(s);
}

function parseRawRows(
  rawInput: string,
  format: "CSV" | "JSON" | "AUTO"
): {
  readonly detectedFormat: "CSV" | "JSON";
  readonly rows: ReadonlyArray<Record<string, unknown>>;
} {
  const trimmed = rawInput.trim();
  if (trimmed.length === 0) {
    throw new OrionParityError(
      ERR_IMPORT_INVALID_FORMAT,
      "Imported dataset content is empty."
    );
  }

  const detectedFormat: "CSV" | "JSON" =
    format === "AUTO"
      ? trimmed.startsWith("[") || trimmed.startsWith("{")
        ? "JSON"
        : "CSV"
      : format;

  if (detectedFormat === "JSON") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      throw new OrionParityError(
        ERR_IMPORT_INVALID_FORMAT,
        `Invalid JSON payload: ${err instanceof Error ? err.message : "parse error"}`
      );
    }

    if (Array.isArray(parsed)) {
      return {
        detectedFormat: "JSON",
        rows: parsed.map((item) =>
          item !== null && typeof item === "object"
            ? (item as Record<string, unknown>)
            : { _invalid: item }
        ),
      };
    }

    if (parsed !== null && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.rows)) {
        return {
          detectedFormat: "JSON",
          rows: obj.rows.map((item) =>
            item !== null && typeof item === "object"
              ? (item as Record<string, unknown>)
              : { _invalid: item }
          ),
        };
      }
      if (Array.isArray(obj.entries)) {
        return {
          detectedFormat: "JSON",
          rows: obj.entries.map((item) =>
            item !== null && typeof item === "object"
              ? (item as Record<string, unknown>)
              : { _invalid: item }
          ),
        };
      }
      // Single ORION bundle / envelope record fallback
      return {
        detectedFormat: "JSON",
        rows: [obj],
      };
    }

    throw new OrionParityError(
      ERR_IMPORT_INVALID_FORMAT,
      "JSON dataset must be an array of transaction objects or an object containing a rows/entries array."
    );
  }

  // CSV mode
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));
  if (lines.length < 2) {
    throw new OrionParityError(
      ERR_IMPORT_INVALID_FORMAT,
      "CSV dataset must include a header row and at least one data row."
    );
  }
  const headers = splitCsvLine(lines[0] ?? "");
  const rows: Record<string, unknown>[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const vals = splitCsvLine(lines[i] ?? "");
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? "";
    });
    rows.push(obj);
  }
  return { detectedFormat: "CSV", rows };
}

/**
 * Parses, validates, classifies, and commits user-supplied CSV/JSON rows into
 * isolated CB and NCB double-entry ledgers, blinded ZK-MLN proofs, and arbitrage checks.
 */
export function parseAndValidateDataset(
  rawInput: string,
  format: "CSV" | "JSON" | "AUTO" = "AUTO",
  options?: {
    readonly epoch?: number;
    readonly fileName?: string;
    readonly timestampIso?: string;
  }
): ImportedDatasetReport {
  const epoch = options?.epoch ?? 10;
  const sourceFileName = options?.fileName ?? "user-import";
  const importedAtIso = options?.timestampIso ?? "2026-12-31T04:10:00.000Z";
  const rawInputSha256 = sha256Hex(rawInput);

  const { detectedFormat, rows } = parseRawRows(rawInput, format);
  const acceptedRows: ImportedRowResult[] = [];
  const errors: RowValidationError[] = [];
  const edges: TransferGraphEdge[] = [];

  let ledger = createDualLedgerState();
  let cbTotal = 0n;
  let ncbTotal = 0n;
  let taintedDowngradeCount = 0;

  rows.forEach((row, idx) => {
    const rowIndex = idx + 1;
    const rawSnippet = canonicalJsonStringify(row).slice(0, 140);

    try {
      // Guard: reject any row attempting AI direct signing
      const aiFlagRaw = pickField(row, ["aidirectsigning", "aisigning", "autosign"]);
      if (
        aiFlagRaw === true ||
        String(aiFlagRaw ?? "").trim().toLowerCase() === "true"
      ) {
        errors.push({
          rowIndex,
          code: ERR_IMPORT_AI_SIGNING_FORBIDDEN,
          message: "Row rejected: aiDirectSigning=true violates non-negotiable guardrail.",
          rawSnippet,
        });
        return;
      }

      // Guard: check nested quorum.aiDirectSigning for op-envelope imports
      const quorumObj = row.quorum;
      if (
        quorumObj !== null &&
        typeof quorumObj === "object" &&
        (quorumObj as Record<string, unknown>).aiDirectSigning === true
      ) {
        errors.push({
          rowIndex,
          code: ERR_IMPORT_AI_SIGNING_FORBIDDEN,
          message: "Row rejected: nested quorum.aiDirectSigning=true is forbidden.",
          rawSnippet,
        });
        return;
      }

      const txIdRaw = pickField(row, ["txid", "id", "eventid", "entryid", "messageid"]);
      const txId = String(txIdRaw ?? `IMP-${String(rowIndex).padStart(4, "0")}`).trim();
      if (!txId) {
        errors.push({
          rowIndex,
          code: ERR_IMPORT_MALFORMED_ROW,
          message: "Missing transaction identifier.",
          rawSnippet,
        });
        return;
      }

      const fromParty = String(
        pickField(row, ["fromparty", "from", "sender", "rawsubjectid", "subject", "debtor"]) ??
          `SRC-${rowIndex}`
      ).trim();
      const toParty = String(
        pickField(row, ["toparty", "to", "recipient", "counterparty", "creditor"]) ??
          `DST-${rowIndex}`
      ).trim();

      const amountRaw = pickField(row, ["amountpi", "amount", "valuepi", "pi"]);
      const amountMicroRaw = pickField(row, ["amountmicropi", "micropi"]);

      let amountMicroPi: bigint;
      if (amountRaw !== undefined && String(amountRaw).trim() !== "") {
        const asStr = String(amountRaw).trim();
        if (asStr.startsWith("-")) {
          errors.push({
            rowIndex,
            code: ERR_IMPORT_NEGATIVE_OR_ZERO_AMOUNT,
            message: `Negative amount "${asStr}" is prohibited.`,
            rawSnippet,
          });
          return;
        }
        amountMicroPi = parseDecimalToMicroBigInt(asStr, "amountPi");
      } else if (amountMicroRaw !== undefined && String(amountMicroRaw).trim() !== "") {
        const asStr = String(amountMicroRaw).trim();
        if (!/^(0|[1-9][0-9]*)$/.test(asStr)) {
          errors.push({
            rowIndex,
            code: ERR_IMPORT_MALFORMED_ROW,
            message: `amountMicroPi must be an unsigned integer string (got "${asStr}").`,
            rawSnippet,
          });
          return;
        }
        amountMicroPi = BigInt(asStr);
      } else {
        errors.push({
          rowIndex,
          code: ERR_IMPORT_MALFORMED_ROW,
          message: "Missing amountPi or amountMicroPi decimal field.",
          rawSnippet,
        });
        return;
      }

      if (amountMicroPi <= 0n) {
        errors.push({
          rowIndex,
          code: ERR_IMPORT_NEGATIVE_OR_ZERO_AMOUNT,
          message: "Amount must be strictly greater than 0 μPI.",
          rawSnippet,
        });
        return;
      }

      const classRaw = String(
        pickField(row, ["originclass", "provenanceclass", "class", "book"]) ?? ""
      )
        .trim()
        .toUpperCase();
      if (classRaw !== "CB" && classRaw !== "NCB") {
        errors.push({
          rowIndex,
          code: ERR_IMPORT_MALFORMED_ROW,
          message: `originClass must be strictly "CB" or "NCB" (got "${classRaw}").`,
          rawSnippet,
        });
        return;
      }
      const requestedClass: ProvenanceClass = classRaw;
      const hopType = parseHopType(pickField(row, ["hoptype", "hop", "channel"]));
      const channelTag = String(
        pickField(row, ["channeltag", "channel", "hoptype"]) ?? hopType
      ).trim();
      const timestampUnixSec = parseTimestampSec(
        pickField(row, ["timestampunixsec", "timestamp", "ts"]),
        BigInt(1_700_000_000 + rowIndex * 10)
      );

      // Run parity-diode classification on every single imported row
      const token = createDiodeToken(txId, requestedClass, amountMicroPi);
      const requestedTarget: ProvenanceClass | undefined =
        hopType === "ATTEMPT_PROMOTION_CB" ? "CB" : undefined;
      const diodeOutcome = evaluateDiodeHop(token, hopType, requestedTarget);
      const classifiedBook: ProvenanceClass = diodeOutcome.token.provenanceClass;
      const taintedByDiode =
        requestedClass === "CB" && classifiedBook === "NCB";
      if (taintedByDiode) {
        taintedDowngradeCount += 1;
      }

      // Post balanced double-entry strictly into isolated CB or NCB book
      const debitAccount = `${classifiedBook}:IMPORT_${fromParty.replace(/[^a-zA-Z0-9_-]/g, "_").toUpperCase()}`;
      const creditAccount = `${classifiedBook}:IMPORT_${toParty.replace(/[^a-zA-Z0-9_-]/g, "_").toUpperCase()}`;

      ledger = postJournalEntry(ledger, {
        book: classifiedBook,
        epoch,
        memo: `${txId} [${hopType}] ${fromParty} -> ${toParty}`,
        timestampIso: importedAtIso,
        lines: [
          {
            accountCode: debitAccount,
            book: classifiedBook,
            side: "DEBIT",
            amountMicroPi,
          },
          {
            accountCode: creditAccount,
            book: classifiedBook,
            side: "CREDIT",
            amountMicroPi,
          },
        ],
      });

      if (classifiedBook === "CB") cbTotal += amountMicroPi;
      else ncbTotal += amountMicroPi;

      acceptedRows.push({
        rowIndex,
        txId,
        fromParty,
        toParty,
        requestedClass,
        classifiedBook,
        diodeState: diodeOutcome.token.diodeState,
        hopType,
        amountMicroPi: amountMicroPi.toString(10),
        channelTag,
        timestampUnixSec: timestampUnixSec.toString(10),
        diodeAllowed: diodeOutcome.allowed,
        diodeNote: diodeOutcome.record.reason,
        taintedByDiode,
      });

      edges.push({
        edgeId: txId,
        fromNode: fromParty,
        toNode: toParty,
        provenanceClass: classifiedBook,
        amountMicroPi,
        isExternalExchange: hopType === "EXTERNAL_EXCHANGE",
        timestampUnixSec,
      });
    } catch (err) {
      errors.push({
        rowIndex,
        code: err instanceof OrionParityError ? err.code : ERR_IMPORT_MALFORMED_ROW,
        message: err instanceof Error ? err.message : "Malformed dataset row.",
        rawSnippet,
      });
    }
  });

  const lineageTree = buildLineageMerkleTree(
    acceptedRows.length > 0
      ? acceptedRows.map((r) => ({
          eventId: r.txId,
          rawSubjectId: r.fromParty,
          originClass: r.classifiedBook,
          amountMicroPi: BigInt(r.amountMicroPi),
          epoch,
          channelTag: r.channelTag,
        }))
      : [
          {
            eventId: "EMPTY-IMPORT-SENTINEL",
            rawSubjectId: "no-valid-rows",
            originClass: "NCB",
            amountMicroPi: 0n,
            epoch,
            channelTag: "NONE",
          },
        ]
  );

  const arbitrageReport = evaluateArbitragePolicy({ edges });

  const body = {
    schema: IMPORTED_DATASET_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    provenanceLabel: PROVENANCE_USER_IMPORTED_FILE,
    sourceFileName,
    format: detectedFormat,
    importedAtIso,
    rawInputSha256,
    totalRows: rows.length,
    acceptedCount: acceptedRows.length,
    rejectedCount: errors.length,
    cbCount: acceptedRows.filter((r) => r.classifiedBook === "CB").length,
    ncbCount: acceptedRows.filter((r) => r.classifiedBook === "NCB").length,
    taintedDowngradeCount,
    acceptedRows,
    errors,
    cbTotalMicroPi: cbTotal.toString(10),
    ncbTotalMicroPi: ncbTotal.toString(10),
    zkLineageRootSha256: lineageTree.root,
    ledger,
    arbitrageReport,
  };

  return {
    ...body,
    reportDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}

export function createSampleDatasetCsv(): string {
  return [
    "txId,fromParty,toParty,amountPi,originClass,hopType,timestampUnixSec,aiDirectSigning",
    "TX-001,BUYER-KNG-01,MERCHANT-KNG-01,1.250000,CB,INTERNAL_MERCHANT,1700000100,false",
    "TX-002,MERCHANT-KNG-01,COOP-JKT-02,0.750000,CB,ECOSYSTEM_CLEARING,1700000120,false",
    "TX-003,COOP-JKT-02,CEX-FLOAT-A,0.500000,CB,EXTERNAL_EXCHANGE,1700000140,false",
    "TX-004,CEX-FLOAT-A,BUYER-EXT-09,2.000000,NCB,ATTEMPT_PROMOTION_CB,1700000160,false",
  ].join("\n");
}

export function createSampleDatasetJson(): string {
  return JSON.stringify(
    [
      {
        txId: "JSON-TX-01",
        fromParty: "BUYER-BDG-01",
        toParty: "MERCHANT-BDG-01",
        amountPi: "2.500000",
        originClass: "CB",
        hopType: "INTERNAL_MERCHANT",
        timestampUnixSec: "1700001000",
        aiDirectSigning: false,
      },
      {
        txId: "JSON-TX-02",
        fromParty: "MERCHANT-BDG-01",
        toParty: "CEX-GATEWAY-01",
        amountPi: "1.000000",
        originClass: "CB",
        hopType: "EXTERNAL_EXCHANGE",
        timestampUnixSec: "1700001030",
        aiDirectSigning: false,
      },
    ],
    null,
    2
  );
}
