/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V20.0 Deterministic Offline Lockfile & Manifest Supply-Chain Verifier.
 * Inspects pnpm-lock.yaml content and workspace package.json manifests for
 * insecure http:// or non-registry tarballs, wildcard dependency ranges
 * (preserving valid pnpm "workspace:*" references), and unexpected lifecycle
 * scripts (preinstall / postinstall / install).
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  sha256Hex,
} from "../../shared/src/index.ts";

export const ERR_LOCKFILE_INSECURE_SOURCE = "ERR_LOCKFILE_INSECURE_SOURCE" as const;
export const ERR_LOCKFILE_WILDCARD_RANGE = "ERR_LOCKFILE_WILDCARD_RANGE" as const;
export const ERR_LOCKFILE_UNEXPECTED_LIFECYCLE = "ERR_LOCKFILE_UNEXPECTED_LIFECYCLE" as const;
export const INFO_LOCKFILE_ABSENT = "INFO_LOCKFILE_ABSENT" as const;

export type LockfileAuditCode =
  | typeof ERR_LOCKFILE_INSECURE_SOURCE
  | typeof ERR_LOCKFILE_WILDCARD_RANGE
  | typeof ERR_LOCKFILE_UNEXPECTED_LIFECYCLE
  | typeof INFO_LOCKFILE_ABSENT;

export interface LockfileFinding {
  readonly code: LockfileAuditCode;
  readonly severity: "ERROR" | "INFO";
  readonly source: string;
  readonly line: number;
  readonly message: string;
}

export interface WorkspaceManifestInput {
  readonly path: string;
  readonly rawJson: string;
}

export interface LockfileAuditInput {
  readonly lockfileText: string | null;
  readonly lockfileName?: string;
  readonly manifests: ReadonlyArray<WorkspaceManifestInput>;
  readonly allowedRegistries?: ReadonlyArray<string>;
}

export interface LockfileAuditReportV20 {
  readonly schema: "op-lockfile-audit/20.0";
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly lockfilePresent: boolean;
  readonly manifestsChecked: number;
  readonly linesScanned: number;
  readonly errorCount: number;
  readonly infoCount: number;
  readonly passed: boolean;
  readonly findings: ReadonlyArray<LockfileFinding>;
  readonly contentDigestSha256: string;
}

const DEFAULT_ALLOWED_REGISTRIES: ReadonlyArray<string> = [
  "https://registry.npmjs.org/",
  "https://npm.pkg.github.com/",
];

const UNEXPECTED_LIFECYCLE_SCRIPTS = new Set([
  "preinstall",
  "install",
  "postinstall",
  "prepublish",
]);

function isWildcardRange(spec: string): boolean {
  const trimmed = spec.trim();
  if (trimmed.length === 0) return false;
  if (trimmed.startsWith("workspace:")) return false;
  return (
    trimmed === "*" ||
    trimmed === "x" ||
    trimmed === "X" ||
    trimmed.toLowerCase() === "latest" ||
    trimmed === ">=0.0.0" ||
    trimmed === ">=0"
  );
}

function isInsecureOrNonRegistryUrl(
  rawUrl: string,
  allowedRegistries: ReadonlyArray<string>
): string | null {
  const url = rawUrl.trim();
  if (/^(git\+)?http:\/\//i.test(url)) {
    return `Insecure plaintext HTTP source URL "${url}".`;
  }
  if (/^https?:\/\/.+\.(tgz|tar\.gz)(\?.*)?$/i.test(url)) {
    const allowed = allowedRegistries.some((prefix) => url.startsWith(prefix));
    if (!allowed) {
      return `Non-registry tarball source URL "${url}".`;
    }
  }
  return null;
}

function scanLockfileText(
  lockfileName: string,
  text: string,
  allowedRegistries: ReadonlyArray<string>,
  findings: LockfileFinding[]
): number {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const lineNum = i + 1;
    const line = lines[i] ?? "";
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#")) continue;

    // Detect insecure http:// or non-registry tarball URLs
    const urlMatches = line.match(/(?:git\+)?https?:\/\/[^\s'"`,)\]]+/gi);
    if (urlMatches) {
      for (const candidateUrl of urlMatches) {
        const cleaned = candidateUrl.replace(/[,;]+$/, "");
        const reason = isInsecureOrNonRegistryUrl(cleaned, allowedRegistries);
        if (reason !== null) {
          findings.push({
            code: ERR_LOCKFILE_INSECURE_SOURCE,
            severity: "ERROR",
            source: lockfileName,
            line: lineNum,
            message: reason,
          });
        }
      }
    }

    // Detect wildcard dependency specifiers in pnpm-lock.yaml lines
    const specifierMatch = /^specifier:\s*(['"]?)([^'"]+)\1\s*$/.exec(trimmed);
    if (specifierMatch && specifierMatch[2] && isWildcardRange(specifierMatch[2])) {
      findings.push({
        code: ERR_LOCKFILE_WILDCARD_RANGE,
        severity: "ERROR",
        source: lockfileName,
        line: lineNum,
        message: `Wildcard or unpinned dependency specifier "${specifierMatch[2]}".`,
      });
    }

    // Detect bare quoted wildcard ranges in legacy pnpm-lock.yaml format
    const bareKvMatch = /^['"]?[@a-zA-Z0-9._/-]+['"]?:\s*(['"])([^'"]+)\1\s*$/.exec(trimmed);
    if (
      bareKvMatch &&
      bareKvMatch[2] &&
      !trimmed.startsWith("specifier:") &&
      !trimmed.startsWith("version:") &&
      isWildcardRange(bareKvMatch[2])
    ) {
      findings.push({
        code: ERR_LOCKFILE_WILDCARD_RANGE,
        severity: "ERROR",
        source: lockfileName,
        line: lineNum,
        message: `Wildcard or unpinned dependency range "${bareKvMatch[2]}".`,
      });
    }

    // Detect lifecycle hook entries indicating install scripts in lockfile
    if (/^requiresBuild:\s*true\s*$/i.test(trimmed)) {
      findings.push({
        code: ERR_LOCKFILE_UNEXPECTED_LIFECYCLE,
        severity: "ERROR",
        source: lockfileName,
        line: lineNum,
        message: "Lockfile entry marks requiresBuild: true (lifecycle script review required).",
      });
    }
  }
  return lines.length;
}

function scanManifest(
  manifest: WorkspaceManifestInput,
  allowedRegistries: ReadonlyArray<string>,
  findings: LockfileFinding[]
): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(manifest.rawJson);
  } catch {
    findings.push({
      code: ERR_LOCKFILE_INSECURE_SOURCE,
      severity: "ERROR",
      source: manifest.path,
      line: 1,
      message: "Manifest is not valid JSON.",
    });
    return;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return;
  }
  const obj = parsed as Record<string, unknown>;

  const depGroups = [
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ];
  for (const group of depGroups) {
    const record = obj[group];
    if (record === null || typeof record !== "object" || Array.isArray(record)) {
      continue;
    }
    for (const [pkgName, rawSpec] of Object.entries(record as Record<string, unknown>)) {
      if (typeof rawSpec !== "string") continue;
      if (isWildcardRange(rawSpec)) {
        findings.push({
          code: ERR_LOCKFILE_WILDCARD_RANGE,
          severity: "ERROR",
          source: manifest.path,
          line: 1,
          message: `Dependency "${pkgName}" in ${group} uses unpinned range "${rawSpec}".`,
        });
      }
      const urlReason = isInsecureOrNonRegistryUrl(rawSpec, allowedRegistries);
      if (urlReason !== null) {
        findings.push({
          code: ERR_LOCKFILE_INSECURE_SOURCE,
          severity: "ERROR",
          source: manifest.path,
          line: 1,
          message: `Dependency "${pkgName}" in ${group}: ${urlReason}`,
        });
      }
    }
  }

  const scripts = obj.scripts;
  if (scripts !== null && typeof scripts === "object" && !Array.isArray(scripts)) {
    for (const [scriptName, scriptCmd] of Object.entries(scripts as Record<string, unknown>)) {
      if (UNEXPECTED_LIFECYCLE_SCRIPTS.has(scriptName)) {
        findings.push({
          code: ERR_LOCKFILE_UNEXPECTED_LIFECYCLE,
          severity: "ERROR",
          source: manifest.path,
          line: 1,
          message: `Unexpected lifecycle script "${scriptName}": ${String(scriptCmd)}.`,
        });
      }
    }
  }
}

export function auditLockfileSupplyChain(
  input: LockfileAuditInput
): LockfileAuditReportV20 {
  const allowedRegistries = input.allowedRegistries ?? DEFAULT_ALLOWED_REGISTRIES;
  const lockfileName = input.lockfileName ?? "pnpm-lock.yaml";
  const findings: LockfileFinding[] = [];
  let linesScanned = 0;

  const lockfilePresent =
    typeof input.lockfileText === "string" && input.lockfileText.trim().length > 0;

  if (lockfilePresent) {
    linesScanned = scanLockfileText(
      lockfileName,
      input.lockfileText as string,
      allowedRegistries,
      findings
    );
  } else {
    findings.push({
      code: INFO_LOCKFILE_ABSENT,
      severity: "INFO",
      source: lockfileName,
      line: 0,
      message: `${lockfileName} is not present on disk; audited workspace manifests only.`,
    });
  }

  const sortedManifests = [...input.manifests].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0
  );
  for (const manifest of sortedManifests) {
    scanManifest(manifest, allowedRegistries, findings);
  }

  const errorCount = findings.filter((f) => f.severity === "ERROR").length;
  const infoCount = findings.filter((f) => f.severity === "INFO").length;

  const body = {
    schema: "op-lockfile-audit/20.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    lockfilePresent,
    manifestsChecked: sortedManifests.length,
    linesScanned,
    errorCount,
    infoCount,
    passed: errorCount === 0,
    findings,
  };

  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}
