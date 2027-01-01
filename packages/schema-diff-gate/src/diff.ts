/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V19.0 Backward-Compatibility JSON Schema Diff Gate.
 * Compares baseline Draft 2020-12 schemas against candidate revisions, blocking
 * removed fields, incompatible type/const/enum changes, new required fields, and
 * loosened AI_DIRECT_SIGNING / EXECUTION_MODE / MIN_RESERVE_BPS guards while
 * permitting additive optional properties.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  MIN_RESERVE_BPS,
  sha256Hex,
} from "../../shared/src/index.ts";

export const ERR_SCHEMA_BREAKING_REMOVED_FIELD = "ERR_SCHEMA_BREAKING_REMOVED_FIELD" as const;
export const ERR_SCHEMA_BREAKING_TYPE_CHANGE = "ERR_SCHEMA_BREAKING_TYPE_CHANGE" as const;
export const ERR_SCHEMA_BREAKING_NEW_REQUIRED = "ERR_SCHEMA_BREAKING_NEW_REQUIRED" as const;
export const ERR_SCHEMA_GUARD_LOOSENED = "ERR_SCHEMA_GUARD_LOOSENED" as const;
export const INFO_SCHEMA_ADDITIVE_OPTIONAL = "INFO_SCHEMA_ADDITIVE_OPTIONAL" as const;

export type SchemaDiffCode =
  | typeof ERR_SCHEMA_BREAKING_REMOVED_FIELD
  | typeof ERR_SCHEMA_BREAKING_TYPE_CHANGE
  | typeof ERR_SCHEMA_BREAKING_NEW_REQUIRED
  | typeof ERR_SCHEMA_GUARD_LOOSENED
  | typeof INFO_SCHEMA_ADDITIVE_OPTIONAL;

export interface SchemaDiffFinding {
  readonly code: SchemaDiffCode;
  readonly schemaName: string;
  readonly jsonPointer: string;
  readonly severity: "BREAKING" | "ADDITIVE";
  readonly message: string;
}

export interface SchemaSnapshotInput {
  readonly name: string;
  readonly content: string;
}

export interface SchemaDiffSummary {
  readonly schemasChecked: number;
  readonly breakingCount: number;
  readonly additiveCount: number;
  readonly passed: boolean;
  readonly findings: ReadonlyArray<SchemaDiffFinding>;
}

export interface SchemaDiffReportV19 {
  readonly schema: "op-schema-diff/19.0";
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly summary: SchemaDiffSummary;
  readonly contentDigestSha256: string;
}

const DRAFT_2020_12 = "https://json-schema.org/draft/2020-12/schema";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function escapePointer(segment: string): string {
  return segment.replace(/~/g, "~0").replace(/\//g, "~1");
}

function compareNode(
  schemaName: string,
  base: Record<string, unknown>,
  cand: Record<string, unknown>,
  pointer: string,
  findings: SchemaDiffFinding[]
): void {
  // Root-level Draft 2020-12 check
  if (pointer === "") {
    if (cand.$schema !== DRAFT_2020_12) {
      findings.push({
        code: ERR_SCHEMA_GUARD_LOOSENED,
        schemaName,
        jsonPointer: "/$schema",
        severity: "BREAKING",
        message: `Candidate schema must preserve Draft 2020-12 ($schema=${DRAFT_2020_12}).`,
      });
    }
  }

  // Type comparison
  if (base.type !== undefined) {
    const baseType = JSON.stringify(base.type);
    const candType = JSON.stringify(cand.type);
    if (cand.type === undefined || baseType !== candType) {
      findings.push({
        code: ERR_SCHEMA_BREAKING_TYPE_CHANGE,
        schemaName,
        jsonPointer: `${pointer}/type`,
        severity: "BREAKING",
        message: `Field type changed from ${baseType} to ${cand.type === undefined ? "undefined" : candType}.`,
      });
    }
  } else if ("const" in base && cand.type !== undefined) {
    const expectedType =
      base.const === null
        ? "null"
        : Array.isArray(base.const)
          ? "array"
          : typeof base.const === "number"
            ? Number.isInteger(base.const)
              ? "integer"
              : "number"
            : typeof base.const;
    const candTypes = Array.isArray(cand.type) ? cand.type : [cand.type];
    if (!candTypes.includes(expectedType) && !(expectedType === "integer" && candTypes.includes("number"))) {
      findings.push({
        code: ERR_SCHEMA_BREAKING_TYPE_CHANGE,
        schemaName,
        jsonPointer: `${pointer}/type`,
        severity: "BREAKING",
        message: `Added type ${JSON.stringify(cand.type)} conflicts with baseline const value type "${expectedType}".`,
      });
    }
  }

  // Const comparison (with explicit guard checks for aiDirectSigning / mode)
  if ("const" in base) {
    if (!("const" in cand) || JSON.stringify(cand.const) !== JSON.stringify(base.const)) {
      const isSigningGuard = pointer.endsWith("/properties/aiDirectSigning");
      const isModeGuard = pointer.endsWith("/properties/mode");
      findings.push({
        code: isSigningGuard || isModeGuard ? ERR_SCHEMA_GUARD_LOOSENED : ERR_SCHEMA_BREAKING_TYPE_CHANGE,
        schemaName,
        jsonPointer: `${pointer}/const`,
        severity: "BREAKING",
        message: isSigningGuard
          ? "Security guard aiDirectSigning.const must remain strictly false."
          : isModeGuard
            ? `Security guard mode.const must remain strictly "${EXECUTION_MODE}".`
            : `const changed from ${JSON.stringify(base.const)} to ${"const" in cand ? JSON.stringify(cand.const) : "undefined"}.`,
      });
    }
  }

  // Special guard for minReserveBps minimum / const floor
  if (pointer.endsWith("/properties/minReserveBps")) {
    if (typeof cand.minimum === "number" && BigInt(Math.trunc(cand.minimum)) < MIN_RESERVE_BPS) {
      findings.push({
        code: ERR_SCHEMA_GUARD_LOOSENED,
        schemaName,
        jsonPointer: `${pointer}/minimum`,
        severity: "BREAKING",
        message: `minReserveBps minimum (${String(cand.minimum)}) cannot drop below ${MIN_RESERVE_BPS.toString(10)}.`,
      });
    }
    if (typeof cand.const === "string" && /^(0|[1-9][0-9]*)$/.test(cand.const) && BigInt(cand.const) < MIN_RESERVE_BPS) {
      findings.push({
        code: ERR_SCHEMA_GUARD_LOOSENED,
        schemaName,
        jsonPointer: `${pointer}/const`,
        severity: "BREAKING",
        message: `minReserveBps const (${cand.const}) cannot drop below ${MIN_RESERVE_BPS.toString(10)}.`,
      });
    }
  }

  // Enum narrowing check
  if (Array.isArray(base.enum)) {
    if (!Array.isArray(cand.enum)) {
      findings.push({
        code: ERR_SCHEMA_BREAKING_TYPE_CHANGE,
        schemaName,
        jsonPointer: `${pointer}/enum`,
        severity: "BREAKING",
        message: "Enum constraint was removed or replaced with a non-array.",
      });
    } else {
      const candSet = new Set(cand.enum.map((v) => JSON.stringify(v)));
      for (const item of base.enum) {
        if (!candSet.has(JSON.stringify(item))) {
          findings.push({
            code: ERR_SCHEMA_BREAKING_TYPE_CHANGE,
            schemaName,
            jsonPointer: `${pointer}/enum`,
            severity: "BREAKING",
            message: `Enum member ${JSON.stringify(item)} was removed.`,
          });
        }
      }
    }
  }

  // Required list comparison
  const baseRequired = Array.isArray(base.required)
    ? base.required.filter((x): x is string => typeof x === "string")
    : [];
  const candRequired = Array.isArray(cand.required)
    ? cand.required.filter((x): x is string => typeof x === "string")
    : [];
  const baseReqSet = new Set(baseRequired);
  const candReqSet = new Set(candRequired);

  for (const key of baseRequired) {
    if (!candReqSet.has(key)) {
      findings.push({
        code: ERR_SCHEMA_BREAKING_REMOVED_FIELD,
        schemaName,
        jsonPointer: `${pointer}/required/${escapePointer(key)}`,
        severity: "BREAKING",
        message: `Required field "${key}" was removed from required[].`,
      });
    }
  }
  for (const key of candRequired) {
    if (!baseReqSet.has(key)) {
      findings.push({
        code: ERR_SCHEMA_BREAKING_NEW_REQUIRED,
        schemaName,
        jsonPointer: `${pointer}/required/${escapePointer(key)}`,
        severity: "BREAKING",
        message: `New required field "${key}" breaks backward compatibility with existing payloads.`,
      });
    }
  }

  // Properties comparison
  const baseProps = isPlainObject(base.properties) ? base.properties : {};
  const candProps = isPlainObject(cand.properties) ? cand.properties : {};

  for (const [key, baseProp] of Object.entries(baseProps)) {
    if (!(key in candProps)) {
      findings.push({
        code: ERR_SCHEMA_BREAKING_REMOVED_FIELD,
        schemaName,
        jsonPointer: `${pointer}/properties/${escapePointer(key)}`,
        severity: "BREAKING",
        message: `Property "${key}" was removed from schema.`,
      });
      continue;
    }
    const candProp = candProps[key];
    if (isPlainObject(baseProp) && isPlainObject(candProp)) {
      compareNode(
        schemaName,
        baseProp,
        candProp,
        `${pointer}/properties/${escapePointer(key)}`,
        findings
      );
    }
  }

  // Additive optional properties allowed (reported as ADDITIVE)
  for (const key of Object.keys(candProps)) {
    if (!(key in baseProps) && !candReqSet.has(key)) {
      findings.push({
        code: INFO_SCHEMA_ADDITIVE_OPTIONAL,
        schemaName,
        jsonPointer: `${pointer}/properties/${escapePointer(key)}`,
        severity: "ADDITIVE",
        message: `Optional property "${key}" added cleanly (backward compatible).`,
      });
    }
  }

  // Recurse into array item schemas
  if (isPlainObject(base.items) && isPlainObject(cand.items)) {
    compareNode(schemaName, base.items, cand.items, `${pointer}/items`, findings);
  }
}

export function diffSchemaPair(
  schemaName: string,
  baselineContent: string,
  candidateContent: string
): SchemaDiffFinding[] {
  const findings: SchemaDiffFinding[] = [];
  let baseObj: unknown;
  let candObj: unknown;
  try {
    baseObj = JSON.parse(baselineContent);
  } catch {
    return [
      {
        code: ERR_SCHEMA_BREAKING_TYPE_CHANGE,
        schemaName,
        jsonPointer: "/",
        severity: "BREAKING",
        message: "Baseline schema is not valid JSON.",
      },
    ];
  }
  try {
    candObj = JSON.parse(candidateContent);
  } catch {
    return [
      {
        code: ERR_SCHEMA_BREAKING_TYPE_CHANGE,
        schemaName,
        jsonPointer: "/",
        severity: "BREAKING",
        message: "Candidate schema is not valid JSON.",
      },
    ];
  }
  if (!isPlainObject(baseObj) || !isPlainObject(candObj)) {
    return [
      {
        code: ERR_SCHEMA_BREAKING_TYPE_CHANGE,
        schemaName,
        jsonPointer: "/",
        severity: "BREAKING",
        message: "Both baseline and candidate schemas must be JSON objects.",
      },
    ];
  }
  compareNode(schemaName, baseObj, candObj, "", findings);

  // Additional direct guard check even if baseline didn't declare aiDirectSigning
  const candProps = isPlainObject(candObj.properties) ? candObj.properties : {};
  if (isPlainObject(candProps.aiDirectSigning) && candProps.aiDirectSigning.const !== false) {
    const alreadyReported = findings.some(
      (f) => f.code === ERR_SCHEMA_GUARD_LOOSENED && f.jsonPointer.startsWith("/properties/aiDirectSigning")
    );
    if (!alreadyReported) {
      findings.push({
        code: ERR_SCHEMA_GUARD_LOOSENED,
        schemaName,
        jsonPointer: "/properties/aiDirectSigning/const",
        severity: "BREAKING",
        message: "Candidate schema property aiDirectSigning must lock { const: false }.",
      });
    }
  }

  return findings;
}

export function runSchemaDiffGate(
  baselines: ReadonlyArray<SchemaSnapshotInput>,
  candidates: ReadonlyArray<SchemaSnapshotInput>
): SchemaDiffReportV19 {
  const candMap = new Map(candidates.map((c) => [c.name, c.content]));
  const findings: SchemaDiffFinding[] = [];
  const sortedBaselines = [...baselines].sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0
  );

  for (const base of sortedBaselines) {
    const candContent = candMap.get(base.name);
    if (candContent === undefined) {
      findings.push({
        code: ERR_SCHEMA_BREAKING_REMOVED_FIELD,
        schemaName: base.name,
        jsonPointer: "/",
        severity: "BREAKING",
        message: `Baseline schema "${base.name}" is missing in candidate snapshot.`,
      });
      continue;
    }
    findings.push(...diffSchemaPair(base.name, base.content, candContent));
  }

  const breakingCount = findings.filter((f) => f.severity === "BREAKING").length;
  const additiveCount = findings.filter((f) => f.severity === "ADDITIVE").length;

  const summary: SchemaDiffSummary = {
    schemasChecked: sortedBaselines.length,
    breakingCount,
    additiveCount,
    passed: breakingCount === 0,
    findings,
  };

  const body = {
    schema: "op-schema-diff/19.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    summary,
  };

  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}
