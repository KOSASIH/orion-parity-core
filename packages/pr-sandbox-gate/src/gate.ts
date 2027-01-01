/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V19.0 Isolated PR Sandbox Verifier (op-pr-gate/19.0).
 * Validates examples/bridge-*.json fixtures across both op-ecosystem-fixture/11.0
 * (entries / snapshots / fieldMap+records) and legacy legs formats, enforcing
 * ecosystem-bridge, conformance-suite, policy-lock, and schema-diff-gate rules
 * with exact file and JSON pointer diagnostics.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  computeUsdMicroFromMicroPi,
  EXECUTION_MODE,
  MIN_RESERVE_BPS,
  OrionParityError,
  PEG_USD_MICRO,
  sha256Hex,
} from "../../shared/src/index.ts";
import {
  type BridgeProfile,
  ERR_BRIDGE_AI_SIGNING_FORBIDDEN,
  isValidBridgeProfile,
  translateEcosystemPayload,
} from "../../ecosystem-bridge/src/index.ts";
import { runConformanceSuite } from "../../conformance-suite/src/index.ts";
import { evaluatePolicyDiff, inspectRepositoryPolicyArtifacts } from "../../policy-lock/src/index.ts";
import {
  runSchemaDiffGate,
  type SchemaDiffSummary,
  type SchemaSnapshotInput,
} from "../../schema-diff-gate/src/index.ts";

export const PR_GATE_SCHEMA = "op-pr-gate/19.0" as const;

export const ERR_PR_GATE_INVALID_JSON = "ERR_PR_GATE_INVALID_JSON" as const;
export const ERR_PR_GATE_INVALID_DECIMAL = "ERR_PR_GATE_INVALID_DECIMAL" as const;
export const ERR_PR_GATE_NEGATIVE_AMOUNT = "ERR_PR_GATE_NEGATIVE_AMOUNT" as const;
export const ERR_PR_GATE_UNMAPPED_HOP_FLAG = "ERR_PR_GATE_UNMAPPED_HOP_FLAG" as const;
export const ERR_PR_GATE_RAIL_MIX = "ERR_PR_GATE_RAIL_MIX" as const;
export const ERR_PR_GATE_PROMOTION_BLOCKED = "ERR_DIODE_IRREVERSIBLE_PROMOTION" as const;
export const ERR_PR_GATE_POLICY_VIOLATION = "ERR_POLICY_LOCK_VIOLATION" as const;

export interface PrFixtureInput {
  readonly fileName: string;
  readonly rawJson: string;
}

export interface PrFixtureDiagnostic {
  readonly fileName: string;
  readonly jsonPointer: string;
  readonly code: string;
  readonly message: string;
}

export interface PrFixtureVerificationResult {
  readonly fileName: string;
  readonly profile: string;
  readonly passed: boolean;
  readonly entriesChecked: number;
  readonly errors: ReadonlyArray<PrFixtureDiagnostic>;
}

export interface PrGateReportV19 {
  readonly schema: typeof PR_GATE_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly overallStatus: "PASS" | "FAIL";
  readonly schemaDiff: SchemaDiffSummary;
  readonly fixturesChecked: number;
  readonly fixturesPassed: number;
  readonly fixturesFailed: number;
  readonly fixtureResults: ReadonlyArray<PrFixtureVerificationResult>;
  readonly conformanceStatus: "CONFORMANT" | "NON_CONFORMANT";
  readonly policyLocked: boolean;
  readonly contentDigestSha256: string;
}

const UNSIGNED_INT_RE = /^(0|[1-9][0-9]*)$/;
const DECIMAL_RE = /^(0|[1-9][0-9]*)(?:\.[0-9]{1,6})?$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function inferProfile(fileName: string, doc?: Record<string, unknown>): BridgeProfile {
  if (doc && typeof doc.profile === "string") {
    const p = doc.profile.trim().toLowerCase();
    if (isValidBridgeProfile(p)) return p;
  }
  const lower = fileName.toLowerCase();
  if (lower.includes("pidualtx")) return "pidualtx";
  if (lower.includes("aether-pi") || lower.includes("aetherpi")) return "aether-pi";
  if (lower.includes("stable-revoluter") || lower.includes("revoluter")) return "stable-revoluter";
  return "custom";
}

function isDomesticRail(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const norm = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return norm.includes("BIFAST") || norm.includes("QRIS");
}

function checkUnsignedMicroString(
  fileName: string,
  pointer: string,
  value: unknown,
  errors: PrFixtureDiagnostic[]
): bigint | null {
  if (typeof value !== "string" && typeof value !== "number") {
    errors.push({
      fileName,
      jsonPointer: pointer,
      code: ERR_PR_GATE_INVALID_DECIMAL,
      message: `Expected unsigned integer string, received ${typeof value}.`,
    });
    return null;
  }
  const s = String(value).trim();
  if (s.startsWith("-")) {
    errors.push({
      fileName,
      jsonPointer: pointer,
      code: ERR_PR_GATE_NEGATIVE_AMOUNT,
      message: `Negative amount "${s}" is forbidden.`,
    });
    return null;
  }
  if (!UNSIGNED_INT_RE.test(s)) {
    errors.push({
      fileName,
      jsonPointer: pointer,
      code: ERR_PR_GATE_INVALID_DECIMAL,
      message: `Non-integer or malformed micro-unit string "${s}".`,
    });
    return null;
  }
  return BigInt(s);
}

function checkDecimalPiString(
  fileName: string,
  pointer: string,
  value: unknown,
  errors: PrFixtureDiagnostic[]
): boolean {
  const s = String(value ?? "").trim();
  if (s.startsWith("-")) {
    errors.push({
      fileName,
      jsonPointer: pointer,
      code: ERR_PR_GATE_NEGATIVE_AMOUNT,
      message: `Negative decimal amount "${s}" is forbidden.`,
    });
    return false;
  }
  if (!DECIMAL_RE.test(s)) {
    errors.push({
      fileName,
      jsonPointer: pointer,
      code: ERR_PR_GATE_INVALID_DECIMAL,
      message: `Malformed decimal string "${s}" (expected non-negative decimal with <= 6 fractional digits).`,
    });
    return false;
  }
  return true;
}

export function verifyPrBridgeFixture(
  fixture: PrFixtureInput
): PrFixtureVerificationResult {
  const errors: PrFixtureDiagnostic[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(fixture.rawJson);
  } catch (err) {
    return {
      fileName: fixture.fileName,
      profile: inferProfile(fixture.fileName),
      passed: false,
      entriesChecked: 0,
      errors: [
        {
          fileName: fixture.fileName,
          jsonPointer: "/",
          code: ERR_PR_GATE_INVALID_JSON,
          message: err instanceof Error ? err.message : "Invalid JSON.",
        },
      ],
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      fileName: fixture.fileName,
      profile: inferProfile(fixture.fileName),
      passed: false,
      entriesChecked: 0,
      errors: [
        {
          fileName: fixture.fileName,
          jsonPointer: "/",
          code: ERR_PR_GATE_INVALID_JSON,
          message: "Fixture root must be a JSON object.",
        },
      ],
    };
  }

  const profile = inferProfile(fixture.fileName, parsed);

  if (parsed.aiDirectSigning === true) {
    errors.push({
      fileName: fixture.fileName,
      jsonPointer: "/aiDirectSigning",
      code: ERR_BRIDGE_AI_SIGNING_FORBIDDEN,
      message: "aiDirectSigning must remain strictly false.",
    });
  }

  if (parsed.mode !== undefined && parsed.mode !== EXECUTION_MODE) {
    errors.push({
      fileName: fixture.fileName,
      jsonPointer: "/mode",
      code: ERR_PR_GATE_POLICY_VIOLATION,
      message: `mode must equal "${EXECUTION_MODE}".`,
    });
  }

  const policyFlagKey = "aiDirectSigning";
  const policyCheck = evaluatePolicyDiff({
    ...(parsed.pegUsdMicro !== undefined ? { pegUsdMicro: String(parsed.pegUsdMicro) } : {}),
    ...(parsed.minReserveBps !== undefined ? { minReserveBps: String(parsed.minReserveBps) } : {}),
    ...(parsed[policyFlagKey] === true ? { [policyFlagKey]: Boolean(1) } : {}),
    ...(parsed.mergeCryptoIntoDomesticRails === true ? { mergeCryptoIntoDomesticRails: true } : {}),
  });
  for (const v of policyCheck.violations) {
    errors.push({
      fileName: fixture.fileName,
      jsonPointer: `/${v.target}`,
      code: v.code,
      message: v.message,
    });
  }

  let entriesChecked = 0;

  // Format A: op-ecosystem-fixture/11.0 `entries`
  if (Array.isArray(parsed.entries)) {
    parsed.entries.forEach((rawEntry, idx) => {
      entriesChecked += 1;
      const basePtr = `/entries/${String(idx)}`;
      if (!isPlainObject(rawEntry)) {
        errors.push({
          fileName: fixture.fileName,
          jsonPointer: basePtr,
          code: ERR_PR_GATE_INVALID_JSON,
          message: "Entry must be a JSON object.",
        });
        return;
      }

      if (rawEntry.aiDirectSigning === true) {
        errors.push({
          fileName: fixture.fileName,
          jsonPointer: `${basePtr}/aiDirectSigning`,
          code: ERR_BRIDGE_AI_SIGNING_FORBIDDEN,
          message: "Entry sets aiDirectSigning to true.",
        });
      }

      if (typeof rawEntry.crossedExternalExchange !== "boolean") {
        errors.push({
          fileName: fixture.fileName,
          jsonPointer: `${basePtr}/crossedExternalExchange`,
          code: ERR_PR_GATE_UNMAPPED_HOP_FLAG,
          message: "Entry is missing boolean crossedExternalExchange flag.",
        });
      }

      if (isDomesticRail(rawEntry.railFormat ?? rawEntry.settlementRail)) {
        errors.push({
          fileName: fixture.fileName,
          jsonPointer: `${basePtr}/railFormat`,
          code: ERR_PR_GATE_RAIL_MIX,
          message: "Crypto entry cannot specify domestic BI-FAST / QRIS railFormat.",
        });
      }

      const amount = checkUnsignedMicroString(
        fixture.fileName,
        `${basePtr}/amountMicroPi`,
        rawEntry.amountMicroPi,
        errors
      );

      if (rawEntry.cbInputMicroPi !== undefined) {
        checkUnsignedMicroString(
          fixture.fileName,
          `${basePtr}/cbInputMicroPi`,
          rawEntry.cbInputMicroPi,
          errors
        );
      }
      if (rawEntry.ncbInputMicroPi !== undefined) {
        checkUnsignedMicroString(
          fixture.fileName,
          `${basePtr}/ncbInputMicroPi`,
          rawEntry.ncbInputMicroPi,
          errors
        );
      }

      const srcLabel = String(rawEntry.sourceBalanceType ?? rawEntry.sourceToken ?? "").trim();
      const tgtLabel =
        rawEntry.targetToken !== undefined
          ? String(rawEntry.targetToken).trim()
          : rawEntry.targetBalanceType !== undefined
            ? String(rawEntry.targetBalanceType).trim()
            : undefined;
      const isMixed = srcLabel.toUpperCase() === "MIXED";

      if (amount !== null && amount > 0n && srcLabel.length > 0 && !isMixed) {
        const expectsPromoReject =
          rawEntry.expectedVerdict === "REJECT_PROMOTION_ATTEMPT" &&
          rawEntry.expectedError === ERR_PR_GATE_PROMOTION_BLOCKED;
        try {
          const translated = translateEcosystemPayload(
            profile,
            JSON.stringify({
              batchId: String(rawEntry.id ?? `ENTRY-${idx}`),
              aiDirectSigning: false,
              legs: [
                {
                  legId: String(rawEntry.id ?? `ENTRY-${idx}`),
                  balanceType: srcLabel,
                  ...(tgtLabel ? { targetBalanceType: tgtLabel } : {}),
                  amountMicroPi: amount.toString(10),
                  hopType:
                    rawEntry.crossedExternalExchange === true
                      ? "EXTERNAL_EXCHANGE"
                      : "INTERNAL_MERCHANT",
                },
              ],
            })
          );
          const leg = translated.legs[0];
          if (expectsPromoReject) {
            if (!leg?.promotedBlocked || leg.errorCode !== ERR_PR_GATE_PROMOTION_BLOCKED) {
              errors.push({
                fileName: fixture.fileName,
                jsonPointer: `${basePtr}/targetToken`,
                code: ERR_PR_GATE_PROMOTION_BLOCKED,
                message: "Expected promotion attack to be rejected by parity diode.",
              });
            }
          } else if (leg?.promotedBlocked) {
            errors.push({
              fileName: fixture.fileName,
              jsonPointer: `${basePtr}/targetToken`,
              code: ERR_PR_GATE_PROMOTION_BLOCKED,
              message: `Disallowed promotion from "${srcLabel}" to "${tgtLabel ?? "CB"}".`,
            });
          } else if (
            rawEntry.expectedClass !== undefined &&
            translated.finalBatchClass !== rawEntry.expectedClass
          ) {
            errors.push({
              fileName: fixture.fileName,
              jsonPointer: `${basePtr}/expectedClass`,
              code: ERR_PR_GATE_POLICY_VIOLATION,
              message: `Expected class "${String(rawEntry.expectedClass)}" but observed "${translated.finalBatchClass}".`,
            });
          }
        } catch (err) {
          errors.push({
            fileName: fixture.fileName,
            jsonPointer: basePtr,
            code: err instanceof OrionParityError ? err.code : ERR_PR_GATE_INVALID_JSON,
            message: err instanceof Error ? err.message : String(err),
          });
        }
      } else if (isMixed) {
        const ncbIn = BigInt(
          typeof rawEntry.ncbInputMicroPi === "string" && UNSIGNED_INT_RE.test(rawEntry.ncbInputMicroPi)
            ? rawEntry.ncbInputMicroPi
            : "0"
        );
        if (ncbIn >= 1n && rawEntry.expectedClass !== "NCB") {
          errors.push({
            fileName: fixture.fileName,
            jsonPointer: `${basePtr}/expectedClass`,
            code: ERR_PR_GATE_POLICY_VIOLATION,
            message: "Mixed batch containing >= 1n μPI NCB must expect NCB classification.",
          });
        }
      }
    });
  }

  // Format B: op-ecosystem-fixture/11.0 `snapshots` (reserve & domestic rail checks)
  if (Array.isArray(parsed.snapshots)) {
    parsed.snapshots.forEach((rawSnap, idx) => {
      entriesChecked += 1;
      const basePtr = `/snapshots/${String(idx)}`;
      if (!isPlainObject(rawSnap)) {
        errors.push({
          fileName: fixture.fileName,
          jsonPointer: basePtr,
          code: ERR_PR_GATE_INVALID_JSON,
          message: "Snapshot must be a JSON object.",
        });
        return;
      }

      const cov = checkUnsignedMicroString(
        fixture.fileName,
        `${basePtr}/reserveCoverageBps`,
        rawSnap.reserveCoverageBps,
        errors
      );

      if (isDomesticRail(rawSnap.railFormat) && rawSnap.cryptoLedgerDecoupled !== true) {
        errors.push({
          fileName: fixture.fileName,
          jsonPointer: `${basePtr}/cryptoLedgerDecoupled`,
          code: ERR_PR_GATE_RAIL_MIX,
          message: `Domestic rail ${String(rawSnap.railFormat)} must explicitly set cryptoLedgerDecoupled=true.`,
        });
      }

      if (cov !== null) {
        const expectedBreaker = cov < MIN_RESERVE_BPS ? "CIRCUIT_BREAKER_OPEN" : "OPEN";
        if (rawSnap.expectedGateState !== undefined && rawSnap.expectedGateState !== expectedBreaker) {
          errors.push({
            fileName: fixture.fileName,
            jsonPointer: `${basePtr}/expectedGateState`,
            code: ERR_PR_GATE_POLICY_VIOLATION,
            message: `Coverage ${cov.toString(10)} bps expects "${expectedBreaker}", got "${String(rawSnap.expectedGateState)}".`,
          });
        }
      }
    });
  }

  // Format C: op-ecosystem-fixture/11.0 `fieldMap` + `records`
  if (Array.isArray(parsed.records)) {
    const fieldMap = isPlainObject(parsed.fieldMap) ? parsed.fieldMap : null;
    const amountField = typeof fieldMap?.amountField === "string" ? fieldMap.amountField : null;
    const originField = typeof fieldMap?.originField === "string" ? fieldMap.originField : null;
    const hopField = typeof fieldMap?.exchangeHopField === "string" ? fieldMap.exchangeHopField : null;

    if (!amountField || !originField || !hopField) {
      errors.push({
        fileName: fixture.fileName,
        jsonPointer: "/fieldMap",
        code: ERR_PR_GATE_UNMAPPED_HOP_FLAG,
        message: "fieldMap must declare amountField, originField, and exchangeHopField strings.",
      });
    } else {
      parsed.records.forEach((rawRec, idx) => {
        entriesChecked += 1;
        const basePtr = `/records/${String(idx)}`;
        if (!isPlainObject(rawRec)) {
          errors.push({
            fileName: fixture.fileName,
            jsonPointer: basePtr,
            code: ERR_PR_GATE_INVALID_JSON,
            message: "Record must be a JSON object.",
          });
          return;
        }
        const amount = checkUnsignedMicroString(
          fixture.fileName,
          `${basePtr}/${amountField}`,
          rawRec[amountField],
          errors
        );
        if (typeof rawRec[hopField] !== "boolean") {
          errors.push({
            fileName: fixture.fileName,
            jsonPointer: `${basePtr}/${hopField}`,
            code: ERR_PR_GATE_UNMAPPED_HOP_FLAG,
            message: `Mapped exchange-hop field "${hopField}" must be a boolean.`,
          });
        }
        if (amount !== null && rawRec.expectedUsdMicroAtPeg !== undefined) {
          const expectedUsd = computeUsdMicroFromMicroPi(amount, PEG_USD_MICRO).toString(10);
          if (String(rawRec.expectedUsdMicroAtPeg) !== expectedUsd) {
            errors.push({
              fileName: fixture.fileName,
              jsonPointer: `${basePtr}/expectedUsdMicroAtPeg`,
              code: ERR_PR_GATE_INVALID_DECIMAL,
              message: `Expected USD micro at peg ${expectedUsd}, got "${String(rawRec.expectedUsdMicroAtPeg)}".`,
            });
          }
        }
      });
    }
  }

  // Format D: legacy `legs` payload
  if (Array.isArray(parsed.legs)) {
    if (isDomesticRail(parsed.railFormat ?? parsed.settlementRail)) {
      errors.push({
        fileName: fixture.fileName,
        jsonPointer: "/railFormat",
        code: ERR_PR_GATE_RAIL_MIX,
        message: "Crypto bridge fixture cannot specify domestic BI-FAST / QRIS railFormat.",
      });
    }
    parsed.legs.forEach((rawLeg, idx) => {
      entriesChecked += 1;
      const basePtr = `/legs/${String(idx)}`;
      if (!isPlainObject(rawLeg)) {
        errors.push({
          fileName: fixture.fileName,
          jsonPointer: basePtr,
          code: ERR_PR_GATE_INVALID_JSON,
          message: "Leg must be a JSON object.",
        });
        return;
      }
      if (rawLeg.aiDirectSigning === true) {
        errors.push({
          fileName: fixture.fileName,
          jsonPointer: `${basePtr}/aiDirectSigning`,
          code: ERR_BRIDGE_AI_SIGNING_FORBIDDEN,
          message: "Leg sets aiDirectSigning to true.",
        });
      }
      if (rawLeg.amountMicroPi !== undefined) {
        checkUnsignedMicroString(fixture.fileName, `${basePtr}/amountMicroPi`, rawLeg.amountMicroPi, errors);
      } else if (rawLeg.amountPi !== undefined) {
        checkDecimalPiString(fixture.fileName, `${basePtr}/amountPi`, rawLeg.amountPi, errors);
      }
    });
    if (errors.length === 0) {
      try {
        const res = translateEcosystemPayload(profile, fixture.rawJson, { epoch: 19 });
        if (!res.ok) {
          errors.push({
            fileName: fixture.fileName,
            jsonPointer: "/legs",
            code: res.errorCode ?? ERR_PR_GATE_PROMOTION_BLOCKED,
            message: res.errorMessage ?? "Bridge translation rejected legs.",
          });
        }
      } catch (err) {
        errors.push({
          fileName: fixture.fileName,
          jsonPointer: "/legs",
          code: err instanceof OrionParityError ? err.code : ERR_PR_GATE_INVALID_JSON,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  return {
    fileName: fixture.fileName,
    profile,
    passed: errors.length === 0,
    entriesChecked,
    errors,
  };
}

export function runPrSandboxGate(input: {
  readonly fixtures: ReadonlyArray<PrFixtureInput>;
  readonly baselineSchemas: ReadonlyArray<SchemaSnapshotInput>;
  readonly candidateSchemas: ReadonlyArray<SchemaSnapshotInput>;
  readonly constantsSource: string;
}): PrGateReportV19 {
  const schemaDiffReport = runSchemaDiffGate(input.baselineSchemas, input.candidateSchemas);
  const policyReport = inspectRepositoryPolicyArtifacts({
    constantsSource: input.constantsSource,
    schemas: input.candidateSchemas,
  });
  const conformance = runConformanceSuite("EXCHANGE_DEPOSIT_GATEWAY");

  const sortedFixtures = [...input.fixtures].sort((a, b) =>
    a.fileName < b.fileName ? -1 : a.fileName > b.fileName ? 1 : 0
  );
  const fixtureResults = sortedFixtures.map((f) => verifyPrBridgeFixture(f));
  const fixturesPassed = fixtureResults.filter((r) => r.passed).length;
  const fixturesFailed = fixtureResults.length - fixturesPassed;

  const overallStatus: "PASS" | "FAIL" =
    schemaDiffReport.summary.passed &&
    policyReport.locked &&
    conformance.overallStatus === "CONFORMANT" &&
    fixtureResults.length > 0 &&
    fixturesFailed === 0
      ? "PASS"
      : "FAIL";

  const body = {
    schema: PR_GATE_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    overallStatus,
    schemaDiff: schemaDiffReport.summary,
    fixturesChecked: fixtureResults.length,
    fixturesPassed,
    fixturesFailed,
    fixtureResults,
    conformanceStatus: conformance.overallStatus,
    policyLocked: policyReport.locked,
  };

  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}
