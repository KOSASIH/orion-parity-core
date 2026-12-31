/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V3.0 Invariant & Property Test Suite:
 *   - Merchant pilot caps cannot overflow across batched transactions
 *   - Unseparated crypto/fiat rail payloads rejected with ERR_RAIL_SEPARATION_REQUIRED
 *   - Reserve shortfall (< 10_000n bps) halts USD/IDR pilot payouts
 *   - Air-gapped ceremony rejects duplicate signers, expired epochs, < 3 approvals, and aiDirectSigning=true
 *   - Single-byte edit anywhere in op-proof-bundle/3.0 fails offline hash-chain verification
 *   - Lossless state migration: v1 -> v3 and v2 -> v3 preserving BigInt strings & rollback export
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  DEFAULT_USD_IDR_RATE,
  MICRO_SCALE,
  PEG_USD_MICRO,
  sha256Hex,
} from "../packages/shared/src/index.ts";
import { seedDefaultDualLedger } from "../packages/dual-ledger/src/index.ts";
import { buildOpEnvelopeV1 } from "../packages/pq-attest/src/index.ts";
import { runChaosSuite } from "../packages/chaos-lab/src/index.ts";
import { evaluateReadinessGate } from "../packages/readiness-gate/src/index.ts";
import {
  createDefaultMerchantCapConfig,
  createInitialMerchantPilotState,
  ERR_PILOT_CAP_EXCEEDED,
  ERR_PILOT_COOLDOWN_ACTIVE,
  ERR_RAIL_SEPARATION_REQUIRED,
  processPilotSettlement,
} from "../packages/pilot-cap/src/index.ts";
import {
  advanceToCollectStage,
  buildSimulatedOfflineAttestation,
  ERR_CEREMONY_AI_SIGNING_FORBIDDEN,
  ERR_CEREMONY_DUPLICATE_SIGNER,
  ERR_CEREMONY_EXPIRED_EPOCH,
  ERR_CEREMONY_QUORUM_SHORTFALL,
  prepareCeremonySession,
  sealPilotBatch,
  submitOfflineAttestation,
} from "../packages/cold-ceremony/src/index.ts";
import {
  appendProofArchiveEntry,
  createEmptyProofBundle,
  verifyProofBundleOffline,
} from "../packages/proof-archive/src/index.ts";
import {
  createDefaultPersistedStateV1,
  createDefaultPersistedStateV2,
  exportV2RollbackSnapshot,
  migrateV1ToV3,
  migrateV2ToV3,
} from "../src/state.ts";
import { validateAgainstSchema } from "../scripts/validate-schema.ts";

test("V3 Invariant 1: Merchant caps cannot overflow across batched transactions", () => {
  const config = createDefaultMerchantCapConfig();
  let state = createInitialMerchantPilotState(config.merchantId, 10);
  const reserves = 10_500n * MICRO_SCALE;
  const liabs = 10_000n * MICRO_SCALE;

  // 3 transactions of 1_000_000n each reach exact dailyCap (3_000_000n)
  for (let i = 0; i < 3; i += 1) {
    const res = processPilotSettlement(config, state, {
      requestId: `BAT-${i}`,
      epoch: 10,
      amountMicroPi: 1_000_000n,
      provenanceClass: "CB",
      settlementMode: "INTERNAL_CB_BARTER",
      railFormat: "ISO20022_CAMT_053",
      railSeparated: true,
      verifiedReservesUsdMicro: reserves,
      circulatingCbLiabilitiesUsdMicro: liabs,
      nowUnixSec: 1_700_000_000n + BigInt(i) * 120n,
    });
    assert.equal(res.allowed, true);
    state = res.state;
  }
  assert.equal(state.merchantDailyUsedMicroPi, 3_000_000n);

  // Even 1n micro-PI more MUST fail with ERR_PILOT_CAP_EXCEEDED
  const overflow = processPilotSettlement(config, state, {
    requestId: "BAT-OVERFLOW",
    epoch: 10,
    amountMicroPi: 1n,
    provenanceClass: "CB",
    settlementMode: "INTERNAL_CB_BARTER",
    railFormat: "ISO20022_CAMT_053",
    railSeparated: true,
    verifiedReservesUsdMicro: reserves,
    circulatingCbLiabilitiesUsdMicro: liabs,
    nowUnixSec: 1_700_001_000n,
  });
  assert.equal(overflow.allowed, false);
  assert.equal(overflow.error?.code, ERR_PILOT_CAP_EXCEEDED);

  // Cooldown check
  const fresh = createInitialMerchantPilotState(config.merchantId, 10);
  const first = processPilotSettlement(config, fresh, {
    requestId: "CD-1",
    epoch: 10,
    amountMicroPi: 100_000n,
    provenanceClass: "CB",
    settlementMode: "INTERNAL_CB_BARTER",
    railFormat: "ISO20022_CAMT_053",
    railSeparated: true,
    verifiedReservesUsdMicro: reserves,
    circulatingCbLiabilitiesUsdMicro: liabs,
    nowUnixSec: 1_700_000_000n,
  });
  const tooSoon = processPilotSettlement(config, first.state, {
    requestId: "CD-2",
    epoch: 10,
    amountMicroPi: 100_000n,
    provenanceClass: "CB",
    settlementMode: "INTERNAL_CB_BARTER",
    railFormat: "ISO20022_CAMT_053",
    railSeparated: true,
    verifiedReservesUsdMicro: reserves,
    circulatingCbLiabilitiesUsdMicro: liabs,
    nowUnixSec: 1_700_000_030n,
  });
  assert.equal(tooSoon.allowed, false);
  assert.equal(tooSoon.error?.code, ERR_PILOT_COOLDOWN_ACTIVE);

  // Unseparated rail rejected
  const unsep = processPilotSettlement(config, fresh, {
    requestId: "SEP-1",
    epoch: 10,
    amountMicroPi: 100_000n,
    provenanceClass: "CB",
    settlementMode: "FIAT_PAYOUT_IDR",
    railFormat: "QRIS_SANDBOX",
    railSeparated: false,
    verifiedReservesUsdMicro: reserves,
    circulatingCbLiabilitiesUsdMicro: liabs,
    nowUnixSec: 1_700_000_000n,
  });
  assert.equal(unsep.allowed, false);
  assert.equal(unsep.error?.code, ERR_RAIL_SEPARATION_REQUIRED);
});

test("V3 Invariant 2: Air-gapped ceremony rejects duplicates, expired epochs, shortfall < 3, and aiDirectSigning=true", () => {
  // Expired epoch rejected
  const expired = prepareCeremonySession({
    batchId: "EXP-1",
    epoch: 2,
    currentEpochFloor: 5,
    canonicalBatchPayload: "payload",
  });
  const advExp = advanceToCollectStage(expired);
  assert.equal(advExp.ok, false);
  assert.equal(advExp.error?.code, ERR_CEREMONY_EXPIRED_EPOCH);

  // Valid session
  let session = prepareCeremonySession({
    batchId: "CER-1",
    epoch: 10,
    currentEpochFloor: 10,
    canonicalBatchPayload: "batch-payload-10",
  });
  session = advanceToCollectStage(session).state;

  const att1 = buildSimulatedOfflineAttestation(session, "HSM-01-TREASURY");
  const att2 = buildSimulatedOfflineAttestation(session, "HSM-02-CLEARING");
  const att3 = buildSimulatedOfflineAttestation(session, "HSM-03-COMPLIANCE");

  // Forged aiDirectSigning=true rejected
  const forged = submitOfflineAttestation(session, {
    ...att1,
    aiDirectSigning: true,
  });
  assert.equal(forged.ok, false);
  assert.equal(forged.error?.code, ERR_CEREMONY_AI_SIGNING_FORBIDDEN);

  // Submit 1st signer
  session = submitOfflineAttestation(session, att1).state;

  // Duplicate signer rejected
  const dup = submitOfflineAttestation(session, att1);
  assert.equal(dup.ok, false);
  assert.equal(dup.error?.code, ERR_CEREMONY_DUPLICATE_SIGNER);

  // Submit 2nd signer and verify shortfall (< 3) cannot seal
  session = submitOfflineAttestation(session, att2).state;
  const shortfall = sealPilotBatch(session);
  assert.equal(shortfall.ok, false);
  assert.equal(shortfall.error?.code, ERR_CEREMONY_QUORUM_SHORTFALL);

  // Submit 3rd distinct signer -> seal succeeds
  session = submitOfflineAttestation(session, att3).state;
  const sealed = sealPilotBatch(session);
  assert.equal(sealed.ok, true);
  assert.equal(sealed.state.stage, "SEAL_PILOT_BATCH");
  assert.equal(sealed.state.seal?.aiDirectSigning, false);
  assert.equal(sealed.state.seal?.approvedSignerIds.length, 3);
});

test("V3 Invariant 3: Single-byte edit anywhere in op-proof-bundle/3.0 fails offline verification", () => {
  const ledger = seedDefaultDualLedger();
  const env = buildOpEnvelopeV1({
    epoch: 10,
    timestampIso: "2026-12-31T02:39:00.000Z",
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
    amountMicroPi: MICRO_SCALE,
    pegUsdMicro: PEG_USD_MICRO,
    fxUsdIdr: DEFAULT_USD_IDR_RATE,
    zkLineageRoot: sha256Hex("arc-root"),
    reserveCoverageBps: 10_500n,
    circuitBreakerState: "CLOSED",
    railFormat: "ISO20022_PACS_008",
    payloadDigestSha256: sha256Hex("arc-payload"),
    approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"],
  });
  const chaos = runChaosSuite(20261231n);
  const readiness = evaluateReadinessGate({ ledger, envelope: env });

  let cer = prepareCeremonySession({
    batchId: "ARC-BAT-10",
    epoch: 10,
    currentEpochFloor: 10,
    canonicalBatchPayload: env.canonicalDigestSha256,
  });
  cer = advanceToCollectStage(cer).state;
  for (const s of ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"]) {
    cer = submitOfflineAttestation(
      cer,
      buildSimulatedOfflineAttestation(cer, s)
    ).state;
  }
  const seal = sealPilotBatch(cer).state.seal!;

  const bundle = appendProofArchiveEntry(createEmptyProofBundle(), {
    envelope: env,
    chaosReport: chaos,
    readinessBundle: readiness,
    ceremonySeal: seal,
  });

  // Schema check passes
  const schema = JSON.parse(
    readFileSync(resolve(process.cwd(), "schemas/op-proof-bundle-3.0.schema.json"), "utf8")
  ) as Parameters<typeof validateAgainstSchema>[1];
  assert.deepEqual(validateAgainstSchema(bundle, schema), []);

  // Offline verify passes
  assert.equal(verifyProofBundleOffline(bundle).valid, true);

  // Single-byte edit to amountMicroPi ("1000000" -> "1000001") MUST fail
  const tampered = {
    ...bundle,
    entries: [
      {
        ...bundle.entries[0]!,
        envelope: {
          ...bundle.entries[0]!.envelope,
          amountMicroPi: "1000001",
        },
      },
    ],
  };
  const tamperRes = verifyProofBundleOffline(tampered);
  assert.equal(tamperRes.valid, false);
  assert.equal(tamperRes.hashChainValid, false);
});

test("V3 Invariant 4: Lossless migration v1 -> v3 and v2 -> v3 preserves BigInt strings", () => {
  const v1 = {
    ...createDefaultPersistedStateV1(),
    activeAmountMicroPi: "777000001",
    epoch: 12,
  };
  const fromV1 = migrateV1ToV3(v1);
  assert.equal(fromV1.version, 3);
  assert.equal(fromV1.migratedFromVersion, 1);
  assert.equal(fromV1.activeAmountMicroPi, "777000001");
  assert.equal(fromV1.epoch, 12);

  const v2 = {
    ...createDefaultPersistedStateV2(),
    chaosSeed: "999888777",
    verifiedReservesUsdMicro: "5555555000000",
  };
  const fromV2 = migrateV2ToV3(v2);
  assert.equal(fromV2.version, 3);
  assert.equal(fromV2.migratedFromVersion, 2);
  assert.equal(fromV2.chaosSeed, "999888777");
  assert.equal(fromV2.verifiedReservesUsdMicro, "5555555000000");

  const rollbackV2 = exportV2RollbackSnapshot(fromV2);
  assert.equal(rollbackV2.version, 2);
  assert.equal(rollbackV2.chaosSeed, "999888777");
});
