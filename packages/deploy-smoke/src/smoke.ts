/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V18.0 Public Deployment Smoke Verifier & Header/Provenance Integrity Auditor
 * (op-deploy-smoke/18.0). Pure TypeScript core — zero Node-only imports so the
 * exact same engine runs in CI CLI (`--local-dist` / `--url=...`) and in the
 * browser Command Center.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  sha256Hex,
} from "../../shared/src/index.ts";

export const DEPLOY_SMOKE_SCHEMA = "op-deploy-smoke/18.0" as const;
export const DEFAULT_DEPLOY_TARGET_URL = "https://orion-parity-core.vercel.app" as const;

export const REQUIRED_BOUNDARY_MARKERS: ReadonlyArray<string> = [
  "ORION-PARITY Command Center",
  "SIMULATION / SANDBOX",
  "AI_DIRECT_SIGNING",
] as const;

export const ERR_DEPLOY_MARKER_MISSING = "ERR_DEPLOY_MARKER_MISSING" as const;
export const ERR_DEPLOY_SECRET_LEAK = "ERR_DEPLOY_SECRET_LEAK" as const;
export const ERR_DEPLOY_FLOAT_LEAK = "ERR_DEPLOY_FLOAT_LEAK" as const;
export const ERR_DEPLOY_HEADER_MISSING = "ERR_DEPLOY_HEADER_MISSING" as const;
export const ERR_DEPLOY_UNAVAILABLE = "ERR_DEPLOY_UNAVAILABLE" as const;
export const ERR_DEPLOY_AI_SIGNING_FORBIDDEN = "ERR_DEPLOY_AI_SIGNING_FORBIDDEN" as const;

export type DeploySourceLabel =
  | "LIVE_PUBLIC_API"
  | "USER_IMPORTED_FILE"
  | "SANDBOX_DETERMINISTIC"
  | "UNAVAILABLE";

export type DeployTargetKind = "LOCAL_DIST" | "LIVE_URL" | "BROWSER_RUNTIME";

export type SecurityHeaderStatus =
  | "PASS"
  | "WARN"
  | "FAIL"
  | "UNAVAILABLE"
  | "LOCAL_DIST_NA";

export type DeployFindingCode =
  | typeof ERR_DEPLOY_MARKER_MISSING
  | typeof ERR_DEPLOY_SECRET_LEAK
  | typeof ERR_DEPLOY_FLOAT_LEAK
  | typeof ERR_DEPLOY_HEADER_MISSING
  | typeof ERR_DEPLOY_UNAVAILABLE
  | typeof ERR_DEPLOY_AI_SIGNING_FORBIDDEN;

export interface DeployAssetInput {
  readonly path: string;
  readonly content: string;
}

export interface DeployMarkerResult {
  readonly marker: string;
  readonly present: boolean;
}

export interface SecurityHeaderCheck {
  readonly header: string;
  readonly status: SecurityHeaderStatus;
  readonly observed: string;
}

export interface DeploySmokeFinding {
  readonly code: DeployFindingCode;
  readonly target: string;
  readonly detail: string;
}

export interface DeployContributorSummary {
  readonly fixturesChecked: number;
  readonly fixturesPassed: number;
  readonly fixturesFailed: number;
  readonly conformanceStatus: "CONFORMANT" | "NON_CONFORMANT";
  readonly digestSha256: string;
}

export interface DeploySmokeReportV18 {
  readonly schema: typeof DEPLOY_SMOKE_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly sourceLabel: DeploySourceLabel;
  readonly target: string;
  readonly targetKind: DeployTargetKind;
  readonly reachable: boolean;
  readonly httpStatus?: number;
  readonly fetchError?: string;
  readonly markersChecked: ReadonlyArray<DeployMarkerResult>;
  readonly securityHeaders: ReadonlyArray<SecurityHeaderCheck>;
  readonly secretScanFindings: ReadonlyArray<string>;
  readonly floatScanFindings: ReadonlyArray<string>;
  readonly assetsScanned: number;
  readonly overallStatus: "PASS" | "FAIL" | "UNAVAILABLE";
  readonly findings: ReadonlyArray<DeploySmokeFinding>;
  readonly contributorSummary?: DeployContributorSummary;
  readonly contentDigestSha256: string;
}

// Build scan patterns dynamically so this file itself never contains static secret or float call tokens.
const SECRET_RULES: ReadonlyArray<{ readonly name: string; readonly regex: RegExp }> = [
  {
    name: "PEM_PRIVATE_KEY",
    regex: new RegExp(["-----BEGIN [A-Z0-9 ]*", "PRIVATE KEY-----"].join("")),
  },
  {
    name: "GITHUB_CLASSIC_TOKEN",
    regex: new RegExp(["\\b(?:gh", "p|gh", "o|gh", "u|gh", "s|gh", "r)_[A-Za-z0-9]{20,}\\b"].join("")),
  },
  {
    name: "GITHUB_FINE_TOKEN",
    regex: new RegExp(["\\bgithub", "_pat_[A-Za-z0-9_]{20,}\\b"].join("")),
  },
  {
    name: "AWS_ACCESS_KEY",
    regex: new RegExp(["\\bAK", "IA[0-9A-Z]{16}\\b"].join("")),
  },
  {
    name: "GOOGLE_API_KEY",
    regex: new RegExp(["\\bAI", "za[0-9A-Za-z\\-_]{35}\\b"].join("")),
  },
  {
    name: "OPENAI_STYLE_KEY",
    regex: new RegExp(["\\bs", "k-[A-Za-z0-9]{20,}\\b"].join("")),
  },
];

const ENV_FILE_LEAK_REGEX = new RegExp(["(^|[\\\\/])", "\\.env", "(?!\\.example)(\\.[A-Za-z0-9_-]+)?$"].join(""));

const FLOAT_CALL_RULES: ReadonlyArray<{ readonly label: string; readonly regex: RegExp }> = [
  {
    label: ["parse", "Float"].join(""),
    regex: new RegExp(`\\b${["parse", "Float"].join("")}\\s*\\(`),
  },
  {
    label: ["Math.", "round"].join(""),
    regex: new RegExp(`\\b${["Math\\.", "round"].join("")}\\s*\\(`),
  },
];

function lookupHeader(
  headers: Readonly<Record<string, string>> | undefined,
  headerName: string
): string | undefined {
  if (!headers) return undefined;
  const target = headerName.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      return v;
    }
  }
  return undefined;
}

export function scanAssetsForSecrets(
  assets: ReadonlyArray<DeployAssetInput>
): string[] {
  const hits: string[] = [];
  for (const asset of assets) {
    if (ENV_FILE_LEAK_REGEX.test(asset.path)) {
      hits.push(`${asset.path}: DISALLOWED_ENV_ASSET`);
    }
    for (const rule of SECRET_RULES) {
      if (rule.regex.test(asset.content)) {
        hits.push(`${asset.path}: ${rule.name}`);
      }
    }
  }
  return hits;
}

export function scanAssetsForFloatCalls(
  assets: ReadonlyArray<DeployAssetInput>
): string[] {
  const hits: string[] = [];
  for (const asset of assets) {
    for (const rule of FLOAT_CALL_RULES) {
      if (rule.regex.test(asset.content)) {
        hits.push(`${asset.path}: ${rule.label}(...)`);
      }
    }
  }
  return hits;
}

export function evaluateSecurityHeaders(
  headers: Readonly<Record<string, string>> | undefined,
  options: { readonly strict: boolean; readonly unavailable?: boolean; readonly localDistNoHeaderConfig?: boolean }
): SecurityHeaderCheck[] {
  if (options.unavailable) {
    return [
      { header: "X-Content-Type-Options", status: "UNAVAILABLE", observed: "UNAVAILABLE" },
      { header: "Referrer-Policy", status: "UNAVAILABLE", observed: "UNAVAILABLE" },
      { header: "X-Frame-Options / CSP frame-ancestors", status: "UNAVAILABLE", observed: "UNAVAILABLE" },
    ];
  }

  if (options.localDistNoHeaderConfig) {
    return [
      {
        header: "X-Content-Type-Options",
        status: "LOCAL_DIST_NA",
        observed: "LOCAL_DIST (no HTTP header config file)",
      },
      {
        header: "Referrer-Policy",
        status: "LOCAL_DIST_NA",
        observed: "LOCAL_DIST (no HTTP header config file)",
      },
      {
        header: "X-Frame-Options / CSP frame-ancestors",
        status: "LOCAL_DIST_NA",
        observed: "LOCAL_DIST (no HTTP header config file)",
      },
    ];
  }

  const xcto = lookupHeader(headers, "x-content-type-options");
  const refPolicy = lookupHeader(headers, "referrer-policy");
  const xfo = lookupHeader(headers, "x-frame-options");
  const csp = lookupHeader(headers, "content-security-policy");
  const hasFrameAncestors = typeof csp === "string" && /frame-ancestors\s+/i.test(csp);
  const missingStatus: SecurityHeaderStatus = options.strict ? "FAIL" : "WARN";

  return [
    {
      header: "X-Content-Type-Options",
      status: typeof xcto === "string" && xcto.toLowerCase().includes("nosniff")
        ? "PASS"
        : missingStatus,
      observed: xcto ?? "(missing)",
    },
    {
      header: "Referrer-Policy",
      status: typeof refPolicy === "string" && refPolicy.trim().length > 0
        ? "PASS"
        : missingStatus,
      observed: refPolicy ?? "(missing)",
    },
    {
      header: "X-Frame-Options / CSP frame-ancestors",
      status: (typeof xfo === "string" && xfo.trim().length > 0) || hasFrameAncestors
        ? "PASS"
        : missingStatus,
      observed: xfo
        ? `X-Frame-Options: ${xfo}`
        : hasFrameAncestors
          ? "CSP frame-ancestors present"
          : "(missing)",
    },
  ];
}

export function evaluateDeploySmoke(input: {
  readonly target: string;
  readonly targetKind: DeployTargetKind;
  readonly sourceLabel: DeploySourceLabel;
  readonly assets: ReadonlyArray<DeployAssetInput>;
  readonly headers?: Readonly<Record<string, string>>;
  readonly strictHeaders?: boolean;
  readonly httpStatus?: number | null;
  readonly fetchError?: string | null;
  readonly reachable?: boolean;
  readonly contributorSummary?: DeployContributorSummary;
  readonly injectedAiDirectSigning?: boolean;
}): DeploySmokeReportV18 {
  const reachable = input.reachable ?? true;
  const httpStatus = input.httpStatus ?? null;
  const fetchError = input.fetchError ?? null;
  const findings: DeploySmokeFinding[] = [];

  if (input.injectedAiDirectSigning === true) {
    findings.push({
      code: ERR_DEPLOY_AI_SIGNING_FORBIDDEN,
      target: input.target,
      detail: "AI direct signing cannot be enabled in deployment smoke verification.",
    });
  }

  if (!reachable) {
    findings.push({
      code: ERR_DEPLOY_UNAVAILABLE,
      target: input.target,
      detail: fetchError ?? "Target endpoint is unreachable or blocked by CORS/network policy.",
    });
    const body = {
      schema: DEPLOY_SMOKE_SCHEMA,
      mode: EXECUTION_MODE,
      aiDirectSigning: AI_DIRECT_SIGNING,
      sourceLabel: "UNAVAILABLE" as const,
      target: input.target,
      targetKind: input.targetKind,
      reachable: false,
      ...(httpStatus !== null ? { httpStatus } : {}),
      fetchError: fetchError ?? "UNAVAILABLE",
      markersChecked: REQUIRED_BOUNDARY_MARKERS.map((marker) => ({ marker, present: false })),
      securityHeaders: evaluateSecurityHeaders(undefined, { strict: true, unavailable: true }),
      secretScanFindings: [],
      floatScanFindings: [],
      assetsScanned: 0,
      overallStatus: "UNAVAILABLE" as const,
      findings,
      ...(input.contributorSummary ? { contributorSummary: input.contributorSummary } : {}),
    };
    return {
      ...body,
      contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
    };
  }

  const combinedCorpus = input.assets.map((a) => a.content).join("\n");
  const markersChecked: DeployMarkerResult[] = REQUIRED_BOUNDARY_MARKERS.map((marker) => {
    const present = combinedCorpus.includes(marker);
    if (!present) {
      findings.push({
        code: ERR_DEPLOY_MARKER_MISSING,
        target: input.target,
        detail: `Required boundary marker missing from client bundle: "${marker}".`,
      });
    }
    return { marker, present };
  });

  const secretScanFindings = scanAssetsForSecrets(input.assets);
  for (const hit of secretScanFindings) {
    findings.push({
      code: ERR_DEPLOY_SECRET_LEAK,
      target: hit.split(":")[0] ?? input.target,
      detail: `Potential secret or disallowed .env artifact detected: ${hit}`,
    });
  }

  const floatScanFindings = scanAssetsForFloatCalls(input.assets);
  for (const hit of floatScanFindings) {
    findings.push({
      code: ERR_DEPLOY_FLOAT_LEAK,
      target: hit.split(":")[0] ?? input.target,
      detail: `Forbidden floating-point call token detected in emitted asset: ${hit}`,
    });
  }

  const localDistNoHeaderConfig =
    input.targetKind === "LOCAL_DIST" && input.headers === undefined;
  const securityHeaders = evaluateSecurityHeaders(input.headers, {
    strict: Boolean(input.strictHeaders),
    localDistNoHeaderConfig,
  });

  for (const h of securityHeaders) {
    if (h.status === "FAIL") {
      findings.push({
        code: ERR_DEPLOY_HEADER_MISSING,
        target: input.target,
        detail: `Missing or weak baseline security header "${h.header}" (observed: ${h.observed}).`,
      });
    }
  }

  const overallStatus: "PASS" | "FAIL" = findings.length === 0 ? "PASS" : "FAIL";

  const body = {
    schema: DEPLOY_SMOKE_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    sourceLabel: input.sourceLabel,
    target: input.target,
    targetKind: input.targetKind,
    reachable: true,
    ...(httpStatus !== null ? { httpStatus } : {}),
    ...(fetchError !== null ? { fetchError } : {}),
    markersChecked,
    securityHeaders,
    secretScanFindings,
    floatScanFindings,
    assetsScanned: input.assets.length,
    overallStatus,
    findings,
    ...(input.contributorSummary ? { contributorSummary: input.contributorSummary } : {}),
  };

  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}

export async function runLiveUrlDeploySmoke(
  targetUrl: string = DEFAULT_DEPLOY_TARGET_URL
): Promise<DeploySmokeReportV18> {
  try {
    const response = await fetch(targetUrl, {
      method: "GET",
      headers: { Accept: "text/html,*/*" },
    });
    const html = await response.text();
    const headerMap: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      headerMap[key] = value;
    });
    return evaluateDeploySmoke({
      target: targetUrl,
      targetKind: "LIVE_URL",
      sourceLabel: "LIVE_PUBLIC_API",
      assets: [{ path: targetUrl, content: html }],
      headers: headerMap,
      strictHeaders: true,
      httpStatus: response.status,
      fetchError: response.ok ? null : `HTTP ${String(response.status)} ${response.statusText}`,
      reachable: response.ok,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return evaluateDeploySmoke({
      target: targetUrl,
      targetKind: "LIVE_URL",
      sourceLabel: "UNAVAILABLE",
      assets: [],
      reachable: false,
      httpStatus: null,
      fetchError: message || "Network or CORS failure while fetching live URL.",
    });
  }
}
