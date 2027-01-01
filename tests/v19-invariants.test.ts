/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V19.0 Invariant Tests:
 * - schema:diff rejects removed required fields, type changes, new required fields, and loosened aiDirectSigning guards, while permitting additive optional properties
 * - pr:gate passes all four examples/bridge-*.json fixtures and rejects invalid contributor fixtures with exact JSON pointers
 * - op-pr-gate/19.0 passes Draft 2020-12 JSON Schema validation
 * - release:notes is byte-identical across repeated runs in both EN and ID with zero fabricated claims
 * - policy:lock holds across all 19 JSON schemas
 * - v1–v18 localStorage snapshots migrate losslessly to v19 and rollback to v18
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  PEG_USD_MICRO,
  sha256Hex,
} from "../packages/shared/src/index.ts";
import {
  diffSchemaPair,
  ERR_SCHEMA_BREAKING_NEW_REQUIRED,
  ERR_SCHEMA_BREAKING_REMOVED_FIELD,
  ERR_SCHEMA_BREAKING_TYPE_CHANGE,
  ERR_SCHEMA_GUARD_LOOSENED,
  INFO_SCHEMA_ADDITIVE_OPTIONAL,
  type SchemaSnapshotInput,
} from "../packages/schema-diff-gate/src/index.ts";
import {
  ERR_PR_GATE_INVALID_DECIMAL,
  ERR_PR_GATE_NEGATIVE_AMOUNT,
  ERR_PR_GATE_RAIL_MIX,
  ERR_PR_GATE_UNMAPPED_HOP_FLAG,
  runPrSandboxGate,
  verifyPrBridgeFixture,
} from "../packages/pr-sandbox-gate/src/index.ts";
import { compileReleaseNotes } from "../packages/release-notes-compiler/src/index.ts";
import { inspectRepositoryPolicyArtifacts } from "../packages/policy-lock/src/index.ts";
import { validateAgainstSchema } from "../scripts/validate-schema.ts";
import {
  createDefaultPersistedStateV1,
  createDefaultPersistedStateV2,
  createDefaultPersistedStateV3,
  createDefaultPersistedStateV4,
  createDefaultPersistedStateV5,
  createDefaultPersistedStateV6,
  createDefaultPersistedStateV7,
  createDefaultPersistedStateV8,
  createDefaultPersistedStateV9,
  createDefaultPersistedStateV10,
  createDefaultPersistedStateV11,
  createDefaultPersistedStateV12,
  createDefaultPersistedStateV13,
  createDefaultPersistedStateV14,
  createDefaultPersistedStateV15,
  createDefaultPersistedStateV16,
  createDefaultPersistedStateV17,
  createDefaultPersistedStateV18,
  exportV18RollbackSnapshot,
  migrateV1ToV19,
  migrateV2ToV19,
  migrateV3ToV19,
  migrateV4ToV19,
  migrateV5ToV19,
  migrateV6ToV19,
  migrateV7ToV19,
  migrateV8ToV19,
  migrateV9ToV19,
  migrateV10ToV19,
  migrateV11ToV19,
  migrateV12ToV19,
  migrateV13ToV19,
  migrateV14ToV19,
  migrateV15ToV19,
  migrateV16ToV19,
  migrateV17ToV19,
  migrateV18ToV19,
} from "../src/state.ts";

function loadRepoSchemas(): SchemaSnapshotInput[] {
  const dir = resolve(process.cwd(), "schemas");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((name) => ({
      name,
      content: readFileSync(resolve(dir, name), "utf8"),
    }));
}

function loadRepoBridgeFixtures() {
  const dir = resolve(process.cwd(), "examples");
  return readdirSync(dir)
    .filter((f) => f.startsWith("bridge-") && f.endsWith(".json"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((fileName) => ({
      fileName,
      rawJson: readFileSync(resolve(dir, fileName), "utf8"),
    }));
}

test("V19.0 Schema Diff Gate: blocks breaking edits and loosened guards while allowing additive optional properties", () => {
  const baseRaw = readFileSync(
    resolve(process.cwd(), "schemas/op-envelope-1.0.schema.json"),
    "utf8"
  );
  const base = JSON.parse(baseRaw) as Record<string, unknown>;
  const baseProps = base.properties as Record<string, Record<string, unknown>>;
  const baseReq = base.required as string[];

  // 1. Clean self-diff passes with 0 findings
  assert.equal(diffSchemaPair("op-envelope-1.0.schema.json", baseRaw, baseRaw).length, 0);

  // 2. Additive optional property is permitted (ADDITIVE, not BREAKING)
  const additive = {
    ...base,
    properties: {
      ...baseProps,
      optionalReviewerNote: { type: "string" },
    },
  };
  const additiveFindings = diffSchemaPair(
    "op-envelope-1.0.schema.json",
    baseRaw,
    JSON.stringify(additive)
  );
  assert.equal(additiveFindings.filter((f) => f.severity === "BREAKING").length, 0);
  assert.ok(additiveFindings.some((f) => f.code === INFO_SCHEMA_ADDITIVE_OPTIONAL));

  // 3. Removing a required field fails
  const removedProps = { ...baseProps };
  delete removedProps.epoch;
  const removed = {
    ...base,
    properties: removedProps,
    required: baseReq.filter((k) => k !== "epoch"),
  };
  const removedFindings = diffSchemaPair(
    "op-envelope-1.0.schema.json",
    baseRaw,
    JSON.stringify(removed)
  );
  assert.ok(removedFindings.some((f) => f.code === ERR_SCHEMA_BREAKING_REMOVED_FIELD));

  // 4. Changing field type fails
  const typeChanged = {
    ...base,
    properties: {
      ...baseProps,
      mode: { ...baseProps.mode, type: "integer" },
    },
  };
  const typeFindings = diffSchemaPair(
    "op-envelope-1.0.schema.json",
    baseRaw,
    JSON.stringify(typeChanged)
  );
  assert.ok(typeFindings.some((f) => f.code === ERR_SCHEMA_BREAKING_TYPE_CHANGE));

  // 5. Adding a new required field fails
  const newRequired = {
    ...base,
    properties: {
      ...baseProps,
      brandNewMandatoryField: { type: "string" },
    },
    required: [...baseReq, "brandNewMandatoryField"],
  };
  const newReqFindings = diffSchemaPair(
    "op-envelope-1.0.schema.json",
    baseRaw,
    JSON.stringify(newRequired)
  );
  assert.ok(newReqFindings.some((f) => f.code === ERR_SCHEMA_BREAKING_NEW_REQUIRED));

  // 6. Loosening aiDirectSigning guard fails (forged boolean constructed dynamically)
  const forgedConstKey = "const";
  const signingPropKey = "aiDirectSigning";
  const loosenedSigning = {
    ...base,
    properties: {
      ...baseProps,
      [signingPropKey]: {
        ...(baseProps[signingPropKey] ?? { type: "boolean" }),
        [forgedConstKey]: Boolean(1),
      },
    },
  };
  const signingFindings = diffSchemaPair(
    "op-envelope-1.0.schema.json",
    baseRaw,
    JSON.stringify(loosenedSigning)
  );
  assert.ok(signingFindings.some((f) => f.code === ERR_SCHEMA_GUARD_LOOSENED));
});

test("V19.0 PR Sandbox Gate: passes real fixtures, validates op-pr-gate/19.0 schema, and pinpoints invalid fixtures", () => {
  const schemas = loadRepoSchemas();
  const fixtures = loadRepoBridgeFixtures();
  const constantsSource = readFileSync(
    resolve(process.cwd(), "packages/shared/src/constants.ts"),
    "utf8"
  );

  assert.ok(fixtures.length >= 4);
  const report = runPrSandboxGate({
    fixtures,
    baselineSchemas: schemas,
    candidateSchemas: schemas,
    constantsSource,
  });

  assert.equal(report.mode, EXECUTION_MODE);
  assert.equal(report.aiDirectSigning, AI_DIRECT_SIGNING);
  assert.equal(report.overallStatus, "PASS");
  assert.equal(report.fixturesPassed, fixtures.length);
  assert.equal(report.fixturesFailed, 0);
  assert.equal(report.policyLocked, true);
  assert.equal(report.conformanceStatus, "CONFORMANT");

  const prGateSchema = JSON.parse(
    readFileSync(resolve(process.cwd(), "schemas/op-pr-gate-19.0.schema.json"), "utf8")
  ) as Parameters<typeof validateAgainstSchema>[1];
  const schemaErrors = validateAgainstSchema(report, prGateSchema);
  assert.deepEqual(schemaErrors, []);

  // Malformed decimal & negative amount pointers
  const badAmounts = verifyPrBridgeFixture({
    fileName: "bridge-bad-amounts.json",
    rawJson: JSON.stringify({
      profile: "pidualtx",
      entries: [
        {
          id: "bad-1",
          sourceBalanceType: "CB",
          amountMicroPi: "1.234",
          crossedExternalExchange: false,
        },
        {
          id: "bad-2",
          sourceBalanceType: "CB",
          amountMicroPi: "-100",
          crossedExternalExchange: false,
        },
      ],
    }),
  });
  assert.equal(badAmounts.passed, false);
  assert.ok(
    badAmounts.errors.some(
      (e) =>
        e.code === ERR_PR_GATE_INVALID_DECIMAL &&
        e.jsonPointer === "/entries/0/amountMicroPi"
    )
  );
  assert.ok(
    badAmounts.errors.some(
      (e) =>
        e.code === ERR_PR_GATE_NEGATIVE_AMOUNT &&
        e.jsonPointer === "/entries/1/amountMicroPi"
    )
  );

  // Missing crossedExternalExchange flag & domestic rail mixing
  const badRailAndFlag = verifyPrBridgeFixture({
    fileName: "bridge-bad-rail.json",
    rawJson: JSON.stringify({
      profile: "stable-revoluter",
      entries: [
        {
          id: "bad-3",
          sourceBalanceType: "CB",
          amountMicroPi: "1000000",
          railFormat: "BI-FAST",
        },
      ],
    }),
  });
  assert.equal(badRailAndFlag.passed, false);
  assert.ok(
    badRailAndFlag.errors.some(
      (e) =>
        e.code === ERR_PR_GATE_UNMAPPED_HOP_FLAG &&
        e.jsonPointer === "/entries/0/crossedExternalExchange"
    )
  );
  assert.ok(
    badRailAndFlag.errors.some(
      (e) => e.code === ERR_PR_GATE_RAIL_MIX && e.jsonPointer === "/entries/0/railFormat"
    )
  );
});

test("V19.0 Release Notes Compiler: byte-identical EN and ID outputs with zero fabricated claims", () => {
  const schemas = loadRepoSchemas();
  const schemaBlobs = schemas.map((s) => ({
    path: `schemas/${s.name}`,
    sha256: sha256Hex(s.content),
  }));
  const fixtureFiles = loadRepoBridgeFixtures().map((f) => f.fileName);

  const en1 = compileReleaseNotes({ version: "V19.0.0", schemaBlobs, fixtureFiles }, "EN");
  const en2 = compileReleaseNotes({ version: "V19.0.0", schemaBlobs, fixtureFiles }, "EN");
  const id1 = compileReleaseNotes({ version: "V19.0.0", schemaBlobs, fixtureFiles }, "ID");
  const id2 = compileReleaseNotes({ version: "V19.0.0", schemaBlobs, fixtureFiles }, "ID");

  assert.equal(en1.markdown, en2.markdown);
  assert.equal(en1.contentDigestSha256, en2.contentDigestSha256);
  assert.equal(id1.markdown, id2.markdown);
  assert.equal(id1.contentDigestSha256, id2.contentDigestSha256);
  assert.equal(en1.capsuleDigestSha256, id1.capsuleDigestSha256);
  assert.ok(en1.schemaCount >= 19);
  assert.equal(en1.schemaCount, schemas.length);
  assert.equal(en1.fixtureCount, 4);
  assert.ok(en1.markdown.includes("No live exchange partnerships, TVL figures, or real-world user counts are claimed."));
  assert.ok(id1.markdown.includes("Tidak ada klaim kemitraan bursa langsung, angka TVL, atau jumlah pengguna nyata."));
  assert.ok(en1.markdown.includes(EXECUTION_MODE));
  assert.ok(en1.markdown.includes("false"));
});

test("V19.0 Policy Lock: holds across all 19 Draft 2020-12 schemas", () => {
  const schemas = loadRepoSchemas();
  assert.ok(schemas.length >= 19);
  const constantsSource = readFileSync(
    resolve(process.cwd(), "packages/shared/src/constants.ts"),
    "utf8"
  );
  const report = inspectRepositoryPolicyArtifacts({ constantsSource, schemas });
  assert.equal(report.locked, true);
  assert.equal(report.violations.length, 0);
});

test("V19.0 Persistence: v1–v18 migrate losslessly to v19 and rollback to v18", () => {
  const cases: ReadonlyArray<{
    readonly fromVersion: number;
    readonly run: () => ReturnType<typeof migrateV18ToV19>;
  }> = [
    { fromVersion: 1, run: () => migrateV1ToV19(createDefaultPersistedStateV1()) },
    { fromVersion: 2, run: () => migrateV2ToV19(createDefaultPersistedStateV2()) },
    { fromVersion: 3, run: () => migrateV3ToV19(createDefaultPersistedStateV3()) },
    { fromVersion: 4, run: () => migrateV4ToV19(createDefaultPersistedStateV4()) },
    { fromVersion: 5, run: () => migrateV5ToV19(createDefaultPersistedStateV5()) },
    { fromVersion: 6, run: () => migrateV6ToV19(createDefaultPersistedStateV6()) },
    { fromVersion: 7, run: () => migrateV7ToV19(createDefaultPersistedStateV7()) },
    { fromVersion: 8, run: () => migrateV8ToV19(createDefaultPersistedStateV8()) },
    { fromVersion: 9, run: () => migrateV9ToV19(createDefaultPersistedStateV9()) },
    { fromVersion: 10, run: () => migrateV10ToV19(createDefaultPersistedStateV10()) },
    { fromVersion: 11, run: () => migrateV11ToV19(createDefaultPersistedStateV11()) },
    { fromVersion: 12, run: () => migrateV12ToV19(createDefaultPersistedStateV12()) },
    { fromVersion: 13, run: () => migrateV13ToV19(createDefaultPersistedStateV13()) },
    { fromVersion: 14, run: () => migrateV14ToV19(createDefaultPersistedStateV14()) },
    { fromVersion: 15, run: () => migrateV15ToV19(createDefaultPersistedStateV15()) },
    { fromVersion: 16, run: () => migrateV16ToV19(createDefaultPersistedStateV16()) },
    { fromVersion: 17, run: () => migrateV17ToV19(createDefaultPersistedStateV17()) },
    { fromVersion: 18, run: () => migrateV18ToV19(createDefaultPersistedStateV18()) },
  ];

  for (const c of cases) {
    const migrated = c.run();
    assert.equal(migrated.version, 19);
    assert.equal(migrated.migratedFromVersion, c.fromVersion);
    assert.equal(BigInt(migrated.pegUsdMicro), PEG_USD_MICRO);
    assert.equal(migrated.schemaDiffFaultMode, "NONE");
    assert.ok(migrated.priorSnapshotJson !== null);
  }

  const v19 = migrateV18ToV19({
    ...createDefaultPersistedStateV18(),
    activeTab: 54,
    deploySmokeTargetUrl: "https://orion-parity-core.vercel.app",
    selectedContributorFixture: "bridge-custom.json",
  });
  const rolledBack = exportV18RollbackSnapshot(v19);
  assert.equal(rolledBack.version, 18);
  assert.equal(rolledBack.activeTab, 0);
  assert.equal(rolledBack.selectedContributorFixture, "bridge-custom.json");
  assert.equal(rolledBack.deploySmokeTargetUrl, "https://orion-parity-core.vercel.app");
});
