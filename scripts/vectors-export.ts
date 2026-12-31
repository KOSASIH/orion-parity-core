/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Polyglot Test Vector Exporter (`pnpm run vectors:export`).
 * Generates op-vectors/7.0 deterministically, validates against
 * schemas/op-vectors-7.0.schema.json, and asserts byte-identical digest stability
 * across repeated invocations.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  generatePolyglotVectorsV7,
  verifyPolyglotVectorsDigest,
} from "../packages/polyglot-vectors/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

const run1 = generatePolyglotVectorsV7();
const run2 = generatePolyglotVectorsV7();

const stableJson =
  canonicalJsonStringify(run1) === canonicalJsonStringify(run2);
const stableDigest = run1.contentDigestSha256 === run2.contentDigestSha256;

const verification = verifyPolyglotVectorsDigest(run1);
const schema = JSON.parse(
  readFileSync(
    resolve(process.cwd(), "schemas/op-vectors-7.0.schema.json"),
    "utf8"
  )
) as Parameters<typeof validateAgainstSchema>[1];
const schemaErrors = validateAgainstSchema(run1, schema);

if (!stableJson || !stableDigest) {
  console.error("FAIL: Polyglot vector bundle is not deterministic across repeated runs.");
  process.exit(1);
}
if (!verification.valid) {
  console.error("FAIL: Polyglot vector digest verification failed.");
  process.exit(1);
}
if (schemaErrors.length > 0) {
  console.error("FAIL: op-vectors/7.0 schema validation failed:", schemaErrors);
  process.exit(1);
}

console.log("================================================================================");
console.log(` ORION-PARITY Polyglot Test Vectors (op-vectors/7.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Digest: ${run1.contentDigestSha256}`);
console.log("================================================================================");
console.log(`Schema Valid             : true`);
console.log(`Digest Verified          : ${String(verification.valid)}`);
console.log(`Repeat-Run Byte Stability: ${String(stableJson && stableDigest)}`);
console.log(`Lineage Vectors          : ${run1.lineageVectors.length}`);
console.log(`Micro-Unit Math Vectors  : ${run1.mathVectors.length}`);
console.log(`Envelope Digest Vectors  : ${run1.envelopeVectors.length}`);
console.log(`Language Specs           : ${run1.languageSpecs.map((s) => s.displayName).join(", ")}`);

if (process.argv.includes("--json")) {
  console.log("\n" + prettyJsonStringify(run1));
}

console.log("\nOverall: POLYGLOT VECTORS (op-vectors/7.0) VERIFIED");
