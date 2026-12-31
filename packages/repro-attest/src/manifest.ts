/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V8.0 Reproducible Build & Release Manifest Attestor (op-release/8.0).
 * Sorts artifact paths lexicographically, normalizes line endings to LF,
 * hashes every package artifact and JSON Schema with FIPS 180-4 SHA-256,
 * and compares build hash trees for exact reproducibility.
 * Zero automated signing keys. AI_DIRECT_SIGNING = false.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  sha256Hex,
} from "../../shared/src/index.ts";

export const RELEASE_MANIFEST_SCHEMA = "op-release/8.0" as const;

export const ERR_REPRO_HASH_MISMATCH = "ERR_REPRO_HASH_MISMATCH" as const;

export interface ReproSourceFile {
  readonly path: string;
  readonly content: string;
}

export interface ReproArtifactEntry {
  readonly path: string;
  readonly kind: "SCHEMA" | "PACKAGE_SOURCE" | "CONFIG";
  readonly normalizedBytes: number;
  readonly sha256: string;
}

export interface ReproReleaseManifestV8 {
  readonly schema: typeof RELEASE_MANIFEST_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly releaseVersion: "8.0.0";
  readonly lineEndingNormalization: "LF";
  readonly pathSorting: "LEXICOGRAPHICAL_UTF16";
  readonly artifactCount: number;
  readonly schemaCount: number;
  readonly artifacts: ReadonlyArray<ReproArtifactEntry>;
  readonly manifestRootSha256: string;
}

export interface ReproDiffEntry {
  readonly path: string;
  readonly status: "MATCH" | "HASH_MISMATCH" | "MISSING_IN_B" | "EXTRA_IN_B";
  readonly sha256A: string | null;
  readonly sha256B: string | null;
}

export interface ReproComparisonResult {
  readonly reproducible: boolean;
  readonly rootMatch: boolean;
  readonly rootSha256A: string;
  readonly rootSha256B: string;
  readonly mismatchedCount: number;
  readonly diffs: ReadonlyArray<ReproDiffEntry>;
  readonly errorCode?: string;
}

export function normalizeLineEndingsToLf(content: string): string {
  return content.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function classifyArtifactPath(relPath: string): "SCHEMA" | "PACKAGE_SOURCE" | "CONFIG" {
  if (relPath.startsWith("schemas/")) return "SCHEMA";
  if (relPath.startsWith("packages/")) return "PACKAGE_SOURCE";
  return "CONFIG";
}

function utf8ByteLength(str: string): number {
  let bytes = 0;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export function buildReproManifestV8(
  files: ReadonlyArray<ReproSourceFile>
): ReproReleaseManifestV8 {
  const normalized = files
    .map((f) => {
      const cleanPath = f.path.replace(/\\/g, "/");
      const lf = normalizeLineEndingsToLf(f.content);
      return {
        path: cleanPath,
        kind: classifyArtifactPath(cleanPath),
        normalizedBytes: utf8ByteLength(lf),
        sha256: sha256Hex(lf),
      };
    })
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  const schemaCount = normalized.filter((e) => e.kind === "SCHEMA").length;

  const body = {
    schema: RELEASE_MANIFEST_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    releaseVersion: "8.0.0" as const,
    lineEndingNormalization: "LF" as const,
    pathSorting: "LEXICOGRAPHICAL_UTF16" as const,
    artifactCount: normalized.length,
    schemaCount,
    artifacts: normalized,
  };

  return {
    ...body,
    manifestRootSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}

export function verifyReproManifestDigest(
  manifest: ReproReleaseManifestV8
): { readonly valid: boolean; readonly recomputedRootSha256: string } {
  const { manifestRootSha256, ...rest } = manifest;
  const recomputedRootSha256 = sha256Hex(canonicalJsonStringify(rest));
  const valid =
    manifest.schema === RELEASE_MANIFEST_SCHEMA &&
    manifest.mode === EXECUTION_MODE &&
    manifest.aiDirectSigning === false &&
    manifest.artifactCount === manifest.artifacts.length &&
    recomputedRootSha256 === manifestRootSha256;
  return { valid, recomputedRootSha256 };
}

export function compareReproManifests(
  a: ReproReleaseManifestV8,
  b: ReproReleaseManifestV8
): ReproComparisonResult {
  const mapA = new Map(a.artifacts.map((e) => [e.path, e.sha256]));
  const mapB = new Map(b.artifacts.map((e) => [e.path, e.sha256]));
  const allPaths = Array.from(new Set([...mapA.keys(), ...mapB.keys()])).sort();

  const diffs: ReproDiffEntry[] = [];
  let mismatchedCount = 0;

  for (const path of allPaths) {
    const hA = mapA.get(path) ?? null;
    const hB = mapB.get(path) ?? null;
    if (hA !== null && hB === null) {
      mismatchedCount += 1;
      diffs.push({ path, status: "MISSING_IN_B", sha256A: hA, sha256B: null });
    } else if (hA === null && hB !== null) {
      mismatchedCount += 1;
      diffs.push({ path, status: "EXTRA_IN_B", sha256A: null, sha256B: hB });
    } else if (hA !== hB) {
      mismatchedCount += 1;
      diffs.push({ path, status: "HASH_MISMATCH", sha256A: hA, sha256B: hB });
    } else {
      diffs.push({ path, status: "MATCH", sha256A: hA, sha256B: hB });
    }
  }

  const rootMatch = a.manifestRootSha256 === b.manifestRootSha256;
  const reproducible = rootMatch && mismatchedCount === 0;

  return {
    reproducible,
    rootMatch,
    rootSha256A: a.manifestRootSha256,
    rootSha256B: b.manifestRootSha256,
    mismatchedCount,
    diffs,
    errorCode: reproducible ? undefined : ERR_REPRO_HASH_MISMATCH,
  };
}

/**
 * Deterministic browser-safe sample artifact set for interactive Command Center
 * manifest inspection and tamper diff simulation.
 */
export function createSampleReproSourceFiles(): ReadonlyArray<ReproSourceFile> {
  return [
    {
      path: "schemas/op-envelope-1.0.schema.json",
      content: '{"$id":"op-envelope-1.0","schema":"op-envelope/1.0"}\n',
    },
    {
      path: "schemas/op-readiness-2.0.schema.json",
      content: '{"$id":"op-readiness-2.0","schema":"op-readiness/2.0"}\n',
    },
    {
      path: "schemas/op-proof-bundle-3.0.schema.json",
      content: '{"$id":"op-proof-bundle-3.0","schema":"op-proof-bundle/3.0"}\n',
    },
    {
      path: "schemas/op-conformance-4.0.schema.json",
      content: '{"$id":"op-conformance-4.0","schema":"op-conformance/4.0"}\n',
    },
    {
      path: "schemas/op-solvency-5.0.schema.json",
      content: '{"$id":"op-solvency-5.0","schema":"op-solvency/5.0"}\n',
    },
    {
      path: "schemas/op-audit-pack-6.0.schema.json",
      content: '{"$id":"op-audit-pack-6.0","schema":"op-audit-pack/6.0"}\n',
    },
    {
      path: "schemas/op-vectors-7.0.schema.json",
      content: '{"$id":"op-vectors-7.0","schema":"op-vectors/7.0"}\n',
    },
    {
      path: "schemas/op-release-8.0.schema.json",
      content: '{"$id":"op-release-8.0","schema":"op-release/8.0"}\n',
    },
    {
      path: "packages/shared/src/constants.ts",
      content: 'export const PEG_USD_MICRO = 314_159_000_000n;\n',
    },
    {
      path: "packages/wal-recovery/src/wal.ts",
      content: 'export const WAL_SCHEMA = "op-wal/8.0" as const;\n',
    },
    {
      path: "packages/epoch-compactor/src/compactor.ts",
      content: 'export const CHECKPOINT_SCHEMA = "op-checkpoint/8.0" as const;\n',
    },
  ];
}
