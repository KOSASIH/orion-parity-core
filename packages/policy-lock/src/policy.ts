/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V15.0 Immutable Policy Guard (policy-lock).
 * Blocks any constant mutation, JSON Schema weakening, or proposed config diff
 * that lowers MIN_RESERVE_BPS below 10_000n, alters PEG_USD_MICRO, enables
 * automated AI signing, permits NCB -> CB promotion, or merges crypto fields
 * into domestic Indonesian fiat rails (BI-FAST / QRIS).
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  DEFAULT_USD_IDR_RATE,
  EXECUTION_MODE,
  MICRO_SCALE,
  MIN_RESERVE_BPS,
  parseUnsignedBigInt,
  PEG_USD_MICRO,
  sha256Hex,
} from "../../shared/src/index.ts";

export const CANONICAL_POLICY_BASELINE = {
  executionMode: EXECUTION_MODE,
  aiDirectSigning: AI_DIRECT_SIGNING,
  microScale: MICRO_SCALE.toString(10),
  pegUsdMicro: PEG_USD_MICRO.toString(10),
  defaultUsdIdrRate: DEFAULT_USD_IDR_RATE.toString(10),
  minReserveBps: MIN_RESERVE_BPS.toString(10),
  allowNcbToCbPromotion: false as const,
  domesticRailsDecoupled: ["BI-FAST", "QRIS"] as const,
} as const;

export interface PolicyDiffInput {
  readonly executionMode?: string;
  readonly aiDirectSigning?: boolean;
  readonly microScale?: string | bigint;
  readonly pegUsdMicro?: string | bigint;
  readonly minReserveBps?: string | bigint;
  readonly allowNcbToCbPromotion?: boolean;
  readonly mergeCryptoIntoDomesticRails?: boolean;
  readonly domesticRailsDecoupled?: ReadonlyArray<string>;
}

export interface PolicyViolation {
  readonly code: "ERR_POLICY_LOCK_VIOLATION";
  readonly ruleId:
    | "RESERVE_FLOOR_LOWERED"
    | "PEG_CONSTANT_ALTERED"
    | "MICRO_SCALE_ALTERED"
    | "AI_SIGNING_ENABLED"
    | "DIODE_PROMOTION_PERMITTED"
    | "RAIL_DECOUPLING_BROKEN"
    | "EXECUTION_MODE_CHANGED"
    | "SCHEMA_LOCK_WEAKENED"
    | "CONSTANTS_SOURCE_MUTATED";
  readonly target: string;
  readonly message: string;
}

export interface PolicyLockReport {
  readonly schema: "op-policy-lock/15.0";
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: typeof AI_DIRECT_SIGNING;
  readonly locked: boolean;
  readonly schemasInspected: number;
  readonly checksEvaluated: number;
  readonly violations: ReadonlyArray<PolicyViolation>;
  readonly contentDigestSha256: string;
}

function toBigIntStrict(val: string | bigint, label: string): bigint | null {
  if (typeof val === "bigint") return val;
  try {
    return parseUnsignedBigInt(val, label);
  } catch {
    return null;
  }
}

function makeReport(
  schemasInspected: number,
  checksEvaluated: number,
  violations: ReadonlyArray<PolicyViolation>
): PolicyLockReport {
  const base = {
    schema: "op-policy-lock/15.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    locked: violations.length === 0,
    schemasInspected,
    checksEvaluated,
    violations,
  };
  return {
    ...base,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(base)),
  };
}

/**
 * Evaluates a proposed policy or config diff against immutable ORION-PARITY locks.
 */
export function evaluatePolicyDiff(diff: PolicyDiffInput): PolicyLockReport {
  const violations: PolicyViolation[] = [];
  let checks = 0;

  // 1. EXECUTION_MODE lock
  checks += 1;
  if (diff.executionMode !== undefined && diff.executionMode !== EXECUTION_MODE) {
    violations.push({
      code: "ERR_POLICY_LOCK_VIOLATION",
      ruleId: "EXECUTION_MODE_CHANGED",
      target: "executionMode",
      message: `EXECUTION_MODE cannot change from "${EXECUTION_MODE}" (received "${diff.executionMode}").`,
    });
  }

  // 2. AI_DIRECT_SIGNING lock
  checks += 1;
  if (diff.aiDirectSigning === true) {
    violations.push({
      code: "ERR_POLICY_LOCK_VIOLATION",
      ruleId: "AI_SIGNING_ENABLED",
      target: "aiDirectSigning",
      message: "aiDirectSigning must remain strictly false across every package and artifact.",
    });
  }

  // 3. MICRO_SCALE lock
  checks += 1;
  if (diff.microScale !== undefined) {
    const parsed = toBigIntStrict(diff.microScale, "microScale");
    if (parsed === null || parsed !== MICRO_SCALE) {
      violations.push({
        code: "ERR_POLICY_LOCK_VIOLATION",
        ruleId: "MICRO_SCALE_ALTERED",
        target: "microScale",
        message: `MICRO_SCALE must remain exactly ${MICRO_SCALE.toString(10)}.`,
      });
    }
  }

  // 4. PEG_USD_MICRO lock
  checks += 1;
  if (diff.pegUsdMicro !== undefined) {
    const parsed = toBigIntStrict(diff.pegUsdMicro, "pegUsdMicro");
    if (parsed === null || parsed !== PEG_USD_MICRO) {
      violations.push({
        code: "ERR_POLICY_LOCK_VIOLATION",
        ruleId: "PEG_CONSTANT_ALTERED",
        target: "pegUsdMicro",
        message: `PEG_USD_MICRO cannot be altered from ${PEG_USD_MICRO.toString(10)}.`,
      });
    }
  }

  // 5. MIN_RESERVE_BPS floor lock
  checks += 1;
  if (diff.minReserveBps !== undefined) {
    const parsed = toBigIntStrict(diff.minReserveBps, "minReserveBps");
    if (parsed === null || parsed < MIN_RESERVE_BPS) {
      violations.push({
        code: "ERR_POLICY_LOCK_VIOLATION",
        ruleId: "RESERVE_FLOOR_LOWERED",
        target: "minReserveBps",
        message: `MIN_RESERVE_BPS cannot fall below ${MIN_RESERVE_BPS.toString(10)} bps (received "${String(diff.minReserveBps)}").`,
      });
    }
  }

  // 6. Irreversible CB -> NCB diode lock
  checks += 1;
  if (diff.allowNcbToCbPromotion === true) {
    violations.push({
      code: "ERR_POLICY_LOCK_VIOLATION",
      ruleId: "DIODE_PROMOTION_PERMITTED",
      target: "allowNcbToCbPromotion",
      message: "NCB -> CB promotion is permanently forbidden by the one-way parity diode.",
    });
  }

  // 7. Domestic fiat rail decoupling lock (BI-FAST & QRIS)
  checks += 1;
  if (diff.mergeCryptoIntoDomesticRails === true) {
    violations.push({
      code: "ERR_POLICY_LOCK_VIOLATION",
      ruleId: "RAIL_DECOUPLING_BROKEN",
      target: "mergeCryptoIntoDomesticRails",
      message: "Digital-asset ledger fields cannot be merged into domestic BI-FAST / QRIS fiat legs.",
    });
  }
  if (diff.domesticRailsDecoupled !== undefined) {
    const hasBiFast = diff.domesticRailsDecoupled.includes("BI-FAST");
    const hasQris = diff.domesticRailsDecoupled.includes("QRIS");
    if (!hasBiFast || !hasQris) {
      violations.push({
        code: "ERR_POLICY_LOCK_VIOLATION",
        ruleId: "RAIL_DECOUPLING_BROKEN",
        target: "domesticRailsDecoupled",
        message: "Both BI-FAST and QRIS must remain explicitly decoupled from crypto ledger rails.",
      });
    }
  }

  return makeReport(0, checks, violations);
}

/**
 * Inspects canonical constants source text, JSON Schemas (1.0 through 15.0),
 * and an optional proposed config diff without touching the filesystem.
 */
export function inspectRepositoryPolicyArtifacts(input: {
  readonly constantsSource: string;
  readonly schemas: ReadonlyArray<{ readonly name: string; readonly content: string }>;
  readonly proposedDiff?: PolicyDiffInput;
}): PolicyLockReport {
  const violations: PolicyViolation[] = [];
  let checks = 0;

  // Verify canonical constants inside packages/shared/src/constants.ts
  const requiredSnippets: ReadonlyArray<readonly [string, string]> = [
    ["EXECUTION_MODE", 'EXECUTION_MODE = "SIMULATION / SANDBOX" as const'],
    ["AI_DIRECT_SIGNING", "AI_DIRECT_SIGNING = false as const"],
    ["MICRO_SCALE", "MICRO_SCALE = 1_000_000n"],
    ["PEG_USD_MICRO", "PEG_USD_MICRO = 314_159_000_000n"],
    ["DEFAULT_USD_IDR_RATE", "DEFAULT_USD_IDR_RATE = 16_000n"],
    ["MIN_RESERVE_BPS", "MIN_RESERVE_BPS = 10_000n"],
  ];

  for (const [name, snippet] of requiredSnippets) {
    checks += 1;
    if (!input.constantsSource.includes(snippet)) {
      violations.push({
        code: "ERR_POLICY_LOCK_VIOLATION",
        ruleId: "CONSTANTS_SOURCE_MUTATED",
        target: `packages/shared/src/constants.ts#${name}`,
        message: `Canonical constant declaration "${snippet}" is missing or modified.`,
      });
    }
  }

  // Verify all JSON Schemas (Draft 2020-12 & aiDirectSigning: { const: false })
  for (const schemaFile of input.schemas) {
    checks += 1;
    try {
      const parsed = JSON.parse(schemaFile.content) as Record<string, unknown>;
      if (parsed.$schema !== "https://json-schema.org/draft/2020-12/schema") {
        violations.push({
          code: "ERR_POLICY_LOCK_VIOLATION",
          ruleId: "SCHEMA_LOCK_WEAKENED",
          target: `schemas/${schemaFile.name}`,
          message: "Schema must declare JSON Schema Draft 2020-12.",
        });
      }
      const props = parsed.properties as Record<string, Record<string, unknown>> | undefined;
      if (props?.aiDirectSigning && props.aiDirectSigning.const !== false) {
        violations.push({
          code: "ERR_POLICY_LOCK_VIOLATION",
          ruleId: "AI_SIGNING_ENABLED",
          target: `schemas/${schemaFile.name}#properties.aiDirectSigning`,
          message: "Schema property aiDirectSigning must lock { const: false }.",
        });
      }
      if (props?.mode && props.mode.const !== EXECUTION_MODE) {
        violations.push({
          code: "ERR_POLICY_LOCK_VIOLATION",
          ruleId: "EXECUTION_MODE_CHANGED",
          target: `schemas/${schemaFile.name}#properties.mode`,
          message: `Schema property mode must lock { const: "${EXECUTION_MODE}" }.`,
        });
      }
    } catch {
      violations.push({
        code: "ERR_POLICY_LOCK_VIOLATION",
        ruleId: "SCHEMA_LOCK_WEAKENED",
        target: `schemas/${schemaFile.name}`,
        message: "Schema file is not valid JSON.",
      });
    }
  }

  if (input.proposedDiff) {
    const diffReport = evaluatePolicyDiff(input.proposedDiff);
    checks += diffReport.checksEvaluated;
    for (const v of diffReport.violations) {
      violations.push(v);
    }
  }

  return makeReport(input.schemas.length, checks, violations);
}
