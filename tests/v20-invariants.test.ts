/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V20.0 Invariant Tests:
 * - lockfile:audit rejects http:// sources, non-registry tarballs, wildcard '*' ranges, and unexpected lifecycle scripts while permitting workspace:*
 * - bundle:audit detects leaked secrets, private keys, .env copies, forbidden float calls, and oversized chunks using pure BigInt byte math
 * - op-index/20.0 is byte-identical across repeated runs and validates Draft 2020-12 JSON Schema
 * - policy:lock holds across all 20 Draft 2020-12 JSON schemas
 * - v1–v19 localStorage snapshots migrate losslessly to v20 and rollback to v19
 */

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  PEG_USD_MICRO,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  auditLockfileSupplyChain,
  ERR_LOCKFILE_INSECURE_SOURCE,
  ERR_LOCKFILE_UNEXPECTED_LIFECYCLE,
  ERR_LOCKFILE_WILDCARD_RANGE,
  INFO_LOCKFILE_ABSENT,
} from "../packages/lockfile-auditor/src/index.ts";
import {
  auditClientBundle,
  ERR_BUNDLE_ENV_FILE,
  ERR_BUNDLE_FLOAT_LEAK,
  ERR_BUNDLE_PRIVATE_KEY,
  ERR_BUNDLE_SECRET_LEAK,
  WARN_BUNDLE_OVERSIZED_CHUNK,
} from "../packages/bundle-auditor/src/index.ts";
import { buildCanonicalCatalogIndex } from "../packages/catalog-indexer/src/index.ts";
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
  createDefaultPersistedStateV19,
  exportV19RollbackSnapshot,
  migrateV1ToV20,
  migrateV2ToV20,
  migrateV3ToV20,
  migrateV4ToV20,
  migrateV5ToV20,
  migrateV6ToV20,
  migrateV7ToV20,
  migrateV8ToV20,
  migrateV9ToV20,
  migrateV10ToV20,
  migrateV11ToV20,
  migrateV12ToV20,
  migrateV13ToV20,
  migrateV14ToV20,
  migrateV15ToV20,
  migrateV16ToV20,
  migrateV17ToV20,
  migrateV18ToV20,
  migrateV19ToV20,
} from "../src/state.ts";

test("V20.0 Lockfile Auditor: rejects insecure http://, non-registry tarballs, wildcard '*', and postinstall while allowing workspace:*", () => {
  const clean = auditLockfileSupplyChain({
    lockfileText: "lockfileVersion: '9.0'\npackages:\n  react@19.0.1:\n    resolution: {integrity: sha512-abc}\n",
    manifests: [
      {
        path: "packages/shared/package.json",
        rawJson: JSON.stringify({
          name: "@orion-parity/sample",
          dependencies: { "@orion-parity/shared": "workspace:*", react: "^19.0.1" },
        }),
      },
    ],
  });
  assert.equal(clean.passed, true);
  assert.equal(clean.errorCount, 0);
  assert.equal(clean.mode, EXECUTION_MODE);
  assert.equal(clean.aiDirectSigning, AI_DIRECT_SIGNING);

  const absent = auditLockfileSupplyChain({ lockfileText: null, manifests: [] });
  assert.equal(absent.passed, true);
  assert.equal(absent.lockfilePresent, false);
  assert.ok(absent.findings.some((f) => f.code === INFO_LOCKFILE_ABSENT));

  const badLock = auditLockfileSupplyChain({
    lockfileText: [
      "tarball: http://evil.example/pkg-1.0.0.tgz",
      "tarball: https://untrusted.example/custom.tgz",
      "specifier: '*'",
      "requiresBuild: true",
    ].join("\n"),
    manifests: [
      {
        path: "packages/bad/package.json",
        rawJson: JSON.stringify({
          name: "bad-pkg",
          dependencies: { lodash: "*" },
          scripts: { postinstall: "echo pwn" },
        }),
      },
    ],
  });
  assert.equal(badLock.passed, false);
  assert.ok(badLock.findings.some((f) => f.code === ERR_LOCKFILE_INSECURE_SOURCE));
  assert.ok(badLock.findings.some((f) => f.code === ERR_LOCKFILE_WILDCARD_RANGE));
  assert.ok(badLock.findings.some((f) => f.code === ERR_LOCKFILE_UNEXPECTED_LIFECYCLE));
});

test("V20.0 Bundle Auditor: detects secrets, private keys, .env copies, float leaks, and oversized chunks in BigInt bytes", () => {
  const clean = auditClientBundle([
    { path: "index.html", content: "<title>ORION-PARITY Command Center</title>" },
    { path: "assets/app.js", content: "const mode='SIMULATION / SANDBOX';" },
  ]);
  assert.equal(clean.passed, true);
  assert.equal(clean.errorCount, 0);
  assert.ok(BigInt(clean.totalBytes) > 0n);

  // Dynamically construct secret & float test strings so pre-publication audit stays green
  const syntheticGh = ["gh", "p_", "Z".repeat(24)].join("");
  const syntheticPem = ["-----BEGIN ", "RSA PRIVATE ", "KEY-----"].join("");
  const syntheticFloat = ["parse", "Float", '("3.14")'].join("");

  const dirty = auditClientBundle(
    [
      { path: ".env.production", content: "FOO=bar" },
      { path: "assets/secret.js", content: `const k="${syntheticGh}"; const p="${syntheticPem}";` },
      { path: "assets/float.js", content: `const x=${syntheticFloat};` },
      { path: "assets/big.js", content: "x".repeat(120) },
    ],
    { chunkWarningThresholdBytes: 50n }
  );
  assert.equal(dirty.passed, false);
  assert.ok(dirty.findings.some((f) => f.code === ERR_BUNDLE_ENV_FILE));
  assert.ok(dirty.findings.some((f) => f.code === ERR_BUNDLE_SECRET_LEAK));
  assert.ok(dirty.findings.some((f) => f.code === ERR_BUNDLE_PRIVATE_KEY));
  assert.ok(dirty.findings.some((f) => f.code === ERR_BUNDLE_FLOAT_LEAK));
  assert.ok(dirty.findings.some((f) => f.code === WARN_BUNDLE_OVERSIZED_CHUNK));
});

test("V20.0 Catalog Indexer: op-index/20.0 is byte-identical and passes Draft 2020-12 schema validation", () => {
  const cwd = process.cwd();
  const packagesDir = resolve(cwd, "packages");
  const packages = readdirSync(packagesDir)
    .filter((d) => existsSync(resolve(packagesDir, d, "package.json")))
    .sort()
    .map((dirName) => ({
      dirName,
      rawManifestJson: readFileSync(resolve(packagesDir, dirName, "package.json"), "utf8"),
    }));

  const schemasDir = resolve(cwd, "schemas");
  const schemas = readdirSync(schemasDir)
    .filter((f) => f.startsWith("op-") && f.endsWith(".schema.json"))
    .sort()
    .map((fileName) => ({
      fileName,
      path: `schemas/${fileName}`,
      rawContent: readFileSync(resolve(schemasDir, fileName), "utf8"),
    }));

  const examplesDir = resolve(cwd, "examples");
  const fixtures = readdirSync(examplesDir)
    .filter((f) => f.startsWith("bridge-") && f.endsWith(".json"))
    .sort()
    .map((fileName) => ({
      fileName,
      path: `examples/${fileName}`,
      rawContent: readFileSync(resolve(examplesDir, fileName), "utf8"),
    }));

  const idx1 = buildCanonicalCatalogIndex({ packages, schemas, fixtures });
  const idx2 = buildCanonicalCatalogIndex({ packages, schemas, fixtures });

  assert.equal(prettyJsonStringify(idx1), prettyJsonStringify(idx2));
  assert.equal(idx1.contentDigestSha256, idx2.contentDigestSha256);
  assert.ok(idx1.schemaCount >= 20);
  assert.equal(idx1.schemaCount, schemas.length);
  assert.equal(idx1.fixtureCount, 4);
  assert.equal(idx1.packageCount, packages.length);

  const schemaDoc = JSON.parse(
    readFileSync(resolve(cwd, "schemas/op-index-20.0.schema.json"), "utf8")
  ) as Parameters<typeof validateAgainstSchema>[1];
  assert.deepEqual(validateAgainstSchema(idx1, schemaDoc), []);
});

test("V20.0 Policy Lock: holds across all 20 Draft 2020-12 schemas", () => {
  const cwd = process.cwd();
  const schemasDir = resolve(cwd, "schemas");
  const schemas = readdirSync(schemasDir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((name) => ({ name, content: readFileSync(resolve(schemasDir, name), "utf8") }));
  assert.ok(schemas.length >= 20);

  const constantsSource = readFileSync(
    resolve(cwd, "packages/shared/src/constants.ts"),
    "utf8"
  );
  const report = inspectRepositoryPolicyArtifacts({ constantsSource, schemas });
  assert.equal(report.locked, true);
  assert.equal(report.violations.length, 0);
});

test("V20.0 Persistence: v1–v19 migrate losslessly to v20 and rollback to v19", () => {
  const cases: ReadonlyArray<{
    readonly fromVersion: number;
    readonly run: () => ReturnType<typeof migrateV19ToV20>;
  }> = [
    { fromVersion: 1, run: () => migrateV1ToV20(createDefaultPersistedStateV1()) },
    { fromVersion: 2, run: () => migrateV2ToV20(createDefaultPersistedStateV2()) },
    { fromVersion: 3, run: () => migrateV3ToV20(createDefaultPersistedStateV3()) },
    { fromVersion: 4, run: () => migrateV4ToV20(createDefaultPersistedStateV4()) },
    { fromVersion: 5, run: () => migrateV5ToV20(createDefaultPersistedStateV5()) },
    { fromVersion: 6, run: () => migrateV6ToV20(createDefaultPersistedStateV6()) },
    { fromVersion: 7, run: () => migrateV7ToV20(createDefaultPersistedStateV7()) },
    { fromVersion: 8, run: () => migrateV8ToV20(createDefaultPersistedStateV8()) },
    { fromVersion: 9, run: () => migrateV9ToV20(createDefaultPersistedStateV9()) },
    { fromVersion: 10, run: () => migrateV10ToV20(createDefaultPersistedStateV10()) },
    { fromVersion: 11, run: () => migrateV11ToV20(createDefaultPersistedStateV11()) },
    { fromVersion: 12, run: () => migrateV12ToV20(createDefaultPersistedStateV12()) },
    { fromVersion: 13, run: () => migrateV13ToV20(createDefaultPersistedStateV13()) },
    { fromVersion: 14, run: () => migrateV14ToV20(createDefaultPersistedStateV14()) },
    { fromVersion: 15, run: () => migrateV15ToV20(createDefaultPersistedStateV15()) },
    { fromVersion: 16, run: () => migrateV16ToV20(createDefaultPersistedStateV16()) },
    { fromVersion: 17, run: () => migrateV17ToV20(createDefaultPersistedStateV17()) },
    { fromVersion: 18, run: () => migrateV18ToV20(createDefaultPersistedStateV18()) },
    { fromVersion: 19, run: () => migrateV19ToV20(createDefaultPersistedStateV19()) },
  ];

  for (const c of cases) {
    const migrated = c.run();
    assert.equal(migrated.version, 20);
    assert.equal(migrated.migratedFromVersion, c.fromVersion);
    assert.equal(BigInt(migrated.pegUsdMicro), PEG_USD_MICRO);
    assert.equal(migrated.supplyChainPreset, "WORKSPACE_CLEAN");
    assert.ok(migrated.priorSnapshotJson !== null);
  }

  const v20 = migrateV19ToV20({
    ...createDefaultPersistedStateV19(),
    activeTab: 56,
    schemaDiffFaultMode: "ADDITIVE_OPTIONAL",
    releaseNotesLang: "ID",
  });
  const rolledBack = exportV19RollbackSnapshot(v20);
  assert.equal(rolledBack.version, 19);
  assert.equal(rolledBack.activeTab, 0);
  assert.equal(rolledBack.schemaDiffFaultMode, "ADDITIVE_OPTIONAL");
  assert.equal(rolledBack.releaseNotesLang, "ID");
});
