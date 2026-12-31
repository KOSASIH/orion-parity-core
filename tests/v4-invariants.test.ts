/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V4.0 Invariant & Property Tests:
 *   1. Multilateral netting conserves total CB and NCB supply to exact 0n discrepancy.
 *   2. TAINTED_EXCHANGE cannot be stripped across multi-hop federation relays,
 *      and conflicting peer checkpoint roots trigger ERR_FEDERATION_FORK_DETECTED.
 *   3. op-conformance/4.0 passes cleanly against Draft 2020-12 schema and flips
 *      immediately to NON_CONFORMANT when ANY guard mutation is applied.
 *   4. jurisdiction-router emits pacs.008 / camt.053 / camt.054 / webhook / BI-FAST / QRIS,
 *      rejects conflated rails with ERR_JURISDICTION_RAIL_MIX, and blocks reserve deficits.
 *   5. v1, v2, and v3 persisted states migrate losslessly to v4 (BigInt strings preserved).
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  DEFAULT_USD_IDR_RATE,
  PEG_USD_MICRO,
  sha256Hex,
} from "../packages/shared/src/index.ts";
import {
  computeFederationNetting,
  createSampleFederationLegs,
  DEFAULT_FEDERATION_VENUES,
  ERR_FEDERATION_FORK_DETECTED,
  ERR_FEDERATION_TAINT_STRIPPED,
  verifyRelayPreservesTaint,
} from "../packages/federation-mesh/src/index.ts";
import {
  type ConformanceGuardMutations,
  runConformanceSuite,
} from "../packages/conformance-suite/src/index.ts";
import {
  ERR_CIRCUIT_BREAKER_OPEN,
  ERR_JURISDICTION_RAIL_MIX,
  type JurisdictionRouteFormat,
  routeJurisdictionSettlement,
} from "../packages/jurisdiction-router/src/index.ts";
import {
  createDefaultPersistedStateV1,
  createDefaultPersistedStateV2,
  createDefaultPersistedStateV3,
  exportV3RollbackSnapshot,
  migrateV1ToV4,
  migrateV2ToV4,
  migrateV3ToV4,
} from "../src/state.ts";
import { validateAgainstSchema } from "../scripts/validate-schema.ts";

test("V4.1: multilateral netting conserves CB & NCB supply to exact 0n discrepancy", () => {
  const res = computeFederationNetting({
    epoch: 4,
    venues: DEFAULT_FEDERATION_VENUES,
    legs: createSampleFederationLegs(),
  });
  assert.equal(res.ok, true);
  assert.ok(res.checkpoint);
  assert.equal(res.checkpoint.cbNetSumMicroPi, "0");
  assert.equal(res.checkpoint.ncbNetSumMicroPi, "0");
  assert.equal(res.checkpoint.conservationExactZero, true);
  assert.equal(res.checkpoint.aiDirectSigning, false);
  assert.equal(res.checkpoint.mode, "SIMULATION / SANDBOX");
  assert.ok(res.checkpoint.bilateralObligations.length >= 2);
});

test("V4.2: TAINTED_EXCHANGE cannot be stripped across relays and forks trigger ERR_FEDERATION_FORK_DETECTED", () => {
  const legs = createSampleFederationLegs();
  const res = computeFederationNetting({
    epoch: 4,
    venues: DEFAULT_FEDERATION_VENUES,
    legs,
  });
  assert.equal(res.ok, true);
  assert.ok(res.checkpoint);

  // FED-LEG-04 had CB origin + 1n μPI NCB dust + TAINTED_EXCHANGE prior relay -> must resolve to NCB
  const leg04 = res.checkpoint.resolvedLegs.find((l) => l.legId === "FED-LEG-04");
  assert.ok(leg04);
  assert.equal(leg04.resolvedClass, "NCB");
  assert.equal(leg04.resolvedDiodeState, "TAINTED_EXCHANGE");
  assert.equal(leg04.taintedByMixedDust, true);

  // Relay attempting to strip taint must fail
  const stripCheck = verifyRelayPreservesTaint(leg04, {
    legId: "STRIP-01",
    fromVenueId: "VENUE-MERCHANT-HUB",
    toVenueId: "VENUE-CUSTODIAN-01",
    originClass: "CB",
    originDiodeState: "LOCKED_INTERNAL",
    amountMicroPi: 100_000n,
  });
  assert.equal(stripCheck.ok, false);
  assert.equal(stripCheck.error?.code, ERR_FEDERATION_TAINT_STRIPPED);

  // Conflicting peer checkpoint roots must trigger ERR_FEDERATION_FORK_DETECTED
  const fork = computeFederationNetting({
    epoch: 4,
    venues: DEFAULT_FEDERATION_VENUES,
    legs,
    peerCheckpointRoots: {
      "VENUE-MERCHANT-HUB": sha256Hex("root-a"),
      "VENUE-CEX-A": sha256Hex("root-b"),
    },
  });
  assert.equal(fork.ok, false);
  assert.equal(fork.error?.code, ERR_FEDERATION_FORK_DETECTED);
});

test("V4.3: op-conformance/4.0 validates schema and flips NON_CONFORMANT on every mutation", () => {
  const schema = JSON.parse(
    readFileSync(
      resolve(process.cwd(), "schemas/op-conformance-4.0.schema.json"),
      "utf8"
    )
  ) as Parameters<typeof validateAgainstSchema>[1];

  const clean = runConformanceSuite("EXCHANGE_DEPOSIT_GATEWAY");
  assert.equal(clean.overallStatus, "CONFORMANT");
  assert.equal(clean.failedVectors, 0);
  assert.equal(clean.aiDirectSigning, false);
  assert.deepEqual(validateAgainstSchema(clean, schema), []);

  const mutationCases: ReadonlyArray<ConformanceGuardMutations> = [
    { allowNcbToCbPromotion: true },
    { allowMixedDustAsCb: true },
    { roundUsdValuationDownByOne: true },
    { skipReserveGate: true },
    { forgeAiDirectSigningTrue: true },
    { lowerQuorumThresholdToTwo: true },
  ];

  for (const mut of mutationCases) {
    const mutated = runConformanceSuite("CUSTODIAN_VAULT_ADAPTER", mut);
    assert.equal(mutated.overallStatus, "NON_CONFORMANT");
    assert.ok(mutated.failedVectors >= 1);
    assert.deepEqual(validateAgainstSchema(mutated, schema), []);
  }
});

test("V4.4: jurisdiction-router emits all 6 formats and rejects rail mixing & reserve deficits", () => {
  const root = sha256Hex("zk-root-v4");
  const formats: ReadonlyArray<JurisdictionRouteFormat> = [
    "ISO20022_PACS_008",
    "ISO20022_CAMT_053",
    "ISO20022_CAMT_054",
    "EXCHANGE_PROVENANCE_WEBHOOK",
    "BI_FAST_SANDBOX",
    "QRIS_SANDBOX",
  ];

  for (const routeFormat of formats) {
    const res = routeJurisdictionSettlement({
      batchId: `TEST-${routeFormat}`,
      epoch: 4,
      timestampIso: "2026-12-31T02:45:00.000Z",
      jurisdiction:
        routeFormat === "BI_FAST_SANDBOX" || routeFormat === "QRIS_SANDBOX"
          ? "ID_DOMESTIC"
          : "GLOBAL_ISO",
      routeFormat,
      provenanceClass: "CB",
      diodeState: "LOCKED_INTERNAL",
      amountMicroPi: 1_000_000n,
      pegUsdMicro: PEG_USD_MICRO,
      fxUsdIdr: DEFAULT_USD_IDR_RATE,
      reserveCoverageBps: 10_000n,
      circuitBreakerState: "CLOSED",
      zkLineageRoot: root,
      debtorRef: "VENUE-MERCHANT-HUB",
      creditorRef: "VENUE-CUSTODIAN-01",
      railSeparated: true,
    });
    assert.equal(res.ok, true);
    assert.ok(res.envelope);
    assert.equal(res.envelope.aiDirectSigning, false);
    assert.equal(res.envelope.railSeparated, true);
    assert.equal(res.envelope.mode, "SIMULATION / SANDBOX");
  }

  // Conflated crypto/fiat rail must fail with ERR_JURISDICTION_RAIL_MIX
  const mixed = routeJurisdictionSettlement({
    batchId: "TEST-MIX",
    epoch: 4,
    timestampIso: "2026-12-31T02:45:00.000Z",
    jurisdiction: "ID_DOMESTIC",
    routeFormat: "BI_FAST_SANDBOX",
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
    amountMicroPi: 1_000_000n,
    pegUsdMicro: PEG_USD_MICRO,
    fxUsdIdr: DEFAULT_USD_IDR_RATE,
    reserveCoverageBps: 10_500n,
    circuitBreakerState: "CLOSED",
    zkLineageRoot: root,
    debtorRef: "VENUE-MERCHANT-HUB",
    creditorRef: "VENUE-CUSTODIAN-01",
    railSeparated: false,
    cryptoValuationConflatedWithFiat: true,
  });
  assert.equal(mixed.ok, false);
  assert.equal(mixed.error?.code, ERR_JURISDICTION_RAIL_MIX);

  // Reserve deficit (< 10,000 bps) must block IDR fiat leg with ERR_CIRCUIT_BREAKER_OPEN
  const deficit = routeJurisdictionSettlement({
    batchId: "TEST-DEFICIT",
    epoch: 4,
    timestampIso: "2026-12-31T02:45:00.000Z",
    jurisdiction: "ID_DOMESTIC",
    routeFormat: "QRIS_SANDBOX",
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
    amountMicroPi: 1_000_000n,
    pegUsdMicro: PEG_USD_MICRO,
    fxUsdIdr: DEFAULT_USD_IDR_RATE,
    reserveCoverageBps: 9_999n,
    circuitBreakerState: "CIRCUIT_BREAKER_OPEN",
    zkLineageRoot: root,
    debtorRef: "VENUE-MERCHANT-HUB",
    creditorRef: "VENUE-CUSTODIAN-01",
    railSeparated: true,
  });
  assert.equal(deficit.ok, false);
  assert.equal(deficit.error?.code, ERR_CIRCUIT_BREAKER_OPEN);
});

test("V4.5: lossless migration from v1, v2, and v3 to v4 preserves BigInt strings and rollback", () => {
  const v3 = {
    ...createDefaultPersistedStateV3(),
    epoch: 7,
    verifiedReservesUsdMicro: "987654321000000",
    pilotState: {
      ...createDefaultPersistedStateV3().pilotState,
      merchantDailyUsedMicroPi: "420000",
    },
  };
  const fromV3 = migrateV3ToV4(v3);
  assert.equal(fromV3.version, 4);
  assert.equal(fromV3.migratedFromVersion, 3);
  assert.equal(fromV3.epoch, 7);
  assert.equal(fromV3.verifiedReservesUsdMicro, "987654321000000");
  assert.equal(fromV3.pilotState.merchantDailyUsedMicroPi, "420000");
  assert.ok(fromV3.federationLegs.length >= 4);
  assert.ok(fromV3.priorSnapshotJson !== null);

  const rollbackV3 = exportV3RollbackSnapshot(fromV3);
  assert.equal(rollbackV3.version, 3);
  assert.equal(rollbackV3.verifiedReservesUsdMicro, "987654321000000");

  const v2 = {
    ...createDefaultPersistedStateV2(),
    chaosSeed: "999888777",
  };
  const fromV2 = migrateV2ToV4(v2);
  assert.equal(fromV2.version, 4);
  assert.equal(fromV2.migratedFromVersion, 2);
  assert.equal(fromV2.chaosSeed, "999888777");

  const v1 = {
    ...createDefaultPersistedStateV1(),
    activeAmountMicroPi: "2500000",
  };
  const fromV1 = migrateV1ToV4(v1);
  assert.equal(fromV1.version, 4);
  assert.equal(fromV1.migratedFromVersion, 1);
  assert.equal(fromV1.activeAmountMicroPi, "2500000");
});
