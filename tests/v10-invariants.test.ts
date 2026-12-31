/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V10.0 Invariant Tests:
 * 1. Pure-string decimal-to-BigInt parsing (zero IEEE-754 float math).
 * 2. Live public market feed adapter (LIVE_OK, honest FETCH_ERROR offline, schema, digest, URL guard).
 * 3. Real CSV/JSON dataset importer (CB->NCB taint, negative/malformed/AI-signing rejection, dual-book balance).
 * 4. Lossless V1–V9 -> V10 state migration and V9 rollback export.
 * 5. Formula-safe CSV export neutralization.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  DEFAULT_USD_IDR_RATE,
  PEG_USD_MICRO,
} from "../packages/shared/src/index.ts";
import {
  ERR_INVALID_DECIMAL_STRING,
  ERR_INVALID_ENDPOINT_URL,
  extractRawJsonDecimalToken,
  type FetchLike,
  fetchPublicMarketSnapshot,
  parseDecimalToMicroBigInt,
  parseDecimalToWholeBigInt,
  validatePublicEndpointUrl,
  verifyLiveFeedSnapshotDigest,
} from "../packages/live-feed-adapter/src/index.ts";
import {
  createSampleDatasetCsv,
  ERR_IMPORT_AI_SIGNING_FORBIDDEN,
  ERR_IMPORT_NEGATIVE_OR_ZERO_AMOUNT,
  parseAndValidateDataset,
} from "../packages/dataset-importer/src/index.ts";
import { computeBookTrialBalance } from "../packages/dual-ledger/src/index.ts";
import { escapeSafeCsvCell } from "../packages/app-runtime/src/index.ts";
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
  exportV9RollbackSnapshot,
  migrateV1ToV10,
  migrateV2ToV10,
  migrateV3ToV10,
  migrateV4ToV10,
  migrateV5ToV10,
  migrateV6ToV10,
  migrateV7ToV10,
  migrateV8ToV10,
  migrateV9ToV10,
} from "../src/state.ts";
import { validateAgainstSchema } from "../scripts/validate-schema.ts";

test("V10.1: parseDecimalToMicroBigInt parses arbitrary decimals via pure string splitting", () => {
  assert.equal(parseDecimalToMicroBigInt("0"), 0n);
  assert.equal(parseDecimalToMicroBigInt("1"), 1_000_000n);
  assert.equal(parseDecimalToMicroBigInt("0.623456"), 623_456n);
  assert.equal(parseDecimalToMicroBigInt("0.623456999999"), 623_456n);
  assert.equal(parseDecimalToMicroBigInt("314159.000001"), 314_159_000_001n);
  assert.equal(parseDecimalToMicroBigInt("12.5"), 12_500_000n);
  assert.equal(parseDecimalToWholeBigInt("16245.75"), 16_245n);

  // Reject negative, malformed, and scientific notation strings
  assert.throws(() => parseDecimalToMicroBigInt("-1.0"), { code: ERR_INVALID_DECIMAL_STRING });
  assert.throws(() => parseDecimalToMicroBigInt("1e5"), { code: ERR_INVALID_DECIMAL_STRING });
  assert.throws(() => parseDecimalToMicroBigInt("abc"), { code: ERR_INVALID_DECIMAL_STRING });
  assert.throws(() => parseDecimalToMicroBigInt(""), { code: ERR_INVALID_DECIMAL_STRING });
  assert.throws(() => parseDecimalToWholeBigInt("0.5"), { code: ERR_INVALID_DECIMAL_STRING });

  // Raw JSON wire token extraction preserves precision without float parsing
  const wire = '{"pi-network":{"usd":0.62345678901234,"idr":10123.45}}';
  assert.equal(extractRawJsonDecimalToken(wire, ["pi-network", "usd"]), "0.62345678901234");
  assert.equal(extractRawJsonDecimalToken(wire, ["pi-network", "idr"]), "10123.45");
});

test("V10.2: fetchPublicMarketSnapshot validates LIVE_OK, never fabricates prices offline, and enforces URL guard", async () => {
  const schema = JSON.parse(
    readFileSync(resolve(process.cwd(), "schemas/op-live-feed-10.0.schema.json"), "utf8")
  ) as Parameters<typeof validateAgainstSchema>[1];

  const liveMockFetch: FetchLike = async (url) => {
    if (url.includes("coingecko")) {
      return {
        ok: true,
        status: 200,
        statusText: "OK",
        text: async () => '{"pi-network":{"usd":0.500000,"idr":8100.25}}',
      };
    }
    return {
      ok: true,
      status: 200,
      statusText: "OK",
      text: async () => '{"rates":{"IDR":16200.99}}',
    };
  };

  const liveSnap = await fetchPublicMarketSnapshot({
    fetchImpl: liveMockFetch,
    nowIso: "2026-12-31T04:10:00.000Z",
  });
  assert.equal(liveSnap.status, "LIVE_OK");
  assert.equal(liveSnap.aiDirectSigning, false);
  assert.equal(liveSnap.provenanceLabel, "LIVE_PUBLIC_API");
  assert.equal(liveSnap.fxSourceLabel, "LIVE_PUBLIC_API");
  assert.equal(liveSnap.marketPiUsdMicro, "500000");
  assert.equal(liveSnap.marketPiIdrMicro, "8100250000");
  assert.equal(liveSnap.fxUsdIdrWhole, "16200");
  assert.equal(liveSnap.spreadVsPegUsdMicro, (PEG_USD_MICRO - 500_000n).toString(10));
  assert.equal(verifyLiveFeedSnapshotDigest(liveSnap), true);
  assert.deepEqual(validateAgainstSchema(liveSnap, schema), []);

  // Tampering must break digest verification
  assert.equal(
    verifyLiveFeedSnapshotDigest({ ...liveSnap, marketPiUsdMicro: "500001" }),
    false
  );

  // Offline / failed HTTP MUST return FETCH_ERROR with zero fabricated spot prices
  const offlineMockFetch: FetchLike = async () => {
    throw new Error("ENOTFOUND api.coingecko.com");
  };
  const errSnap = await fetchPublicMarketSnapshot({
    fetchImpl: offlineMockFetch,
    nowIso: "2026-12-31T04:10:00.000Z",
  });
  assert.equal(errSnap.status, "FETCH_ERROR");
  assert.equal(errSnap.marketPiUsdMicro, undefined);
  assert.equal(errSnap.marketPiIdrMicro, undefined);
  assert.equal(errSnap.spreadVsPegUsdMicro, undefined);
  assert.equal(errSnap.fxSourceLabel, "FALLBACK_DEFAULT_RATE");
  assert.equal(errSnap.fxUsdIdrWhole, DEFAULT_USD_IDR_RATE.toString(10));
  assert.equal(verifyLiveFeedSnapshotDigest(errSnap), true);
  assert.deepEqual(validateAgainstSchema(errSnap, schema), []);

  // Reject disallowed URL schemes
  assert.throws(() => validatePublicEndpointUrl("javascript:alert(1)"), {
    code: ERR_INVALID_ENDPOINT_URL,
  });
  assert.throws(() => validatePublicEndpointUrl("file:///etc/passwd"), {
    code: ERR_INVALID_ENDPOINT_URL,
  });
});

test("V10.3: dataset-importer enforces CB->NCB taint, rejects bad/AI rows, and balances dual books", () => {
  const sampleReport = parseAndValidateDataset(createSampleDatasetCsv(), "CSV", {
    epoch: 10,
    fileName: "sample.csv",
  });
  assert.equal(sampleReport.aiDirectSigning, false);
  assert.equal(sampleReport.provenanceLabel, "USER_IMPORTED_FILE");
  assert.equal(sampleReport.acceptedCount, 4);
  assert.equal(sampleReport.rejectedCount, 0);
  // TX-003 moved CB through EXTERNAL_EXCHANGE -> permanently downgraded to NCB
  assert.equal(sampleReport.taintedDowngradeCount, 1);
  assert.equal(sampleReport.cbCount, 2);
  assert.equal(sampleReport.ncbCount, 2);
  assert.equal(computeBookTrialBalance(sampleReport.ledger, "CB").balanced, true);
  assert.equal(computeBookTrialBalance(sampleReport.ledger, "NCB").balanced, true);

  // Reject negative amount, malformed decimal, and aiDirectSigning=true
  const badCsv = [
    "txId,fromParty,toParty,amountPi,originClass,hopType,aiDirectSigning",
    "BAD-1,A,B,-1.5,CB,INTERNAL_MERCHANT,false",
    "BAD-2,A,B,1.25,CB,INTERNAL_MERCHANT,true",
    "BAD-3,A,B,not-a-number,CB,INTERNAL_MERCHANT,false",
    "GOOD-1,A,B,0.500000,CB,INTERNAL_MERCHANT,false",
  ].join("\n");
  const badReport = parseAndValidateDataset(badCsv, "CSV");
  assert.equal(badReport.acceptedCount, 1);
  assert.equal(badReport.rejectedCount, 3);
  const codes = badReport.errors.map((e) => e.code);
  assert.ok(codes.includes(ERR_IMPORT_NEGATIVE_OR_ZERO_AMOUNT));
  assert.ok(codes.includes(ERR_IMPORT_AI_SIGNING_FORBIDDEN));
});

test("V10.4: v1–v9 state snapshots migrate losslessly to v10 with v9 rollback export", () => {
  const m1 = migrateV1ToV10(createDefaultPersistedStateV1());
  const m2 = migrateV2ToV10(createDefaultPersistedStateV2());
  const m3 = migrateV3ToV10(createDefaultPersistedStateV3());
  const m4 = migrateV4ToV10(createDefaultPersistedStateV4());
  const m5 = migrateV5ToV10(createDefaultPersistedStateV5());
  const m6 = migrateV6ToV10(createDefaultPersistedStateV6());
  const m7 = migrateV7ToV10(createDefaultPersistedStateV7());
  const m8 = migrateV8ToV10(createDefaultPersistedStateV8());
  const m9 = migrateV9ToV10(createDefaultPersistedStateV9());

  for (const [idx, s] of [m1, m2, m3, m4, m5, m6, m7, m8, m9].entries()) {
    assert.equal(s.version, 10);
    assert.equal(s.migratedFromVersion, idx + 1);
    assert.equal(s.pegUsdMicro, PEG_USD_MICRO.toString(10));
    assert.equal(s.fxRatePreference, "FALLBACK_DEFAULT_RATE");
    assert.deepEqual(s.importedDatasets, []);
    assert.equal(s.liveFeedSnapshot, null);
  }

  const rolledBack = exportV9RollbackSnapshot({ ...m9, activeTab: 32 });
  assert.equal(rolledBack.version, 9);
  assert.equal(rolledBack.activeTab, 0);
  assert.equal(rolledBack.pegUsdMicro, PEG_USD_MICRO.toString(10));
});

test("V10.5: escapeSafeCsvCell neutralizes spreadsheet formula injection prefixes", () => {
  assert.equal(escapeSafeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(escapeSafeCsvCell("+cmd|'/C calc'!A0"), "'+cmd|'/C calc'!A0");
  assert.equal(escapeSafeCsvCell("-100"), "'-100");
  assert.equal(escapeSafeCsvCell("@foo"), "'@foo");
  assert.equal(escapeSafeCsvCell("clean, value"), '"clean, value"');
});
