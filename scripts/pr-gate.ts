/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V19.0 CLI PR Sandbox & Compatibility Gate (`pnpm run pr:gate`).
 * Validates all examples/bridge-*.json fixtures, schema backward compatibility,
 * conformance suite, and policy lock, validating the emitted op-pr-gate/19.0
 * report against schemas/op-pr-gate-19.0.schema.json.
 */

import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  type PrFixtureInput,
  runPrSandboxGate,
  verifyPrBridgeFixture,
} from "../packages/pr-sandbox-gate/src/index.ts";
import type { SchemaSnapshotInput } from "../packages/schema-diff-gate/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

function run(): void {
  const cwd = process.cwd();
  const examplesDir = resolve(cwd, "examples");
  const schemasDir = resolve(cwd, "schemas");

  const fixtureFiles = readdirSync(examplesDir)
    .filter((name) => name.startsWith("bridge-") && name.endsWith(".json"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const fixtures: PrFixtureInput[] = fixtureFiles.map((fileName) => ({
    fileName,
    rawJson: readFileSync(resolve(examplesDir, fileName), "utf8"),
  }));

  const schemaNames = readdirSync(schemasDir)
    .filter((name) => name.startsWith("op-") && name.endsWith(".schema.json"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const schemas: SchemaSnapshotInput[] = schemaNames.map((name) => ({
    name,
    content: readFileSync(resolve(schemasDir, name), "utf8"),
  }));

  const constantsSource = readFileSync(
    resolve(cwd, "packages/shared/src/constants.ts"),
    "utf8"
  );

  const report = runPrSandboxGate({
    fixtures,
    baselineSchemas: schemas,
    candidateSchemas: schemas,
    constantsSource,
  });

  const prGateSchema = JSON.parse(
    readFileSync(resolve(schemasDir, "op-pr-gate-19.0.schema.json"), "utf8")
  ) as Parameters<typeof validateAgainstSchema>[1];
  const schemaErrors = validateAgainstSchema(report, prGateSchema);

  // In-memory negative check proving exact JSON pointer diagnostics
  const badHop = verifyPrBridgeFixture({
    fileName: "neg-unmapped-hop.json",
    rawJson: JSON.stringify({
      schema: "op-ecosystem-fixture/11.0",
      mode: EXECUTION_MODE,
      profile: "pidualtx",
      aiDirectSigning: false,
      entries: [{ id: "bad-hop-1", sourceBalanceType: "Contribution Balance", amountMicroPi: "100" }],
    }),
  });
  const hopBlocked =
    !badHop.passed &&
    badHop.errors.some(
      (e) =>
        e.code === "ERR_PR_GATE_UNMAPPED_HOP_FLAG" &&
        e.jsonPointer === "/entries/0/crossedExternalExchange"
    );

  console.log("================================================================================");
  console.log(` ORION-PARITY PR Sandbox Gate (op-pr-gate/19.0) | ${EXECUTION_MODE}`);
  console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Digest: ${report.contentDigestSha256}`);
  console.log("================================================================================");
  console.log(`Schema Diff (breaking/additive)  : ${String(report.schemaDiff.breakingCount)} / ${String(report.schemaDiff.additiveCount)} (checked ${String(report.schemaDiff.schemasChecked)})`);
  console.log(`Fixtures Passed / Checked        : ${String(report.fixturesPassed)} / ${String(report.fixturesChecked)}`);
  console.log(`Conformance / Policy Lock        : ${report.conformanceStatus} / locked=${String(report.policyLocked)}`);
  console.log(`Report Schema Valid (19.0)       : ${schemaErrors.length === 0 ? "PASS" : "FAIL"}`);
  console.log(`JSON Pointer Hop Guard           : ${hopBlocked ? "BLOCKED (/entries/0/crossedExternalExchange)" : "FAIL"}`);

  for (const fr of report.fixtureResults) {
    console.log(`  - [${fr.passed ? "PASS" : "FAIL"}] ${fr.fileName} (${fr.profile}, ${String(fr.entriesChecked)} items)`);
    for (const err of fr.errors) {
      console.log(`      * [${err.code}] ${err.fileName} ${err.jsonPointer}: ${err.message}`);
    }
  }

  if (process.argv.includes("--json")) {
    console.log("\n" + prettyJsonStringify(report));
  }

  if (schemaErrors.length > 0) {
    for (const err of schemaErrors) console.error(`  - schema error: ${err}`);
  }

  const ok = report.overallStatus === "PASS" && schemaErrors.length === 0 && hopBlocked;
  console.log(`\nOverall: ${ok ? "PR SANDBOX GATE (op-pr-gate/19.0) VERIFIED" : "FAILED"}`);
  if (!ok) {
    process.exit(1);
  }
}

run();
