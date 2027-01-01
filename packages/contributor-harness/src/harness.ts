/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V18.0 Contributor Fixture Verification Harness.
 * Executes every examples/bridge-*.json fixture (or uploaded JSON files)
 * against @orion-parity/ecosystem-bridge and @orion-parity/conformance-suite,
 * rejecting malformed decimals, negative amounts, NCB -> CB / mPI -> sPI
 * promotions, and unseparated crypto/domestic fiat rail payloads.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  DEFAULT_USD_IDR_RATE,
  type DiodeState,
  EXECUTION_MODE,
  MICRO_SCALE,
  MIN_RESERVE_BPS,
  OrionParityError,
  PEG_USD_MICRO,
  type ProvenanceClass,
  sha256Hex,
} from "../../shared/src/index.ts";
import {
  type BridgeProfile,
  ERR_BRIDGE_AI_SIGNING_FORBIDDEN,
  ERR_BRIDGE_INVALID_PAYLOAD,
  isValidBridgeProfile,
  translateEcosystemPayload,
} from "../../ecosystem-bridge/src/index.ts";
import { runConformanceSuite } from "../../conformance-suite/src/index.ts";

export const CONTRIBUTOR_HARNESS_SCHEMA = "op-contributor-harness/18.0" as const;
export const ERR_CONTRIB_RAIL_MIX = "ERR_CONTRIB_RAIL_MIX" as const;
export const ERR_CONTRIB_NEGATIVE_AMOUNT = "ERR_CONTRIB_NEGATIVE_AMOUNT" as const;
export const ERR_CONTRIB_MALFORMED_DECIMAL = "ERR_CONTRIB_MALFORMED_DECIMAL" as const;

export interface ContributorFixtureInput {
  readonly fileName: string;
  readonly rawJson: string;
}

export interface ContributorFixtureError {
  readonly fileName: string;
  readonly entryId: string;
  readonly code: string;
  readonly message: string;
}

export interface ContributorFixtureResult {
  readonly fileName: string;
  readonly profile: BridgeProfile;
  readonly batchId: string;
  readonly passed: boolean;
  readonly legCount: number;
  readonly finalBatchClass: ProvenanceClass | null;
  readonly finalDiodeState: DiodeState | null;
  readonly mixedBatchTaintTriggered: boolean;
  readonly totalAmountMicroPi: string;
  readonly rawPayloadSha256: string;
  readonly contentDigestSha256: string | null;
  readonly errors: ReadonlyArray<ContributorFixtureError>;
}

export interface ContributorVerificationReportV18 {
  readonly schema: typeof CONTRIBUTOR_HARNESS_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly fixturesChecked: number;
  readonly fixturesPassed: number;
  readonly fixturesFailed: number;
  readonly conformanceStatus: "CONFORMANT" | "NON_CONFORMANT";
  readonly conformancePassedVectors: number;
  readonly conformanceTotalVectors: number;
  readonly conformanceDigestSha256: string;
  readonly overallStatus: "PASS" | "FAIL";
  readonly results: ReadonlyArray<ContributorFixtureResult>;
  readonly contentDigestSha256: string;
}

const UNSIGNED_INT_RE = /^(0|[1-9][0-9]*)$/;
const DECIMAL_RE = /^(0|[1-9][0-9]*)(?:\.[0-9]{1,6})?$/;

export function inferBridgeProfile(
  fileName: string,
  parsedDoc?: Record<string, unknown>
): BridgeProfile {
  if (parsedDoc && typeof parsedDoc.profile === "string") {
    const candidate = parsedDoc.profile.trim().toLowerCase();
    if (isValidBridgeProfile(candidate)) {
      return candidate;
    }
  }
  const lower = fileName.toLowerCase();
  if (lower.includes("pidualtx")) return "pidualtx";
  if (lower.includes("aether-pi") || lower.includes("aetherpi")) return "aether-pi";
  if (lower.includes("stable-revoluter") || lower.includes("revoluter")) return "stable-revoluter";
  return "custom";
}

function isDomesticFiatRail(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const norm = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return norm.includes("BIFAST") || norm.includes("QRIS");
}

function validateFixtureEntry(
  fileName: string,
  item: Record<string, unknown>,
  entryId: string
): ContributorFixtureError[] {
  const errors: ContributorFixtureError[] = [];

  if (item.aiDirectSigning === true) {
    errors.push({
      fileName,
      entryId,
      code: ERR_BRIDGE_AI_SIGNING_FORBIDDEN,
      message: `Entry "${entryId}" sets aiDirectSigning to true, which is strictly forbidden.`,
    });
  }

  // Rail separation guard: domestic BI-FAST/QRIS cannot merge crypto ledger legs
  const railHint = item.railFormat ?? item.rail ?? item.settlementRail;
  const mergeFlag =
    item.mergeCryptoIntoDomesticRails === true ||
    item.mixedCryptoFiatRail === true;
  const hasCryptoField =
    item.balanceType !== undefined ||
    item.amountPi !== undefined ||
    item.amountMicroPi !== undefined ||
    item.provenanceClass !== undefined;
  if (mergeFlag || (isDomesticFiatRail(railHint) && hasCryptoField)) {
    errors.push({
      fileName,
      entryId,
      code: ERR_CONTRIB_RAIL_MIX,
      message: `Entry "${entryId}" mixes crypto balance fields with domestic Indonesian fiat rail (${String(railHint ?? "BI-FAST/QRIS")}).`,
    });
  }

  // Strict decimal / BigInt micro-unit validation
  if (item.amountMicroPi !== undefined && String(item.amountMicroPi).trim() !== "") {
    const rawMicro = String(item.amountMicroPi).trim();
    if (rawMicro.startsWith("-")) {
      errors.push({
        fileName,
        entryId,
        code: ERR_CONTRIB_NEGATIVE_AMOUNT,
        message: `Entry "${entryId}" has negative amountMicroPi ("${rawMicro}").`,
      });
    } else if (!UNSIGNED_INT_RE.test(rawMicro)) {
      errors.push({
        fileName,
        entryId,
        code: ERR_CONTRIB_MALFORMED_DECIMAL,
        message: `Entry "${entryId}" has malformed amountMicroPi ("${rawMicro}").`,
      });
    }
  } else {
    const rawDec = item.amountPi ?? item.amount ?? item.valuePi ?? item.value;
    if (rawDec !== undefined && String(rawDec).trim() !== "") {
      const decStr = String(rawDec).trim();
      if (decStr.startsWith("-")) {
        errors.push({
          fileName,
          entryId,
          code: ERR_CONTRIB_NEGATIVE_AMOUNT,
          message: `Entry "${entryId}" has negative decimal amount ("${decStr}").`,
        });
      } else if (!DECIMAL_RE.test(decStr)) {
        errors.push({
          fileName,
          entryId,
          code: ERR_CONTRIB_MALFORMED_DECIMAL,
          message: `Entry "${entryId}" has malformed decimal string ("${decStr}"); expected non-negative decimal with up to 6 fractional digits.`,
        });
      }
    }
  }

  return errors;
}

export function verifyContributorFixture(
  fixture: ContributorFixtureInput
): ContributorFixtureResult {
  const rawPayloadSha256 = sha256Hex(fixture.rawJson);
  const errors: ContributorFixtureError[] = [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(fixture.rawJson);
  } catch (err) {
    return {
      fileName: fixture.fileName,
      profile: inferBridgeProfile(fixture.fileName),
      batchId: "UNPARSEABLE",
      passed: false,
      legCount: 0,
      finalBatchClass: null,
      finalDiodeState: null,
      mixedBatchTaintTriggered: false,
      totalAmountMicroPi: "0",
      rawPayloadSha256,
      contentDigestSha256: null,
      errors: [
        {
          fileName: fixture.fileName,
          entryId: "ROOT",
          code: ERR_BRIDGE_INVALID_PAYLOAD,
          message: err instanceof Error ? err.message : "Invalid JSON",
        },
      ],
    };
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      fileName: fixture.fileName,
      profile: inferBridgeProfile(fixture.fileName),
      batchId: "INVALID_ROOT",
      passed: false,
      legCount: 0,
      finalBatchClass: null,
      finalDiodeState: null,
      mixedBatchTaintTriggered: false,
      totalAmountMicroPi: "0",
      rawPayloadSha256,
      contentDigestSha256: null,
      errors: [
        {
          fileName: fixture.fileName,
          entryId: "ROOT",
          code: ERR_BRIDGE_INVALID_PAYLOAD,
          message: "Fixture must be a JSON object.",
        },
      ],
    };
  }

  const doc = parsed as Record<string, unknown>;
  const profile = inferBridgeProfile(fixture.fileName, doc);
  const batchId = String(doc.batchId ?? `${profile.toUpperCase()}-FIXTURE`).trim();

  if (doc.aiDirectSigning === true) {
    errors.push({
      fileName: fixture.fileName,
      entryId: batchId,
      code: ERR_BRIDGE_AI_SIGNING_FORBIDDEN,
      message: `Fixture "${fixture.fileName}" sets aiDirectSigning to true.`,
    });
  }

  if (
    doc.mergeCryptoIntoDomesticRails === true ||
    doc.mixedCryptoFiatRail === true ||
    isDomesticFiatRail(doc.railFormat ?? doc.settlementRail)
  ) {
    errors.push({
      fileName: fixture.fileName,
      entryId: batchId,
      code: ERR_CONTRIB_RAIL_MIX,
      message: `Fixture "${fixture.fileName}" attempts to merge crypto ledger payload with domestic BI-FAST / QRIS rails.`,
    });
  }

  const rawLegs = Array.isArray(doc.legs) ? doc.legs : [doc];
  if (Array.isArray(doc.entries) || Array.isArray(doc.snapshots) || Array.isArray(doc.records)) {
    let totalAmount = 0n;
    let sawNcb = false;
    let sawMixed = false;
    let count = 0;

    if (Array.isArray(doc.entries)) {
      doc.entries.forEach((rawEntry, idx) => {
        count += 1;
        if (rawEntry === null || typeof rawEntry !== "object" || Array.isArray(rawEntry)) {
          errors.push({ fileName: fixture.fileName, entryId: `ENTRY-${idx + 1}`, code: ERR_BRIDGE_INVALID_PAYLOAD, message: "Entry must be an object." });
          return;
        }
        const entry = rawEntry as Record<string, unknown>;
        const entryId = String(entry.id ?? `ENTRY-${idx + 1}`);
        errors.push(...validateFixtureEntry(fixture.fileName, entry, entryId));
        if (typeof entry.amountMicroPi === "string" && UNSIGNED_INT_RE.test(entry.amountMicroPi)) {
          totalAmount += BigInt(entry.amountMicroPi);
        }
        const src = String(entry.sourceBalanceType ?? entry.sourceToken ?? "").trim();
        const tgt = entry.targetToken !== undefined ? String(entry.targetToken).trim() : undefined;
        if (src.toUpperCase() === "MIXED") {
          sawMixed = true;
          const ncbIn = typeof entry.ncbInputMicroPi === "string" && UNSIGNED_INT_RE.test(entry.ncbInputMicroPi) ? BigInt(entry.ncbInputMicroPi) : 0n;
          if (ncbIn >= 1n) {
            sawNcb = true;
            if (entry.expectedClass !== "NCB") {
              errors.push({ fileName: fixture.fileName, entryId, code: ERR_BRIDGE_INVALID_PAYLOAD, message: "Mixed batch with >= 1n NCB must expect NCB." });
            }
          }
        } else if (src.length > 0 && typeof entry.amountMicroPi === "string" && UNSIGNED_INT_RE.test(entry.amountMicroPi)) {
          const expectsPromoReject =
            entry.expectedVerdict === "REJECT_PROMOTION_ATTEMPT" &&
            entry.expectedError === "ERR_DIODE_IRREVERSIBLE_PROMOTION";
          try {
            const res = translateEcosystemPayload(profile, JSON.stringify({
              batchId: entryId,
              aiDirectSigning: false,
              legs: [{
                legId: entryId,
                balanceType: src,
                ...(tgt ? { targetBalanceType: tgt } : {}),
                amountMicroPi: entry.amountMicroPi,
                hopType: entry.crossedExternalExchange === true ? "EXTERNAL_EXCHANGE" : "INTERNAL_MERCHANT",
              }],
            }), { epoch: 18 });
            if (res.finalBatchClass === "NCB") sawNcb = true;
            const leg = res.legs[0];
            if (expectsPromoReject) {
              if (!leg?.promotedBlocked || leg.errorCode !== "ERR_DIODE_IRREVERSIBLE_PROMOTION") {
                errors.push({ fileName: fixture.fileName, entryId, code: "ERR_DIODE_IRREVERSIBLE_PROMOTION", message: "Expected diode to block promotion attempt." });
              }
            } else if (leg?.promotedBlocked) {
              errors.push({ fileName: fixture.fileName, entryId, code: "ERR_DIODE_IRREVERSIBLE_PROMOTION", message: res.errorMessage ?? "Promotion attempt blocked." });
            }
          } catch (err) {
            errors.push({
              fileName: fixture.fileName,
              entryId,
              code: err instanceof OrionParityError ? err.code : ERR_BRIDGE_INVALID_PAYLOAD,
              message: err instanceof Error ? err.message : String(err),
            });
          }
        }
      });
    }

    if (Array.isArray(doc.snapshots)) {
      doc.snapshots.forEach((rawSnap, idx) => {
        count += 1;
        if (rawSnap === null || typeof rawSnap !== "object" || Array.isArray(rawSnap)) {
          errors.push({ fileName: fixture.fileName, entryId: `SNAP-${idx + 1}`, code: ERR_BRIDGE_INVALID_PAYLOAD, message: "Snapshot must be an object." });
          return;
        }
        const snap = rawSnap as Record<string, unknown>;
        const snapId = String(snap.id ?? `SNAP-${idx + 1}`);
        if (isDomesticFiatRail(snap.railFormat) && snap.cryptoLedgerDecoupled !== true) {
          errors.push({ fileName: fixture.fileName, entryId: snapId, code: ERR_CONTRIB_RAIL_MIX, message: `Domestic rail ${String(snap.railFormat)} must remain decoupled.` });
        }
        if (typeof snap.reserveCoverageBps === "string" && UNSIGNED_INT_RE.test(snap.reserveCoverageBps)) {
          const cov = BigInt(snap.reserveCoverageBps);
          const expected = cov < MIN_RESERVE_BPS ? "CIRCUIT_BREAKER_OPEN" : "OPEN";
          if (snap.expectedGateState !== undefined && snap.expectedGateState !== expected) {
            errors.push({ fileName: fixture.fileName, entryId: snapId, code: ERR_BRIDGE_INVALID_PAYLOAD, message: `Expected gate ${expected}, got ${String(snap.expectedGateState)}.` });
          }
        } else {
          errors.push({ fileName: fixture.fileName, entryId: snapId, code: ERR_CONTRIB_MALFORMED_DECIMAL, message: "Snapshot reserveCoverageBps must be an unsigned integer string." });
        }
      });
    }

    if (Array.isArray(doc.records)) {
      const fm = doc.fieldMap && typeof doc.fieldMap === "object" && !Array.isArray(doc.fieldMap) ? (doc.fieldMap as Record<string, unknown>) : null;
      const amountField = typeof fm?.amountField === "string" ? fm.amountField : null;
      const hopField = typeof fm?.exchangeHopField === "string" ? fm.exchangeHopField : null;
      doc.records.forEach((rawRec, idx) => {
        count += 1;
        if (rawRec === null || typeof rawRec !== "object" || Array.isArray(rawRec)) {
          errors.push({ fileName: fixture.fileName, entryId: `REC-${idx + 1}`, code: ERR_BRIDGE_INVALID_PAYLOAD, message: "Record must be an object." });
          return;
        }
        const rec = rawRec as Record<string, unknown>;
        const recId = String(rec.id ?? `REC-${idx + 1}`);
        if (amountField && typeof rec[amountField] === "string" && UNSIGNED_INT_RE.test(String(rec[amountField]))) {
          totalAmount += BigInt(String(rec[amountField]));
        } else {
          errors.push({ fileName: fixture.fileName, entryId: recId, code: ERR_CONTRIB_MALFORMED_DECIMAL, message: `Mapped amount field "${String(amountField ?? "")}" missing or malformed.` });
        }
        if (hopField && typeof rec[hopField] === "boolean") {
          if (rec[hopField] === true) sawNcb = true;
        } else {
          errors.push({ fileName: fixture.fileName, entryId: recId, code: ERR_BRIDGE_INVALID_PAYLOAD, message: `Mapped exchange hop field "${String(hopField ?? "")}" must be boolean.` });
        }
      });
    }

    const finalClass: ProvenanceClass = sawNcb ? "NCB" : "CB";
    return {
      fileName: fixture.fileName,
      profile,
      batchId,
      passed: errors.length === 0,
      legCount: count,
      finalBatchClass: errors.length === 0 ? finalClass : null,
      finalDiodeState: errors.length === 0 ? (finalClass === "NCB" ? "TAINTED_EXCHANGE" : "LOCKED_INTERNAL") : null,
      mixedBatchTaintTriggered: sawMixed,
      totalAmountMicroPi: totalAmount.toString(10),
      rawPayloadSha256,
      contentDigestSha256: errors.length === 0 ? sha256Hex(canonicalJsonStringify({ fileName: fixture.fileName, profile, finalClass, totalAmount: totalAmount.toString(10), rawPayloadSha256 })) : null,
      errors,
    };
  }

  rawLegs.forEach((rawLeg, idx) => {
    if (rawLeg === null || typeof rawLeg !== "object" || Array.isArray(rawLeg)) {
      errors.push({
        fileName: fixture.fileName,
        entryId: `LEG-${idx + 1}`,
        code: ERR_BRIDGE_INVALID_PAYLOAD,
        message: `Leg #${idx + 1} must be a JSON object.`,
      });
      return;
    }
    const item = rawLeg as Record<string, unknown>;
    const entryId = String(item.legId ?? item.id ?? `LEG-${idx + 1}`);
    errors.push(...validateFixtureEntry(fixture.fileName, item, entryId));
  });

  if (errors.length > 0) {
    return {
      fileName: fixture.fileName,
      profile,
      batchId,
      passed: false,
      legCount: rawLegs.length,
      finalBatchClass: null,
      finalDiodeState: null,
      mixedBatchTaintTriggered: false,
      totalAmountMicroPi: "0",
      rawPayloadSha256,
      contentDigestSha256: null,
      errors,
    };
  }

  try {
    const translation = translateEcosystemPayload(profile, fixture.rawJson, { epoch: 18 });
    const legErrors: ContributorFixtureError[] = [];

    for (const leg of translation.legs) {
      if (leg.promotedBlocked || leg.errorCode) {
        legErrors.push({
          fileName: fixture.fileName,
          entryId: leg.legId,
          code: leg.errorCode ?? ERR_BRIDGE_INVALID_PAYLOAD,
          message: translation.errorMessage ?? `Leg "${leg.legId}" failed bridge diode check.`,
        });
      }
    }

    if (!translation.ok && legErrors.length === 0) {
      legErrors.push({
        fileName: fixture.fileName,
        entryId: batchId,
        code: translation.errorCode ?? ERR_BRIDGE_INVALID_PAYLOAD,
        message: translation.errorMessage ?? "Bridge translation returned ok=false.",
      });
    }

    return {
      fileName: fixture.fileName,
      profile,
      batchId: translation.batchId,
      passed: translation.ok && legErrors.length === 0,
      legCount: translation.legCount,
      finalBatchClass: translation.finalBatchClass,
      finalDiodeState: translation.finalDiodeState,
      mixedBatchTaintTriggered: translation.mixedBatchTaintTriggered,
      totalAmountMicroPi: translation.totalAmountMicroPi,
      rawPayloadSha256,
      contentDigestSha256: translation.contentDigestSha256,
      errors: legErrors,
    };
  } catch (err) {
    const code = err instanceof OrionParityError ? err.code : ERR_BRIDGE_INVALID_PAYLOAD;
    const message = err instanceof Error ? err.message : String(err);
    return {
      fileName: fixture.fileName,
      profile,
      batchId,
      passed: false,
      legCount: rawLegs.length,
      finalBatchClass: null,
      finalDiodeState: null,
      mixedBatchTaintTriggered: false,
      totalAmountMicroPi: "0",
      rawPayloadSha256,
      contentDigestSha256: null,
      errors: [{ fileName: fixture.fileName, entryId: batchId, code, message }],
    };
  }
}

export function runContributorHarness(
  fixtures: ReadonlyArray<ContributorFixtureInput>
): ContributorVerificationReportV18 {
  const sortedFixtures = [...fixtures].sort((a, b) =>
    a.fileName < b.fileName ? -1 : a.fileName > b.fileName ? 1 : 0
  );
  const results = sortedFixtures.map((fixture) => verifyContributorFixture(fixture));
  const fixturesPassed = results.filter((r) => r.passed).length;
  const fixturesFailed = results.length - fixturesPassed;

  const conformance = runConformanceSuite("EXCHANGE_DEPOSIT_GATEWAY");
  const constantsLocked =
    EXECUTION_MODE === "SIMULATION / SANDBOX" &&
    AI_DIRECT_SIGNING === false &&
    MICRO_SCALE === 1_000_000n &&
    PEG_USD_MICRO === 314_159_000_000n &&
    DEFAULT_USD_IDR_RATE === 16_000n &&
    MIN_RESERVE_BPS === 10_000n;

  const overallStatus: "PASS" | "FAIL" =
    results.length > 0 &&
    fixturesFailed === 0 &&
    conformance.overallStatus === "CONFORMANT" &&
    constantsLocked
      ? "PASS"
      : "FAIL";

  const body = {
    schema: CONTRIBUTOR_HARNESS_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    fixturesChecked: results.length,
    fixturesPassed,
    fixturesFailed,
    conformanceStatus: conformance.overallStatus,
    conformancePassedVectors: conformance.passedVectors,
    conformanceTotalVectors: conformance.totalVectors,
    conformanceDigestSha256: conformance.contentDigestSha256,
    overallStatus,
    results,
  };

  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}

export function buildPrChecklistMarkdown(
  report: ContributorVerificationReportV18
): string {
  const lines = [
    "### ORION-PARITY Contributor Verification Checklist (V18.0)",
    `- [${report.overallStatus === "PASS" ? "x" : " "}] Overall Status: \`${report.overallStatus}\``,
    `- [x] Execution Mode: \`${report.mode}\``,
    `- [x] AI Direct Signing Locked: \`${String(report.aiDirectSigning)}\``,
    `- [${report.fixturesFailed === 0 ? "x" : " "}] Fixtures Verified: \`${String(report.fixturesPassed)}/${String(report.fixturesChecked)}\` passed`,
    `- [${report.conformanceStatus === "CONFORMANT" ? "x" : " "}] Conformance Suite: \`${report.conformanceStatus}\` (${String(report.conformancePassedVectors)}/${String(report.conformanceTotalVectors)})`,
    `- [x] Canonical Constants: \`PEG_USD_MICRO = 314159000000\`, \`MIN_RESERVE_BPS = 10000\`, \`DEFAULT_USD_IDR_RATE = 16000\``,
    `- [x] Report SHA-256: \`${report.contentDigestSha256}\``,
    "",
    "| Fixture | Profile | Status | Class | Diode State | Total (μPI) |",
    "| --- | --- | --- | --- | --- | --- |",
    ...report.results.map(
      (r) =>
        `| \`${r.fileName}\` | \`${r.profile}\` | ${r.passed ? "PASS" : "FAIL"} | \`${r.finalBatchClass ?? "ERR"}\` | \`${r.finalDiodeState ?? "ERR"}\` | \`${r.totalAmountMicroPi}\` |`
    ),
  ];
  return lines.join("\n");
}
