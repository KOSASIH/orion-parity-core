/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V18.0 Invariant Tests:
 * - op-deploy-smoke/18.0 schema validation, boundary marker enforcement, secret & float scan rejection
 * - Contributor harness validates all four examples/bridge-*.json fixtures and rejects attacks
 * - Built client assets (when present) contain zero secret patterns or forbidden float calls
 * - Policy Lock holds across all 18 schemas (including op-capsule-14.0 and op-deploy-smoke-18.0)
 * - Lossless localStorage migrations v1-v17 -> v18 with v17 rollback snapshot
 */

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  PEG_USD_MICRO,
} from "../packages/shared/src/index.ts";
import {
  ERR_DEPLOY_FLOAT_LEAK,
  ERR_DEPLOY_MARKER_MISSING,
  ERR_DEPLOY_SECRET_LEAK,
  evaluateDeploySmoke,
  scanAssetsForFloatCalls,
  scanAssetsForSecrets,
} from "../packages/deploy-smoke/src/index.ts";
import {
  buildPrChecklistMarkdown,
  type ContributorFixtureInput,
  runContributorHarness,
  verifyContributorFixture,
} from "../packages/contributor-harness/src/index.ts";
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
  exportV17RollbackSnapshot,
  migrateV1ToV18,
  migrateV2ToV18,
  migrateV3ToV18,
  migrateV4ToV18,
  migrateV5ToV18,
  migrateV6ToV18,
  migrateV7ToV18,
  migrateV8ToV18,
  migrateV9ToV18,
  migrateV10ToV18,
  migrateV11ToV18,
  migrateV12ToV18,
  migrateV13ToV18,
  migrateV14ToV18,
  migrateV15ToV18,
  migrateV16ToV18,
  migrateV17ToV18,
} from "../src/state.ts";

function collectTextAssets(dir: string, baseDir = dir): Array<{ path: string; content: string }> {
  const out: Array<{ path: string; content: string }> = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...collectTextAssets(full, baseDir));
      continue;
    }
    if (/\.(html|js|mjs|css|json|txt)$/i.test(name) && st.size <= 5_000_000) {
      out.push({
        path: full.slice(baseDir.length + 1).replace(/\\/g, "/"),
        content: readFileSync(full, "utf8"),
      });
    }
  }
  return out;
}

test("V18.0 Deploy Smoke: op-deploy-smoke/18.0 validates schema and detects markers, secrets, and floats", () => {
  const schema = JSON.parse(
    readFileSync(resolve(process.cwd(), "schemas/op-deploy-smoke-18.0.schema.json"), "utf8")
  ) as Parameters<typeof validateAgainstSchema>[1];

  const clean = evaluateDeploySmoke({
    target: "web/dist",
    targetKind: "LOCAL_DIST",
    sourceLabel: "SANDBOX_DETERMINISTIC",
    assets: [
      {
        path: "index.html",
        content: "<title>ORION-PARITY Command Center</title>",
      },
      {
        path: "assets/app.js",
        content: `const m="${EXECUTION_MODE}"; const k="AI_DIRECT_SIGNING=${String(AI_DIRECT_SIGNING)}";`,
      },
    ],
    headers: {
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "DENY",
    },
    strictHeaders: true,
  });

  assert.equal(clean.overallStatus, "PASS");
  assert.equal(clean.aiDirectSigning, false);
  assert.deepEqual(validateAgainstSchema(clean, schema), []);

  // Missing boundary marker triggers ERR_DEPLOY_MARKER_MISSING
  const missingMarker = evaluateDeploySmoke({
    target: "web/dist",
    targetKind: "LOCAL_DIST",
    sourceLabel: "SANDBOX_DETERMINISTIC",
    assets: [{ path: "index.html", content: "<html><body>Empty</body></html>" }],
  });
  assert.equal(missingMarker.overallStatus, "FAIL");
  assert.ok(missingMarker.findings.some((f) => f.code === ERR_DEPLOY_MARKER_MISSING));

  // Synthetic secret pattern constructed dynamically triggers ERR_DEPLOY_SECRET_LEAK
  const syntheticPemHeader = ["-----BEGIN ", "RSA ", "PRIVATE KEY-----"].join("");
  const secretHit = evaluateDeploySmoke({
    target: "web/dist",
    targetKind: "LOCAL_DIST",
    sourceLabel: "SANDBOX_DETERMINISTIC",
    assets: [
      {
        path: "assets/leak.js",
        content: `ORION-PARITY Command Center ${EXECUTION_MODE} AI_DIRECT_SIGNING ${syntheticPemHeader}`,
      },
    ],
  });
  assert.equal(secretHit.overallStatus, "FAIL");
  assert.ok(secretHit.findings.some((f) => f.code === ERR_DEPLOY_SECRET_LEAK));

  // Synthetic float call constructed dynamically triggers ERR_DEPLOY_FLOAT_LEAK
  const syntheticFloat = ["parse", "Float", "('1.25')"].join("");
  const floatHit = evaluateDeploySmoke({
    target: "web/dist",
    targetKind: "LOCAL_DIST",
    sourceLabel: "SANDBOX_DETERMINISTIC",
    assets: [
      {
        path: "assets/float.js",
        content: `ORION-PARITY Command Center ${EXECUTION_MODE} AI_DIRECT_SIGNING ${syntheticFloat}`,
      },
    ],
  });
  assert.equal(floatHit.overallStatus, "FAIL");
  assert.ok(floatHit.findings.some((f) => f.code === ERR_DEPLOY_FLOAT_LEAK));
});

test("V18.0 Deploy Smoke: built client bundle (if present) has zero secrets and zero forbidden float calls", () => {
  const distDir = resolve(process.cwd(), "web/dist");
  if (!existsSync(distDir)) {
    return;
  }
  const assets = collectTextAssets(distDir);
  assert.ok(assets.length > 0);
  assert.deepEqual(scanAssetsForSecrets(assets), []);
  assert.deepEqual(scanAssetsForFloatCalls(assets), []);
  const report = evaluateDeploySmoke({
    target: "web/dist",
    targetKind: "LOCAL_DIST",
    sourceLabel: "SANDBOX_DETERMINISTIC",
    assets,
  });
  assert.equal(report.overallStatus, "PASS");
});

test("V18.0 Contributor Harness: validates all four examples/bridge-*.json fixtures and blocks bad payloads", () => {
  const examplesDir = resolve(process.cwd(), "examples");
  const requiredFiles = [
    "bridge-pidualtx.json",
    "bridge-aether-pi.json",
    "bridge-stable-revoluter.json",
    "bridge-custom.json",
  ];
  const fixtures: ContributorFixtureInput[] = requiredFiles.map((fileName) => ({
    fileName,
    rawJson: readFileSync(resolve(examplesDir, fileName), "utf8"),
  }));

  const report = runContributorHarness(fixtures);
  assert.equal(report.overallStatus, "PASS");
  assert.equal(report.fixturesChecked, 4);
  assert.equal(report.fixturesPassed, 4);
  assert.equal(report.conformanceStatus, "CONFORMANT");
  assert.equal(report.aiDirectSigning, false);

  const checklist = buildPrChecklistMarkdown(report);
  assert.ok(checklist.includes("bridge-pidualtx.json"));
  assert.ok(checklist.includes(report.contentDigestSha256));

  // Malformed decimal rejected
  const badDecimal = verifyContributorFixture({
    fileName: "bad-decimal.json",
    rawJson: JSON.stringify({
      batchId: "BAD-DEC",
      aiDirectSigning: false,
      legs: [{ legId: "L1", balanceType: "CB", amountPi: "1.1234567" }],
    }),
  });
  assert.equal(badDecimal.passed, false);
  assert.ok(badDecimal.errors.some((e) => e.code === "ERR_CONTRIB_MALFORMED_DECIMAL"));

  // Negative amount rejected
  const badNeg = verifyContributorFixture({
    fileName: "bad-neg.json",
    rawJson: JSON.stringify({
      batchId: "BAD-NEG",
      aiDirectSigning: false,
      legs: [{ legId: "L2", balanceType: "CB", amountPi: "-2.0" }],
    }),
  });
  assert.equal(badNeg.passed, false);
  assert.ok(badNeg.errors.some((e) => e.code === "ERR_CONTRIB_NEGATIVE_AMOUNT"));

  // mPI -> sPI promotion rejected
  const badPromo = verifyContributorFixture({
    fileName: "bridge-aether-pi.json",
    rawJson: JSON.stringify({
      batchId: "BAD-PROMO",
      profile: "aether-pi",
      aiDirectSigning: false,
      legs: [
        {
          legId: "L3",
          balanceType: "mPI",
          targetBalanceType: "sPI",
          amountPi: "1.000000",
          hopType: "ATTEMPT_PROMOTION_CB",
        },
      ],
    }),
  });
  assert.equal(badPromo.passed, false);
  assert.ok(badPromo.errors.some((e) => e.code === "ERR_DIODE_IRREVERSIBLE_PROMOTION"));

  // Unseparated domestic fiat rail rejected
  const badRail = verifyContributorFixture({
    fileName: "bad-rail.json",
    rawJson: JSON.stringify({
      batchId: "BAD-RAIL",
      aiDirectSigning: false,
      railFormat: "QRIS",
      legs: [{ legId: "L4", balanceType: "CB", amountPi: "1.000000" }],
    }),
  });
  assert.equal(badRail.passed, false);
  assert.ok(badRail.errors.some((e) => e.code === "ERR_CONTRIB_RAIL_MIX"));
});

test("V18.0 Policy Lock holds across all 18 schemas", () => {
  const cwd = process.cwd();
  const constantsSource = readFileSync(
    resolve(cwd, "packages/shared/src/constants.ts"),
    "utf8"
  );
  const schemas = readdirSync(resolve(cwd, "schemas"))
    .filter((f) => f.endsWith(".schema.json"))
    .sort()
    .map((name) => ({
      name,
      content: readFileSync(resolve(cwd, "schemas", name), "utf8"),
    }));
  const report = inspectRepositoryPolicyArtifacts({ constantsSource, schemas });
  assert.equal(report.locked, true);
  assert.equal(report.violations.length, 0);
  assert.ok(report.schemasInspected >= 18);
});

test("V18.0 State Migrations: v1-v17 migrate losslessly to v18 and rollback to v17", () => {
  const migrations = [
    { from: 1, out: migrateV1ToV18({ ...createDefaultPersistedStateV1(), activeAmountMicroPi: "7100001" }) },
    { from: 2, out: migrateV2ToV18({ ...createDefaultPersistedStateV2(), activeAmountMicroPi: "7100002" }) },
    { from: 3, out: migrateV3ToV18({ ...createDefaultPersistedStateV3(), activeAmountMicroPi: "7100003" }) },
    { from: 4, out: migrateV4ToV18({ ...createDefaultPersistedStateV4(), activeAmountMicroPi: "7100004" }) },
    { from: 5, out: migrateV5ToV18({ ...createDefaultPersistedStateV5(), activeAmountMicroPi: "7100005" }) },
    { from: 6, out: migrateV6ToV18({ ...createDefaultPersistedStateV6(), activeAmountMicroPi: "7100006" }) },
    { from: 7, out: migrateV7ToV18({ ...createDefaultPersistedStateV7(), activeAmountMicroPi: "7100007" }) },
    { from: 8, out: migrateV8ToV18({ ...createDefaultPersistedStateV8(), activeAmountMicroPi: "7100008" }) },
    { from: 9, out: migrateV9ToV18({ ...createDefaultPersistedStateV9(), activeAmountMicroPi: "7100009" }) },
    { from: 10, out: migrateV10ToV18({ ...createDefaultPersistedStateV10(), activeAmountMicroPi: "7100010" }) },
    { from: 11, out: migrateV11ToV18({ ...createDefaultPersistedStateV11(), activeAmountMicroPi: "7100011" }) },
    { from: 12, out: migrateV12ToV18({ ...createDefaultPersistedStateV12(), activeAmountMicroPi: "7100012" }) },
    { from: 13, out: migrateV13ToV18({ ...createDefaultPersistedStateV13(), activeAmountMicroPi: "7100013" }) },
    { from: 14, out: migrateV14ToV18({ ...createDefaultPersistedStateV14(), activeAmountMicroPi: "7100014" }) },
    { from: 15, out: migrateV15ToV18({ ...createDefaultPersistedStateV15(), activeAmountMicroPi: "7100015" }) },
    { from: 16, out: migrateV16ToV18({ ...createDefaultPersistedStateV16(), activeAmountMicroPi: "7100016" }) },
    { from: 17, out: migrateV17ToV18({ ...createDefaultPersistedStateV17(), activeAmountMicroPi: "7100017" }) },
  ];

  for (const m of migrations) {
    assert.equal(m.out.version, 18);
    assert.equal(m.out.migratedFromVersion, m.from);
    assert.equal(m.out.activeAmountMicroPi, String(7_100_000 + m.from));
    assert.equal(m.out.pegUsdMicro, PEG_USD_MICRO.toString(10));
    assert.equal(m.out.deploySmokeTargetUrl, "https://orion-parity-core.vercel.app");
    assert.equal(m.out.selectedContributorFixture, "bridge-pidualtx.json");
    assert.ok(m.out.priorSnapshotJson !== null);
  }

  const v18 = migrations[16]!.out;
  const rollback = exportV17RollbackSnapshot({ ...v18, activeTab: 52 });
  assert.equal(rollback.version, 17);
  assert.equal(rollback.activeTab, 0);
  assert.equal(rollback.activeAmountMicroPi, "7100017");
});
