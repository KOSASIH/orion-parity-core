/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Reproducible Build & Release Manifest Verifier (`pnpm run release:verify`).
 * Collects all packages/*.ts and schemas/*.json artifacts, normalizes line endings
 * to LF, sorts lexicographically, hashes with SHA-256, builds op-release/8.0 twice,
 * validates against schemas/op-release-8.0.schema.json, and exits 1 on any mismatch
 * or non-reproducible artifact hash.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  buildReproManifestV8,
  compareReproManifests,
  type ReproSourceFile,
  verifyReproManifestDigest,
} from "../packages/repro-attest/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

function collectFiles(dirPath: string, extension: string): string[] {
  if (!existsSync(dirPath)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dirPath)) {
    const full = join(dirPath, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      if (entry === "node_modules" || entry === "dist") continue;
      results.push(...collectFiles(full, extension));
    } else if (entry.endsWith(extension)) {
      results.push(full);
    }
  }
  return results;
}

const cwd = process.cwd();

function snapshotRepoSources(): ReproSourceFile[] {
  const packageFiles = collectFiles(resolve(cwd, "packages"), ".ts");
  const schemaFiles = collectFiles(resolve(cwd, "schemas"), ".json");
  const configFiles = ["package.json", "tsconfig.base.json", "tsconfig.monorepo.json"]
    .map((rel) => resolve(cwd, rel))
    .filter((full) => existsSync(full));

  return [...packageFiles, ...schemaFiles, ...configFiles].map((fullPath) => ({
    path: fullPath.replace(`${cwd}/`, "").replace(/\\/g, "/"),
    content: readFileSync(fullPath, "utf8"),
  }));
}

const manifestA = buildReproManifestV8(snapshotRepoSources());
const manifestB = buildReproManifestV8(snapshotRepoSources());
const comparison = compareReproManifests(manifestA, manifestB);
const digestCheck = verifyReproManifestDigest(manifestA);

const schema = JSON.parse(
  readFileSync(resolve(cwd, "schemas/op-release-8.0.schema.json"), "utf8")
) as Parameters<typeof validateAgainstSchema>[1];
const schemaErrors = validateAgainstSchema(manifestA, schema);

console.log("================================================================================");
console.log(` ORION-PARITY Reproducible Release Manifest (op-release/8.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Manifest Root: ${manifestA.manifestRootSha256}`);
console.log("================================================================================");
console.log(`Artifacts Hashed         : ${manifestA.artifactCount} (${manifestA.schemaCount} schemas)`);
console.log(`Line Ending / Sorting    : ${manifestA.lineEndingNormalization} / ${manifestA.pathSorting}`);
console.log(`Schema Valid             : ${String(schemaErrors.length === 0)}`);
console.log(`Digest Verified          : ${String(digestCheck.valid)}`);
console.log(`Build A == Build B Root  : ${String(comparison.reproducible)} (mismatched=${comparison.mismatchedCount})`);

if (schemaErrors.length > 0) {
  console.error("\nFAIL: op-release/8.0 schema validation failed:", schemaErrors);
  process.exit(1);
}
if (!digestCheck.valid) {
  console.error("\nFAIL: Manifest root digest verification failed.");
  process.exit(1);
}
if (!comparison.reproducible) {
  console.error("\nFAIL: Non-reproducible build artifacts detected:", comparison.errorCode);
  for (const d of comparison.diffs.filter((x) => x.status !== "MATCH")) {
    console.error(`  - [${d.status}] ${d.path}`);
  }
  process.exit(1);
}

if (process.argv.includes("--json")) {
  console.log("\n" + prettyJsonStringify(manifestA));
}

console.log("\nOverall: REPRODUCIBLE RELEASE MANIFEST (op-release/8.0) VERIFIED");
