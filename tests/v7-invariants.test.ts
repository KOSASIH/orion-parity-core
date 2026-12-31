/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V7.0 Invariant & Regression Test Suite:
 *  1. Identical SplitMix64 BigInt seeds produce byte-identical fuzz transcripts,
 *     and fault injection shrinks failing traces to minimal counterexamples.
 *  2. Integer-only FX & reserve stress engine introduces zero floating-point
 *     rounding drift and trips CIRCUIT_BREAKER_OPEN strictly at <= 9_999n bps.
 *  3. Polyglot vector bundle (op-vectors/7.0) passes Draft 2020-12 schema
 *     validation and remains byte-identical across repeated runs.
 *  4. Lossless v1–v6 -> v7 localStorage migrations preserve BigInt decimal
 *     strings and produce valid rollback snapshots.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  MIN_RESERVE_BPS,
  PEG_USD_MICRO,
} from "../packages/shared/src/index.ts";
import {
  DEFAULT_FUZZ_SEED,
  ERR_FUZZ_INVARIANT_VIOLATED,
  runPropertyFuzzer,
} from "../packages/property-fuzzer/src/index.ts";
import {
  createDefaultFxStressInput,
  evaluateFxStressScenario,
  runFxStressSuite,
} from "../packages/fx-stress/src/index.ts";
import {
  generatePolyglotVectorsV7,
  POLYGLOT_VECTORS_SCHEMA,
  verifyPolyglotVectorsDigest,
} from "../packages/polyglot-vectors/src/index.ts";
import { validateAgainstSchema } from "../scripts/validate-schema.ts";
import {
  createDefaultPersistedStateV1,
  createDefaultPersistedStateV2,
  createDefaultPersistedStateV3,
  createDefaultPersistedStateV4,
  createDefaultPersistedStateV5,
  createDefaultPersistedStateV6,
  exportV6RollbackSnapshot,
  migrateV1ToV7,
  migrateV2ToV7,
  migrateV3ToV7,
  migrateV4ToV7,
  migrateV5ToV7,
  migrateV6ToV7,
} from "../src/state.ts";

test("V7.0 Fuzzer: identical BigInt seeds produce byte-identical transcripts and fault shrinking works", () => {
  const r1 = runPropertyFuzzer({ seed: DEFAULT_FUZZ_SEED, iterations: 1000 });
  const r2 = runPropertyFuzzer({ seed: DEFAULT_FUZZ_SEED, iterations: 1000 });

  assert.equal(r1.mode, EXECUTION_MODE);
  assert.equal(r1.aiDirectSigning, AI_DIRECT_SIGNING);
  assert.equal(r1.passed, true);
  assert.equal(r1.iterationsExecuted, 1000);
  assert.equal(r1.counterexample, null);
  assert.equal(canonicalJsonStringify(r1), canonicalJsonStringify(r2));
  assert.equal(r1.transcriptDigestSha256, r2.transcriptDigestSha256);

  // Inject NCB promotion leak and verify deterministic shrinker emits minimal counterexample
  const f1 = runPropertyFuzzer({
    seed: DEFAULT_FUZZ_SEED,
    iterations: 200,
    faultMode: "INJECT_NCB_PROMOTION_LEAK",
  });
  const f2 = runPropertyFuzzer({
    seed: DEFAULT_FUZZ_SEED,
    iterations: 200,
    faultMode: "INJECT_NCB_PROMOTION_LEAK",
  });
  assert.equal(f1.passed, false);
  assert.ok(f1.counterexample !== null);
  assert.ok(f2.counterexample !== null);
  assert.equal(f1.counterexample.errorCode, ERR_FUZZ_INVARIANT_VIOLATED);
  assert.equal(f1.counterexample.invariantName, "INV_NO_NCB_TO_CB_PROMOTION");
  assert.ok(
    f1.counterexample.shrunkStepCount <= f1.counterexample.originalStepCount
  );
  assert.equal(
    f1.counterexample.traceDigestSha256,
    f2.counterexample.traceDigestSha256
  );
});

test("V7.0 FX Stress: zero rounding drift and exact 9,999 bps breaker trip", () => {
  const defaults = createDefaultFxStressInput();
  const report1 = runFxStressSuite(defaults);
  const report2 = runFxStressSuite(defaults);

  assert.equal(report1.mode, EXECUTION_MODE);
  assert.equal(report1.aiDirectSigning, false);
  assert.equal(report1.zeroFloatingPointDriftVerified, true);
  assert.equal(report1.contentDigestSha256, report2.contentDigestSha256);
  assert.equal(report1.scenarios.length, 4);

  for (const s of report1.scenarios) {
    assert.equal(s.roundingDriftMicro, "0");
    assert.equal(s.cbDigitalLedgerDecoupled, true);
    assert.deepEqual(s.domesticRails, ["BI-FAST", "QRIS"]);
    const bps = BigInt(s.reserveCoverageBps);
    if (bps < MIN_RESERVE_BPS) {
      assert.equal(s.circuitBreakerState, "CIRCUIT_BREAKER_OPEN");
      assert.equal(s.usdFiatPayoutAllowed, false);
      assert.equal(s.idrFiatPayoutAllowed, false);
    } else {
      assert.equal(s.circuitBreakerState, "CLOSED");
      assert.equal(s.usdFiatPayoutAllowed, true);
      assert.equal(s.idrFiatPayoutAllowed, true);
    }
  }

  // Exact cliff test: 10,000 bps CLOSED vs 9,999 bps CIRCUIT_BREAKER_OPEN
  const liabilityUsd = PEG_USD_MICRO; // 314_159_000_000n for 1 PI
  const exact10k = evaluateFxStressScenario({
    fxUsdIdr: 16_000n,
    verifiedUsdReserveMicro: liabilityUsd,
    verifiedIdrReserveMicro: 0n,
    circulatingCbMicroPi: 1_000_000n,
    pegUsdMicro: PEG_USD_MICRO,
    redemptionWaveBps: 0n,
    liquidationHaircutBps: 0n,
  });
  assert.equal(exact10k.reserveCoverageBps, "10000");
  assert.equal(exact10k.circuitBreakerState, "CLOSED");
  assert.equal(exact10k.idrFiatPayoutAllowed, true);

  // Drop reserve so coverage floors cleanly to 9,999 bps
  const cliffReserve = (liabilityUsd * 9_999n) / 10_000n;
  const cliff9999 = evaluateFxStressScenario({
    fxUsdIdr: 16_000n,
    verifiedUsdReserveMicro: cliffReserve,
    verifiedIdrReserveMicro: 0n,
    circulatingCbMicroPi: 1_000_000n,
    pegUsdMicro: PEG_USD_MICRO,
    redemptionWaveBps: 0n,
    liquidationHaircutBps: 0n,
  });
  assert.equal(BigInt(cliff9999.reserveCoverageBps) <= 9_999n, true);
  assert.equal(cliff9999.circuitBreakerState, "CIRCUIT_BREAKER_OPEN");
  assert.equal(cliff9999.usdFiatPayoutAllowed, false);
  assert.equal(cliff9999.idrFiatPayoutAllowed, false);
});

test("V7.0 Polyglot Vectors: Draft 2020-12 schema valid, deterministic, and tamper-evident", () => {
  const v1 = generatePolyglotVectorsV7();
  const v2 = generatePolyglotVectorsV7();

  assert.equal(v1.schema, POLYGLOT_VECTORS_SCHEMA);
  assert.equal(v1.mode, EXECUTION_MODE);
  assert.equal(v1.aiDirectSigning, false);
  assert.equal(canonicalJsonStringify(v1), canonicalJsonStringify(v2));
  assert.equal(v1.contentDigestSha256, v2.contentDigestSha256);

  const schema = JSON.parse(
    readFileSync(
      resolve(process.cwd(), "schemas/op-vectors-7.0.schema.json"),
      "utf8"
    )
  ) as Parameters<typeof validateAgainstSchema>[1];
  const errors = validateAgainstSchema(v1, schema);
  assert.deepEqual(errors, []);

  assert.equal(verifyPolyglotVectorsDigest(v1).valid, true);
  assert.equal(
    verifyPolyglotVectorsDigest({
      ...v1,
      constants: { ...v1.constants, defaultUsdIdrRate: "16001" },
    }).valid,
    false
  );
  assert.deepEqual(
    v1.languageSpecs.map((s) => s.language),
    ["rust", "go", "python", "kotlin"]
  );
});

test("V7.0 State Migrations: v1–v6 migrate losslessly to v7 and rollback to v6", () => {
  const s1 = { ...createDefaultPersistedStateV1(), activeAmountMicroPi: "7770001" };
  const s2 = { ...createDefaultPersistedStateV2(), chaosSeed: "99999" };
  const s3 = { ...createDefaultPersistedStateV3(), epoch: 11 };
  const s4 = { ...createDefaultPersistedStateV4(), selectedJurisdiction: "ID_DOMESTIC" as const };
  const s5 = { ...createDefaultPersistedStateV5(), bftOnlineValidators: ["VAL-01-TREASURY"] };
  const s6 = { ...createDefaultPersistedStateV6(), marketNcbUsdMicro: "1234567" };

  const m1 = migrateV1ToV7(s1);
  assert.equal(m1.version, 7);
  assert.equal(m1.migratedFromVersion, 1);
  assert.equal(m1.activeAmountMicroPi, "7770001");
  assert.equal(typeof m1.pegUsdMicro, "string");
  assert.equal(m1.fuzzSeed, "2026123107");

  const m2 = migrateV2ToV7(s2);
  assert.equal(m2.version, 7);
  assert.equal(m2.migratedFromVersion, 2);
  assert.equal(m2.chaosSeed, "99999");

  const m3 = migrateV3ToV7(s3);
  assert.equal(m3.version, 7);
  assert.equal(m3.migratedFromVersion, 3);
  assert.equal(m3.epoch, 11);

  const m4 = migrateV4ToV7(s4);
  assert.equal(m4.version, 7);
  assert.equal(m4.migratedFromVersion, 4);
  assert.equal(m4.selectedJurisdiction, "ID_DOMESTIC");

  const m5 = migrateV5ToV7(s5);
  assert.equal(m5.version, 7);
  assert.equal(m5.migratedFromVersion, 5);
  assert.deepEqual(m5.bftOnlineValidators, ["VAL-01-TREASURY"]);

  const m6 = migrateV6ToV7(s6);
  assert.equal(m6.version, 7);
  assert.equal(m6.migratedFromVersion, 6);
  assert.equal(m6.marketNcbUsdMicro, "1234567");

  const rollback = exportV6RollbackSnapshot({ ...m6, activeTab: 23 });
  assert.equal(rollback.version, 6);
  assert.equal(rollback.activeTab, 0);
  assert.equal(rollback.marketNcbUsdMicro, "1234567");
  assert.equal(rollback.migratedFromVersion, null);
});
