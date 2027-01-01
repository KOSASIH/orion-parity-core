/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V20.0 CLI Canonical Repository Catalog Indexer (`pnpm run catalog:index`).
 * Generates and verifies deterministic op-index/20.0 JSON strictly from disk.
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  buildCanonicalCatalogIndex,
  type IndexedFileInput,
  type IndexedPackageInput,
} from "../packages/catalog-indexer/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

function collectInputs(cwd: string): {
  packages: IndexedPackageInput[];
  schemas: IndexedFileInput[];
  fixtures: IndexedFileInput[];
} {
  const packagesDir = resolve(cwd, "packages");
  const packages: IndexedPackageInput[] = existsSync(packagesDir)
    ? readdirSync(packagesDir)
        .filter((d) => existsSync(resolve(packagesDir, d, "package.json")))
        .sort()
        .map((dirName) => ({
          dirName,
          rawManifestJson: readFileSync(resolve(packagesDir, dirName, "package.json"), "utf8"),
        }))
    : [];

  const schemasDir = resolve(cwd, "schemas");
  const schemas: IndexedFileInput[] = existsSync(schemasDir)
    ? readdirSync(schemasDir)
        .filter((f) => f.startsWith("op-") && f.endsWith(".schema.json"))
        .sort()
        .map((fileName) => ({
          fileName,
          path: `schemas/${fileName}`,
          rawContent: readFileSync(resolve(schemasDir, fileName), "utf8"),
        }))
    : [];

  const examplesDir = resolve(cwd, "examples");
  const fixtures: IndexedFileInput[] = existsSync(examplesDir)
    ? readdirSync(examplesDir)
        .filter((f) => f.startsWith("bridge-") && f.endsWith(".json"))
        .sort()
        .map((fileName) => ({
          fileName,
          path: `examples/${fileName}`,
          rawContent: readFileSync(resolve(examplesDir, fileName), "utf8"),
        }))
    : [];

  return { packages, schemas, fixtures };
}

function run(): void {
  const cwd = process.cwd();
  const inputs = collectInputs(cwd);
  const indexA = buildCanonicalCatalogIndex(inputs);
  const indexB = buildCanonicalCatalogIndex(inputs);

  const jsonA = prettyJsonStringify(indexA);
  const jsonB = prettyJsonStringify(indexB);
  const deterministic = jsonA === jsonB && indexA.contentDigestSha256 === indexB.contentDigestSha256;

  const schemaRaw = readFileSync(
    resolve(cwd, "schemas/op-index-20.0.schema.json"),
    "utf8"
  );
  const schemaErrors = validateAgainstSchema(
    indexA,
    JSON.parse(schemaRaw) as Parameters<typeof validateAgainstSchema>[1]
  );

  const outArg = process.argv.find((a) => a.startsWith("--out="));
  const jsonFlag = process.argv.includes("--json");

  if (outArg) {
    const outPath = resolve(cwd, outArg.slice("--out=".length).trim());
    writeFileSync(outPath, `${jsonA}\n`, "utf8");
  }

  if (jsonFlag) {
    process.stdout.write(`${jsonA}\n`);
    if (!deterministic || schemaErrors.length > 0) process.exit(1);
    return;
  }

  console.log("================================================================================");
  console.log(` ORION-PARITY Canonical Repository Index (op-index/20.0) | ${EXECUTION_MODE}`);
  console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Digest: ${indexA.contentDigestSha256}`);
  console.log("================================================================================");
  console.log(`Packages Indexed                 : ${String(indexA.packageCount)}`);
  console.log(`Schemas Indexed (op-*.schema)    : ${String(indexA.schemaCount)}`);
  console.log(`Fixtures Indexed (bridge-*)      : ${String(indexA.fixtureCount)}`);
  console.log(`Capsule Digest (op-capsule/14.0) : ${indexA.capsuleDigestSha256}`);
  console.log(`Byte-Identical Determinism       : ${deterministic ? "PASS" : "FAIL"}`);
  console.log(`Schema Valid (op-index/20.0)     : ${schemaErrors.length === 0 ? "PASS" : `FAIL (${schemaErrors.join("; ")})`}`);
  if (outArg) {
    console.log(`Wrote JSON Output                : ${outArg.slice("--out=".length).trim()}`);
  }

  if (!deterministic || schemaErrors.length > 0) {
    console.error("Overall: CANONICAL CATALOG INDEX FAILED");
    process.exit(1);
  }
  console.log("Overall: CANONICAL CATALOG INDEX (op-index/20.0) VERIFIED");
}

run();
