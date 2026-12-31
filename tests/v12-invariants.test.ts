/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V12.0 Cross-Project Conformance Passport, Dual-Value Merchant Catalog &
 * Interactive Open-Spec Portal invariant tests.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  OrionParityError,
  PEG_USD_MICRO,
} from "../packages/shared/src/index.ts";
import {
  createDefaultPassports,
  ERR_PASSPORT_AI_SIGNING_FORBIDDEN,
  ERR_PASSPORT_DIGEST_INVALID,
  ERR_PASSPORT_EXPIRED,
  ERR_PASSPORT_QUORUM_SHORTFALL,
  issueConformancePassport,
  PASSPORT_SCHEMA,
  verifyConformancePassport,
} from "../packages/conformance-passport/src/index.ts";
import {
  createDefaultMerchantCatalog,
  ERR_CATALOG_AI_SIGNING_FORBIDDEN,
  ERR_CATALOG_CIRCUIT_BREAKER_OPEN,
  evaluateMerchantCatalog,
  parseMerchantCatalogCsv,
} from "../packages/merchant-catalog/src/index.ts";
import {
  compileSpecPortalSnapshot,
  formatChecklistMarkdown,
} from "../packages/spec-portal/src/index.ts";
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
  exportV11RollbackSnapshot,
  migrateV1ToV12,
  migrateV2ToV12,
  migrateV3ToV12,
  migrateV4ToV12,
  migrateV5ToV12,
  migrateV6ToV12,
  migrateV7ToV12,
  migrateV8ToV12,
  migrateV9ToV12,
  migrateV10ToV12,
  migrateV11ToV12,
} from "../src/state.ts";

test("V12 guardrails lock EXECUTION_MODE and AI_DIRECT_SIGNING = false", () => {
  assert.equal(EXECUTION_MODE, "SIMULATION / SANDBOX");
  assert.equal(AI_DIRECT_SIGNING, false);
  assert.equal(PEG_USD_MICRO, 314_159_000_000n);
});

test("V12 op-passport/12.0 validates against Draft 2020-12 schema for all 4 profiles", () => {
  const schemaPath = path.resolve(
    process.cwd(),
    "schemas/op-passport-12.0.schema.json"
  );
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8")) as Record<
    string,
    unknown
  >;

  const passports = createDefaultPassports(1, 200);
  assert.equal(passports.length, 4);
  for (const p of passports) {
    assert.equal(p.schema, PASSPORT_SCHEMA);
    assert.equal(p.mode, "SIMULATION / SANDBOX");
    assert.equal(p.aiDirectSigning, false);
    assert.deepEqual(validateAgainstSchema(p, schema, "$"), []);
    const check = verifyConformancePassport(p, { currentEpoch: 12 });
    assert.equal(check.valid, true);
    assert.equal(check.quorumMet, true);
    assert.equal(check.digestMatch, true);
    assert.equal(check.expired, false);
  }
});

test("V12 conformance passport rejects expired, <3-reviewer, tampered, and AI-signed inputs", () => {
  const base = createDefaultPassports(10, 50)[0]!;

  // Expired
  const expired = verifyConformancePassport(base, { currentEpoch: 51 });
  assert.equal(expired.valid, false);
  assert.equal(expired.expired, true);
  assert.ok(expired.errorCodes.includes(ERR_PASSPORT_EXPIRED));

  // Not yet valid
  const early = verifyConformancePassport(base, { currentEpoch: 9 });
  assert.equal(early.valid, false);
  assert.equal(early.notYetValid, true);
  assert.ok(early.errorCodes.includes(ERR_PASSPORT_EXPIRED));

  // Quorum shortfall (< 3)
  const shortfall = issueConformancePassport({
    projectSlug: "two-reviewer-test",
    projectName: "Two Reviewer Test",
    adapterProfile: "custom",
    conformanceVenue: "WALLET_PROVIDER_SDK",
    approvedReviewerIds: ["HW-REV-01", "HW-REV-02"],
    validFromEpoch: 1,
    validUntilEpoch: 100,
  });
  const shortfallRes = verifyConformancePassport(shortfall, { currentEpoch: 10 });
  assert.equal(shortfallRes.valid, false);
  assert.equal(shortfallRes.quorumMet, false);
  assert.ok(shortfallRes.errorCodes.includes(ERR_PASSPORT_QUORUM_SHORTFALL));

  // Single-character digest tamper
  const tampered = { ...base, projectName: `${base.projectName}!` };
  const tamperRes = verifyConformancePassport(tampered, { currentEpoch: 12 });
  assert.equal(tamperRes.valid, false);
  assert.equal(tamperRes.digestMatch, false);
  assert.ok(tamperRes.errorCodes.includes(ERR_PASSPORT_DIGEST_INVALID));

  // Forged aiDirectSigning: true
  assert.throws(
    () =>
      issueConformancePassport({
        projectSlug: "ai-forged",
        projectName: "AI Forged",
        adapterProfile: "custom",
        conformanceVenue: "WALLET_PROVIDER_SDK",
        approvedReviewerIds: ["HW-REV-01", "HW-REV-02", "HW-REV-03"],
        validFromEpoch: 1,
        validUntilEpoch: 100,
        aiDirectSigning: true,
      }),
    (err: unknown) =>
      err instanceof OrionParityError &&
      err.code === ERR_PASSPORT_AI_SIGNING_FORBIDDEN
  );
});

test("V12 merchant catalog uses exact BigInt math and halts fiat quotes at 9,999 bps", () => {
  const items = createDefaultMerchantCatalog();
  const healthy = evaluateMerchantCatalog({
    items,
    verifiedReservesUsdMicro: 3_455_749_000_000n,
    circulatingCbLiabilitiesUsdMicro: 3_141_590_000_000n,
    marketSpotUsdMicro: 625_000n,
    marketSpotSourceLabel: "LIVE_PUBLIC_API",
  });

  // 1n micro-PI at PEG_USD_MICRO = 314_159_000_000n equals exactly 314_159n micro-USD
  const microLine = healthy.lines.find((line) => line.sku === "SANDBOX-ID-002");
  assert.ok(microLine);
  assert.equal(microLine.lineMicroPi, "1");
  assert.equal(microLine.cbReferenceUsdMicro, "314159");
  assert.equal(healthy.fiatCheckoutAllowed, true);
  assert.equal(healthy.domesticRailStatus, "SIMULATED_QUOTE_DECOUPLED");

  // Drop reserve coverage to exactly 9,999 bps
  const deficit = evaluateMerchantCatalog({
    items,
    verifiedReservesUsdMicro: 999_900_000_000n,
    circulatingCbLiabilitiesUsdMicro: 1_000_000_000_000n,
    marketSpotUsdMicro: null,
  });
  assert.equal(deficit.reserveCoverageBps, "9999");
  assert.equal(deficit.circuitBreakerState, "CIRCUIT_BREAKER_OPEN");
  assert.equal(deficit.fiatCheckoutAllowed, false);
  assert.equal(deficit.checkoutBlockCode, ERR_CATALOG_CIRCUIT_BREAKER_OPEN);
  assert.equal(deficit.domesticRailStatus, "BLOCKED_CIRCUIT_BREAKER_OPEN");
  assert.equal(deficit.marketSpotSourceLabel, "UNAVAILABLE");
  assert.equal(deficit.totalNcbMarketUsdMicro, null);

  // CSV parser preserves exact decimal strings as BigInt micro-PI
  const parsed = parseMerchantCatalogCsv(
    "sku,title,unit_price_pi,quantity,provenance_class\nCSV-1,Micro Test,0.000001,1,CB"
  );
  assert.equal(parsed[0]?.unitPriceMicroPi, "1");

  // Reject aiDirectSigning: true
  assert.throws(
    () =>
      evaluateMerchantCatalog({
        items,
        verifiedReservesUsdMicro: 3_455_749_000_000n,
        circulatingCbLiabilitiesUsdMicro: 3_141_590_000_000n,
        aiDirectSigning: true,
      }),
    (err: unknown) =>
      err instanceof OrionParityError &&
      err.code === ERR_CATALOG_AI_SIGNING_FORBIDDEN
  );
});

test("V12 spec portal compiles all 12 schemas and bilingual checklists", () => {
  const snapshot = compileSpecPortalSnapshot();
  assert.equal(snapshot.schema, "op-spec-portal/12.0");
  assert.equal(snapshot.aiDirectSigning, false);
  assert.equal(snapshot.schemaCount, 12);
  assert.equal(snapshot.canonicalConstants.pegUsdMicro, "314159000000");
  assert.equal(snapshot.contentDigestSha256.length, 64);

  const mdEn = formatChecklistMarkdown("EN");
  const mdId = formatChecklistMarkdown("ID");
  assert.ok(mdEn.includes("passport:verify"));
  assert.ok(mdId.includes("catalog:check"));
});

test("V12 lossless migrations from v1..v11 to v12 and v11 rollback snapshot", () => {
  const cases = [
    [1, migrateV1ToV12(createDefaultPersistedStateV1())],
    [2, migrateV2ToV12(createDefaultPersistedStateV2())],
    [3, migrateV3ToV12(createDefaultPersistedStateV3())],
    [4, migrateV4ToV12(createDefaultPersistedStateV4())],
    [5, migrateV5ToV12(createDefaultPersistedStateV5())],
    [6, migrateV6ToV12(createDefaultPersistedStateV6())],
    [7, migrateV7ToV12(createDefaultPersistedStateV7())],
    [8, migrateV8ToV12(createDefaultPersistedStateV8())],
    [9, migrateV9ToV12(createDefaultPersistedStateV9())],
    [10, migrateV10ToV12(createDefaultPersistedStateV10())],
    [11, migrateV11ToV12(createDefaultPersistedStateV11())],
  ] as const;

  for (const [fromVersion, migrated] of cases) {
    assert.equal(migrated.version, 12);
    assert.equal(migrated.migratedFromVersion, fromVersion);
    assert.equal(migrated.conformancePassports.length, 4);
    assert.equal(migrated.merchantCatalogItems.length, 3);
  }

  const v12 = migrateV11ToV12(createDefaultPersistedStateV11());
  const rollback = exportV11RollbackSnapshot(v12);
  assert.equal(rollback.version, 11);
});
