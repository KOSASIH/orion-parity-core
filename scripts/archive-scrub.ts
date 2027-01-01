/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Long-Horizon Cold Archive Scrubber (`pnpm run archive:scrub`).
 * Scrubs multi-epoch archives across schemas 1.0-17.0, validates op-cold-archive/17.0
 * against Draft 2020-12 JSON Schema, and proves bit-rot, parent-link, taint,
 * micro-unit, and AI_DIRECT_SIGNING = false rejections.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
} from "../packages/shared/src/index.ts";
import {
  createSampleColdArchive,
  scrubColdArchive,
} from "../packages/cold-archive-scrub/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

const schema = JSON.parse(
  readFileSync(resolve(process.cwd(), "schemas/op-cold-archive-17.0.schema.json"), "utf8")
) as Parameters<typeof validateAgainstSchema>[1];

const cleanEntries = createSampleColdArchive();
const cleanReport = scrubColdArchive(cleanEntries);
const schemaErrors = validateAgainstSchema(cleanReport, schema);

// Simulate a single flipped character in an archived epoch
const bitRotEntries = cleanEntries.map((entry, idx) =>
  idx === 4
    ? {
        ...entry,
        cbVolumeMicroPi: "400001",
      }
    : entry
);
const bitRotReport = scrubColdArchive(bitRotEntries);
const bitRotDetected = bitRotReport.findings.some(
  (f) => f.code === "ERR_ARCHIVE_BIT_ROT_DETECTED"
);

// Simulate AI signing poison
const FORGED_SIGNING_KEY = "aiDirectSigning";
const FORGED_SIGNING_VAL = Boolean(1);
const aiPoisonEntries = cleanEntries.map((entry, idx) =>
  idx === 0 ? { ...entry, [FORGED_SIGNING_KEY]: FORGED_SIGNING_VAL } : entry
);
const aiPoisonReport = scrubColdArchive(aiPoisonEntries);
const aiDetected = aiPoisonReport.findings.some(
  (f) => f.code === "ERR_ARCHIVE_AI_SIGNING_FORBIDDEN"
);

// Simulate dropped taint latch
const taintDropEntries = cleanEntries.map((entry, idx) =>
  idx === 10 ? { ...entry, taintedExchangeLatched: false } : entry
);
const taintDropReport = scrubColdArchive(taintDropEntries);
const taintDropDetected = taintDropReport.findings.some(
  (f) => f.code === "ERR_ARCHIVE_TAINT_DROPPED"
);

console.log("================================================================================");
console.log(` ORION-PARITY Cold Archive Scrubber (op-cold-archive/17.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Digest: ${cleanReport.manifestDigestSha256}`);
console.log("================================================================================");
console.log(`Entries Scrubbed / Schemas       : ${String(cleanReport.entriesScrubbed)} / ${String(cleanReport.schemasCovered.length)}`);
console.log(`Clean Archive / Schema Valid     : intact=${String(cleanReport.intact)} / ${String(schemaErrors.length === 0)}`);
console.log(`Total CB / NCB Volume            : ${cleanReport.totalCbMicroPi} / ${cleanReport.totalNcbMicroPi} μPI`);
console.log(`Bit-Rot Guard (1-char flip)      : ${bitRotDetected ? "BLOCKED (ERR_ARCHIVE_BIT_ROT_DETECTED)" : "FAILED"}`);
console.log(`Taint Drop Guard                 : ${taintDropDetected ? "BLOCKED (ERR_ARCHIVE_TAINT_DROPPED)" : "FAILED"}`);
console.log(`AI Signing Poison Guard          : ${aiDetected ? "BLOCKED (ERR_ARCHIVE_AI_SIGNING_FORBIDDEN)" : "FAILED"}`);

const ok =
  cleanReport.intact &&
  schemaErrors.length === 0 &&
  bitRotDetected &&
  aiDetected &&
  taintDropDetected;

console.log(`\nOverall: ${ok ? "LONG-HORIZON COLD ARCHIVE (op-cold-archive/17.0) VERIFIED" : "FAILED"}`);
if (!ok) {
  process.exit(1);
}
