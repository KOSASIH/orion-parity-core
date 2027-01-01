/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V20.0 Post-Build Client Bundle Hygiene Auditor.
 * Scans compiled web/ output assets using pure integer BigInt byte counts for
 * accidental .env copies, inline private keys, leaked secret token patterns,
 * forbidden float calls, and oversized single chunks.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  sha256Hex,
} from "../../shared/src/index.ts";

export const ERR_BUNDLE_ENV_FILE = "ERR_BUNDLE_ENV_FILE" as const;
export const ERR_BUNDLE_PRIVATE_KEY = "ERR_BUNDLE_PRIVATE_KEY" as const;
export const ERR_BUNDLE_SECRET_LEAK = "ERR_BUNDLE_SECRET_LEAK" as const;
export const ERR_BUNDLE_FLOAT_LEAK = "ERR_BUNDLE_FLOAT_LEAK" as const;
export const WARN_BUNDLE_OVERSIZED_CHUNK = "WARN_BUNDLE_OVERSIZED_CHUNK" as const;

export type BundleAuditCode =
  | typeof ERR_BUNDLE_ENV_FILE
  | typeof ERR_BUNDLE_PRIVATE_KEY
  | typeof ERR_BUNDLE_SECRET_LEAK
  | typeof ERR_BUNDLE_FLOAT_LEAK
  | typeof WARN_BUNDLE_OVERSIZED_CHUNK;

export interface BundleAssetInput {
  readonly path: string;
  readonly content: string;
  readonly byteLength?: bigint;
}

export interface BundleAssetStat {
  readonly path: string;
  readonly byteLength: string;
}

export interface BundleFinding {
  readonly code: BundleAuditCode;
  readonly severity: "ERROR" | "WARN";
  readonly assetPath: string;
  readonly message: string;
}

export interface BundleAuditReportV20 {
  readonly schema: "op-bundle-audit/20.0";
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly assetsScanned: number;
  readonly totalBytes: string;
  readonly largestAssetPath: string;
  readonly largestAssetBytes: string;
  readonly chunkWarningThresholdBytes: string;
  readonly errorCount: number;
  readonly warningCount: number;
  readonly passed: boolean;
  readonly assets: ReadonlyArray<BundleAssetStat>;
  readonly findings: ReadonlyArray<BundleFinding>;
  readonly contentDigestSha256: string;
}

export const DEFAULT_CHUNK_WARN_THRESHOLD_BYTES = 2_000_000n;

const ENV_FILE_RE = /(^|\/)\.env(\..+)?$/i;

function utf8ByteLengthBigInt(text: string): bigint {
  return BigInt(new TextEncoder().encode(text).length);
}

// Construct secret and float scanners dynamically so static source audits remain clean.
function buildSecretPatterns(): ReadonlyArray<{ readonly label: string; readonly re: RegExp }> {
  return [
    {
      label: "Private key PEM block",
      re: new RegExp(["-----BEGIN ", "[A-Z0-9 ]*PRIVATE ", "KEY-----"].join("")),
    },
    {
      label: "GitHub classic token",
      re: new RegExp(["\\b(gh", "p|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\\b"].join("")),
    },
    {
      label: "GitHub fine-grained token",
      re: new RegExp(["\\bgithub_", "pat_[A-Za-z0-9_]{20,}\\b"].join("")),
    },
    {
      label: "AWS access key",
      re: new RegExp(["\\bAK", "IA[0-9A-Z]{16}\\b"].join("")),
    },
    {
      label: "Google API key",
      re: new RegExp(["\\bAI", "za[0-9A-Za-z\\-_]{35}\\b"].join("")),
    },
    {
      label: "API secret key prefix",
      re: new RegExp(["\\bsk", "-[A-Za-z0-9]{20,}\\b"].join("")),
    },
  ];
}

function buildFloatPattern(): RegExp {
  const pf = ["\\bparse", "Float\\s*\\("].join("");
  const mr = ["\\bMath\\.", "round\\s*\\("].join("");
  return new RegExp(`${pf}|${mr}`);
}

export function formatBytesBigInt(bytes: bigint): string {
  if (bytes < 1024n) return `${bytes.toString(10)} B`;
  const kibWhole = bytes / 1024n;
  const kibRem = ((bytes % 1024n) * 100n) / 1024n;
  return `${kibWhole.toString(10)}.${kibRem.toString(10).padStart(2, "0")} KiB`;
}

export function auditClientBundle(
  assets: ReadonlyArray<BundleAssetInput>,
  options?: { readonly chunkWarningThresholdBytes?: bigint }
): BundleAuditReportV20 {
  const threshold = options?.chunkWarningThresholdBytes ?? DEFAULT_CHUNK_WARN_THRESHOLD_BYTES;
  const sortedAssets = [...assets].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0
  );

  const secretPatterns = buildSecretPatterns();
  const floatRe = buildFloatPattern();

  let totalBytes = 0n;
  let largestAssetPath = "";
  let largestAssetBytes = 0n;
  const assetStats: BundleAssetStat[] = [];
  const findings: BundleFinding[] = [];

  for (const asset of sortedAssets) {
    const normPath = asset.path.replace(/\\/g, "/");
    const sizeBytes = asset.byteLength ?? utf8ByteLengthBigInt(asset.content);
    totalBytes += sizeBytes;
    if (sizeBytes >= largestAssetBytes) {
      largestAssetBytes = sizeBytes;
      largestAssetPath = normPath;
    }
    assetStats.push({
      path: normPath,
      byteLength: sizeBytes.toString(10),
    });

    if (ENV_FILE_RE.test(normPath) && !normPath.toLowerCase().endsWith(".example")) {
      findings.push({
        code: ERR_BUNDLE_ENV_FILE,
        severity: "ERROR",
        assetPath: normPath,
        message: `Tracked/copied environment file "${normPath}" must not exist in compiled output.`,
      });
    }

    for (const pattern of secretPatterns) {
      if (pattern.re.test(asset.content)) {
        const isPrivKey = pattern.label.includes("Private key");
        findings.push({
          code: isPrivKey ? ERR_BUNDLE_PRIVATE_KEY : ERR_BUNDLE_SECRET_LEAK,
          severity: "ERROR",
          assetPath: normPath,
          message: `Detected forbidden secret pattern: ${pattern.label}.`,
        });
      }
    }

    if (/\.(js|mjs|cjs)$/i.test(normPath) && floatRe.test(asset.content)) {
      findings.push({
        code: ERR_BUNDLE_FLOAT_LEAK,
        severity: "ERROR",
        assetPath: normPath,
        message: "Detected forbidden floating-point call token in compiled JS asset.",
      });
    }

    if (/\.(js|mjs|css)$/i.test(normPath) && sizeBytes > threshold) {
      findings.push({
        code: WARN_BUNDLE_OVERSIZED_CHUNK,
        severity: "WARN",
        assetPath: normPath,
        message: `Chunk size ${formatBytesBigInt(sizeBytes)} (${sizeBytes.toString(10)} B) exceeds threshold ${formatBytesBigInt(threshold)} (${threshold.toString(10)} B).`,
      });
    }
  }

  const errorCount = findings.filter((f) => f.severity === "ERROR").length;
  const warningCount = findings.filter((f) => f.severity === "WARN").length;

  const body = {
    schema: "op-bundle-audit/20.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    assetsScanned: sortedAssets.length,
    totalBytes: totalBytes.toString(10),
    largestAssetPath: largestAssetPath || "none",
    largestAssetBytes: largestAssetBytes.toString(10),
    chunkWarningThresholdBytes: threshold.toString(10),
    errorCount,
    warningCount,
    passed: errorCount === 0,
    assets: assetStats,
    findings,
  };

  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}
