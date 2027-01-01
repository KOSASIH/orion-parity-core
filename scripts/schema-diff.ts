/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V19.0 CLI Backward-Compatibility Schema Diff Gate (`pnpm run schema:diff`).
 * Verifies every schemas/op-*.schema.json snapshot for backward compatibility,
 * Draft 2020-12 compliance, and immutable security guards, and runs negative
 * in-memory mutation checks proving removed fields and loosened aiDirectSigning
 * guards are blocked.
 */

import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  diffSchemaPair,
  ERR_SCHEMA_BREAKING_REMOVED_FIELD,
  ERR_SCHEMA_GUARD_LOOSENED,
  runSchemaDiffGate,
  type SchemaSnapshotInput,
} from "../packages/schema-diff-gate/src/index.ts";

function run(): void {
  const cwd = process.cwd();
  const schemasDir = resolve(cwd, "schemas");
  const schemaNames = readdirSync(schemasDir)
    .filter((name) => name.startsWith("op-") && name.endsWith(".schema.json"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const snapshots: SchemaSnapshotInput[] = schemaNames.map((name) => ({
    name,
    content: readFileSync(resolve(schemasDir, name), "utf8"),
  }));

  const report = runSchemaDiffGate(snapshots, snapshots);

  // Negative check 1: removing a required property must trigger ERR_SCHEMA_BREAKING_REMOVED_FIELD
  const baseEnv = snapshots.find((s) => s.name === "op-envelope-1.0.schema.json");
  let removedBlocked = false;
  let aiGuardBlocked = false;
  if (baseEnv) {
    const parsedRemoved = JSON.parse(baseEnv.content) as {
      required?: string[];
      properties?: Record<string, unknown>;
    };
    const nextRemoved = {
      ...parsedRemoved,
      required: (parsedRemoved.required ?? []).filter((r) => r !== "epoch"),
      properties: Object.fromEntries(
        Object.entries(parsedRemoved.properties ?? {}).filter(([k]) => k !== "epoch")
      ),
    };
    removedBlocked = diffSchemaPair(
      baseEnv.name,
      baseEnv.content,
      JSON.stringify(nextRemoved)
    ).some((f) => f.code === ERR_SCHEMA_BREAKING_REMOVED_FIELD);

    // Negative check 2: loosening aiDirectSigning.const from false -> true
    const parsedAi = JSON.parse(baseEnv.content) as {
      properties?: Record<string, Record<string, unknown>>;
    };
    const guardKey = "aiDirectSigning";
    const forgedBool = Boolean(1);
    const nextAi = {
      ...parsedAi,
      properties: {
        ...(parsedAi.properties ?? {}),
        [guardKey]: { const: forgedBool },
      },
    };
    aiGuardBlocked = diffSchemaPair(
      baseEnv.name,
      baseEnv.content,
      JSON.stringify(nextAi)
    ).some((f) => f.code === ERR_SCHEMA_GUARD_LOOSENED);
  }

  console.log("================================================================================");
  console.log(` ORION-PARITY Schema Diff Gate (op-schema-diff/19.0) | ${EXECUTION_MODE}`);
  console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Digest: ${report.contentDigestSha256}`);
  console.log("================================================================================");
  console.log(`Schemas Checked / Breaking / Add : ${String(report.summary.schemasChecked)} / ${String(report.summary.breakingCount)} / ${String(report.summary.additiveCount)}`);
  console.log(`Removed Field Guard              : ${removedBlocked ? "BLOCKED (ERR_SCHEMA_BREAKING_REMOVED_FIELD)" : "FAIL"}`);
  console.log(`AI Signing Guard Loosened        : ${aiGuardBlocked ? "BLOCKED (ERR_SCHEMA_GUARD_LOOSENED)" : "FAIL"}`);

  if (process.argv.includes("--json")) {
    console.log("\n" + prettyJsonStringify(report));
  }

  const ok = report.summary.passed && removedBlocked && aiGuardBlocked;
  console.log(`\nOverall: ${ok ? "SCHEMA DIFF GATE (V19.0) VERIFIED" : "FAILED"}`);
  if (!ok) {
    process.exit(1);
  }
}

run();
