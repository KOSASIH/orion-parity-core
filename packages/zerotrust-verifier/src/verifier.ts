/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V13.0 Zero-Trust Offline Bundle Auditor (op-zerotrust-report/13.0).
 * Zero network calls. Inspects raw exported JSON bytes across V1.0–V13.0 for:
 *   1. Valid JSON object structure
 *   2. Strict aiDirectSigning === false recursively across entire payload
 *   3. Zero IEEE-754 float literals or raw JSON numbers in monetary fields
 *   4. Recognized schema header and EXECUTION_MODE = "SIMULATION / SANDBOX"
 *   5. Irreversible CB -> NCB taint monotonicity
 *   6. Reserve coverage >= 10_000n bps gate enforcement
 *   7. >= 3 human/hardware quorum and decoupled BI-FAST / QRIS rails
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  MIN_RESERVE_BPS,
  sha256Hex,
} from "../../shared/src/index.ts";

export const ZEROTRUST_SCHEMA = "op-zerotrust-report/13.0" as const;

export interface ZeroTrustCheckResult {
  readonly checkId: string;
  readonly title: string;
  readonly passed: boolean;
  readonly detail: string;
}

export interface ZeroTrustAuditReportV13 {
  readonly schema: typeof ZEROTRUST_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly networkRequestsMade: 0;
  readonly rawInputSha256: string;
  readonly detectedSchema: string | null;
  readonly overallPassed: boolean;
  readonly passedCount: number;
  readonly totalChecks: number;
  readonly checks: ReadonlyArray<ZeroTrustCheckResult>;
  readonly contentDigestSha256: string;
}

const KNOWN_SCHEMAS = new Set<string>([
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
  "op-dataset-import/10.0",
  "orion-unified-export/10.0",
  "op-ecosystem/11.0",
  "op-bridge-translation/11.0",
  "op-passport/12.0",
  "op-merchant-catalog/12.0",
  "op-spec-portal/12.0",
  "op-attest-v13/13.0",
  "op-transcript-replay/13.0",
  "op-zerotrust-report/13.0",
]);

const MONETARY_KEY_RE =
  /(MicroPi|UsdMicro|IdrMicro|reserveCoverageBps|unitPriceMicroPi|amountMicroPi|cbBalanceMicroPi|ncbBalanceMicroPi|verifiedReservesUsdMicro|circulatingCbLiabilitiesUsdMicro|pegUsdMicro)$/i;

function scanRecursive(
  node: unknown,
  path: string,
  findings: {
    aiViolations: string[];
    floatViolations: string[];
    taintViolations: string[];
    reserveViolations: string[];
    quorumViolations: string[];
    railViolations: string[];
  }
): void {
  if (node === null || node === undefined) return;
  if (Array.isArray(node)) {
    node.forEach((item, idx) => scanRecursive(item, `${path}[${String(idx)}]`, findings));
    return;
  }
  if (typeof node !== "object") return;

  const obj = node as Record<string, unknown>;

  // Taint monotonicity check on each object node
  const diodeState =
    typeof obj.diodeState === "string"
      ? obj.diodeState
      : typeof obj.finalDiodeState === "string"
        ? obj.finalDiodeState
        : null;
  const provClass =
    typeof obj.provenanceClass === "string"
      ? obj.provenanceClass
      : typeof obj.finalBatchClass === "string"
        ? obj.finalBatchClass
        : null;
  if (diodeState === "TAINTED_EXCHANGE" && provClass === "CB") {
    findings.taintViolations.push(
      `${path}: TAINTED_EXCHANGE cannot carry provenanceClass=CB.`
    );
  }
  if (obj.fromClass === "NCB" && obj.toClass === "CB") {
    findings.taintViolations.push(`${path}: Forbidden NCB -> CB promotion transition.`);
  }

  // Reserve gate check
  if (typeof obj.reserveCoverageBps === "string" && /^(0|[1-9][0-9]*)$/.test(obj.reserveCoverageBps)) {
    const bps = BigInt(obj.reserveCoverageBps);
    if (bps < MIN_RESERVE_BPS) {
      if (obj.fiatCheckoutAllowed === true) {
        findings.reserveViolations.push(
          `${path}: fiatCheckoutAllowed=true while reserveCoverageBps=${bps.toString(10)} < 10000.`
        );
      }
      if (obj.circuitBreakerState === "CLOSED") {
        findings.reserveViolations.push(
          `${path}: circuitBreakerState=CLOSED while reserveCoverageBps=${bps.toString(10)} < 10000.`
        );
      }
      if (obj.domesticRailStatus === "SIMULATED_QUOTE_DECOUPLED") {
        findings.reserveViolations.push(
          `${path}: domesticRailStatus allowed while reserveCoverageBps=${bps.toString(10)} < 10000.`
        );
      }
    }
  }

  // Quorum check
  if (typeof obj.requiredQuorum === "number" && typeof obj.approvedCount === "number") {
    if (obj.approvedCount < obj.requiredQuorum || obj.requiredQuorum < 3) {
      findings.quorumViolations.push(
        `${path}: approvedCount=${String(obj.approvedCount)} below requiredQuorum=${String(obj.requiredQuorum)}.`
      );
    }
  }

  // Decoupled rails check
  if (Array.isArray(obj.domesticRailsDecoupled)) {
    const rails = obj.domesticRailsDecoupled;
    if (!rails.includes("BI-FAST") || !rails.includes("QRIS")) {
      findings.railViolations.push(
        `${path}: domesticRailsDecoupled must include both BI-FAST and QRIS.`
      );
    }
  }

  // Per-property checks
  for (const [key, val] of Object.entries(obj)) {
    const childPath = `${path}.${key}`;

    if (
      (key === "aiDirectSigning" || key === "ai_direct_signing") &&
      val !== false
    ) {
      findings.aiViolations.push(
        `${childPath}=${JSON.stringify(val)} (must be strictly false).`
      );
    }

    if (typeof val === "number") {
      if (!Number.isInteger(val)) {
        findings.floatViolations.push(
          `${childPath}=${String(val)} (IEEE-754 non-integer float literal forbidden).`
        );
      } else if (MONETARY_KEY_RE.test(key)) {
        findings.floatViolations.push(
          `${childPath}=${String(val)} (raw JSON number forbidden in BigInt monetary field).`
        );
      }
    }

    if (typeof val === "string" && MONETARY_KEY_RE.test(key)) {
      if (/^-?[0-9]+\.[0-9]+$/.test(val.trim())) {
        findings.floatViolations.push(
          `${childPath}="${val}" (decimal float string forbidden in integer micro-unit field).`
        );
      }
    }

    scanRecursive(val, childPath, findings);
  }
}

export function auditBundleZeroTrust(rawJson: string): ZeroTrustAuditReportV13 {
  const rawInputSha256 = sha256Hex(rawJson);
  const checks: ZeroTrustCheckResult[] = [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Root JSON value must be an object.");
    }
    checks.push({
      checkId: "ZT-01-JSON-STRUCTURE",
      title: "Offline JSON Object Structure",
      passed: true,
      detail: "Parsed cleanly with zero network requests.",
    });
  } catch (err) {
    checks.push({
      checkId: "ZT-01-JSON-STRUCTURE",
      title: "Offline JSON Object Structure",
      passed: false,
      detail: err instanceof Error ? err.message : "Invalid JSON payload.",
    });
    const body = {
      schema: ZEROTRUST_SCHEMA,
      mode: EXECUTION_MODE,
      aiDirectSigning: AI_DIRECT_SIGNING,
      networkRequestsMade: 0 as const,
      rawInputSha256,
      detectedSchema: null,
      overallPassed: false,
      passedCount: 0,
      totalChecks: 1,
      checks,
    };
    return {
      ...body,
      contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
    };
  }

  const root = parsed as Record<string, unknown>;
  const detectedSchema = typeof root.schema === "string" ? root.schema : null;
  const schemaOk =
    detectedSchema !== null &&
    KNOWN_SCHEMAS.has(detectedSchema) &&
    (root.mode === undefined || root.mode === EXECUTION_MODE);

  const findings = {
    aiViolations: [] as string[],
    floatViolations: [] as string[],
    taintViolations: [] as string[],
    reserveViolations: [] as string[],
    quorumViolations: [] as string[],
    railViolations: [] as string[],
  };
  scanRecursive(root, "$", findings);

  checks.push({
    checkId: "ZT-02-AI-DIRECT-SIGNING",
    title: "AI_DIRECT_SIGNING Strictly False",
    passed: findings.aiViolations.length === 0,
    detail:
      findings.aiViolations.length === 0
        ? "Zero forbidden aiDirectSigning values found."
        : findings.aiViolations.join(" | "),
  });

  checks.push({
    checkId: "ZT-03-BIGINT-NO-FLOAT",
    title: "Integer BigInt / Zero IEEE-754 Float Literals",
    passed: findings.floatViolations.length === 0,
    detail:
      findings.floatViolations.length === 0
        ? "Zero floating-point literals or unquoted monetary numbers found."
        : findings.floatViolations.join(" | "),
  });

  checks.push({
    checkId: "ZT-04-SCHEMA-AND-MODE",
    title: "Schema Header & SANDBOX Mode",
    passed: schemaOk,
    detail: schemaOk
      ? `Recognized schema "${String(detectedSchema)}" with SIMULATION / SANDBOX mode.`
      : `Unrecognized schema "${String(detectedSchema)}" or invalid execution mode "${String(root.mode)}".`,
  });

  checks.push({
    checkId: "ZT-05-TAINT-MONOTONICITY",
    title: "Irreversible CB -> NCB Taint Proof",
    passed: findings.taintViolations.length === 0,
    detail:
      findings.taintViolations.length === 0
        ? "No TAINTED_EXCHANGE reversion or NCB -> CB promotion detected."
        : findings.taintViolations.join(" | "),
  });

  checks.push({
    checkId: "ZT-06-RESERVE-GATE",
    title: "Proof-of-Reserve >= 10,000 bps Gate",
    passed: findings.reserveViolations.length === 0,
    detail:
      findings.reserveViolations.length === 0
        ? "Reserve circuit-breaker enforcement verified."
        : findings.reserveViolations.join(" | "),
  });

  checks.push({
    checkId: "ZT-07-QUORUM-AND-RAILS",
    title: "3-of-5 Quorum & Decoupled BI-FAST / QRIS",
    passed:
      findings.quorumViolations.length === 0 &&
      findings.railViolations.length === 0,
    detail:
      findings.quorumViolations.length === 0 &&
      findings.railViolations.length === 0
        ? "Quorum thresholds and domestic rail separation verified."
        : [...findings.quorumViolations, ...findings.railViolations].join(" | "),
  });

  const passedCount = checks.filter((c) => c.passed).length;
  const body = {
    schema: ZEROTRUST_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    networkRequestsMade: 0 as const,
    rawInputSha256,
    detectedSchema,
    overallPassed: passedCount === checks.length,
    passedCount,
    totalChecks: checks.length,
    checks,
  };

  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}
