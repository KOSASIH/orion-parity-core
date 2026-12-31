/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V6.0 Invariant & Property Tests:
 *   1. Aborted multi-leg atomic batches leave pre- and post-balances identical to 0n delta
 *      (for reserve cliff, quorum shortfall, lineage failure, and forged AI signing).
 *   2. Circular CB <-> NCB wash loops never yield POLICY_ALLOW and trigger
 *      POLICY_QUARANTINE_CYCLE (ERR_ARBITRAGE_CYCLE_DETECTED).
 *   3. Any single-character edit inside op-audit-pack/6.0 fails manifest verification;
 *      clean packs validate against schemas/op-audit-pack-6.0.schema.json.
 *   4. v1, v2, v3, v4, and v5 persisted states migrate losslessly to v6 with rollback export.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { sha256Hex } from "../packages/shared/src/index.ts";
import {
  createSampleAtomicInitialBalances,
  createSampleAtomicLegs,
  ERR_AI_SIGNING_FORBIDDEN,
  ERR_ATOMIC_BATCH_ABORTED,
  executeAtomicCrossEpochNetting,
} from "../packages/atomic-netting/src/index.ts";
import {
  createSampleCleanTransferGraph,
  createSampleWashLoopTransferGraph,
  ERR_ARBITRAGE_CYCLE_DETECTED,
  evaluateArbitragePolicy,
} from "../packages/arbitrage-guard/src/index.ts";
import {
  buildAuditPackV6,
  verifyAuditPackV6,
} from "../packages/audit-packager/src/index.ts";
import {
  createDefaultPersistedStateV1,
  createDefaultPersistedStateV2,
  createDefaultPersistedStateV3,
  createDefaultPersistedStateV4,
  createDefaultPersistedStateV5,
  exportV5RollbackSnapshot,
  migrateV1ToV6,
  migrateV2ToV6,
  migrateV3ToV6,
  migrateV4ToV6,
  migrateV5ToV6,
} from "../src/state.ts";
import { validateAgainstSchema } from "../scripts/validate-schema.ts";

test("V6.1: atomic 2PC aborts cleanly with exact 0n balance delta on any single-leg fault", () => {
  const initial = createSampleAtomicInitialBalances();
  const baseLegs = createSampleAtomicLegs();

  // Clean commit preserves irreversible TAINTED_EXCHANGE on leg 2 (CB + 1n NCB dust + ext hop)
  const commit = executeAtomicCrossEpochNetting({
    batchId: "V6-TEST-COMMIT",
    initialBalances: initial,
    legs: baseLegs,
  });
  assert.equal(commit.ok, true);
  assert.equal(commit.transcript.finalPhase, "COMMIT");
  assert.equal(commit.transcript.aiDirectSigning, false);
  const leg2Trace = commit.transcript.traces.find((t) => t.legId === "ATM-LEG-02");
  assert.equal(leg2Trace?.resolvedClass, "NCB");
  assert.equal(leg2Trace?.resolvedDiodeState, "TAINTED_EXCHANGE");

  // Fault A: reserve coverage drops to 9,999 bps on final leg
  const reserveAbort = executeAtomicCrossEpochNetting({
    batchId: "V6-TEST-ABORT-RES",
    initialBalances: initial,
    legs: baseLegs.map((l, i) => (i === 2 ? { ...l, reserveCoverageBps: 9_999n } : l)),
  });
  assert.equal(reserveAbort.ok, false);
  assert.equal(reserveAbort.transcript.finalPhase, "ABORT");
  assert.equal(reserveAbort.transcript.error?.code, ERR_ATOMIC_BATCH_ABORTED);
  assert.equal(reserveAbort.transcript.totalBalanceDeltaMicroPi, "0");
  assert.deepEqual(reserveAbort.transcript.preBalances, reserveAbort.transcript.postBalances);

  // Fault B: BFT quorum shortfall (< 4 of 5)
  const quorumAbort = executeAtomicCrossEpochNetting({
    batchId: "V6-TEST-ABORT-Q",
    initialBalances: initial,
    legs: baseLegs.map((l, i) => (i === 0 ? { ...l, bftAttestationCount: 3 } : l)),
  });
  assert.equal(quorumAbort.ok, false);
  assert.equal(quorumAbort.transcript.totalBalanceDeltaMicroPi, "0");
  assert.deepEqual(quorumAbort.transcript.preBalances, quorumAbort.transcript.postBalances);

  // Fault C: unverified lineage proof
  const lineageAbort = executeAtomicCrossEpochNetting({
    batchId: "V6-TEST-ABORT-LIN",
    initialBalances: initial,
    legs: baseLegs.map((l, i) => (i === 1 ? { ...l, lineageVerified: false } : l)),
  });
  assert.equal(lineageAbort.ok, false);
  assert.equal(lineageAbort.transcript.totalBalanceDeltaMicroPi, "0");

  // Fault D: forged aiDirectSigning = true
  const aiAbort = executeAtomicCrossEpochNetting({
    batchId: "V6-TEST-ABORT-AI",
    initialBalances: initial,
    legs: baseLegs.map((l, i) => (i === 1 ? { ...l, aiDirectSigning: true } : l)),
  });
  assert.equal(aiAbort.ok, false);
  assert.equal(aiAbort.transcript.error?.code, ERR_AI_SIGNING_FORBIDDEN);
  assert.equal(aiAbort.transcript.totalBalanceDeltaMicroPi, "0");
});

test("V6.2: anti-arbitrage guard quarantines circular CB <-> NCB wash loops and forces NCB taint on external hops", () => {
  const clean = evaluateArbitragePolicy({ edges: createSampleCleanTransferGraph() });
  assert.equal(clean.verdict, "POLICY_ALLOW");
  assert.equal(clean.allowedAsCb, true);

  const extAcyclic = evaluateArbitragePolicy({
    edges: [
      {
        edgeId: "EXT-A",
        fromNode: "USER-1",
        toNode: "CEX-1",
        provenanceClass: "CB",
        amountMicroPi: 1_000_000n,
        isExternalExchange: true,
        timestampUnixSec: 1_700_000_010n,
      },
    ],
  });
  assert.equal(extAcyclic.verdict, "POLICY_FORCE_NCB_TAINT");
  assert.equal(extAcyclic.allowedAsCb, false);

  const wash = evaluateArbitragePolicy({ edges: createSampleWashLoopTransferGraph() });
  assert.notEqual(wash.verdict, "POLICY_ALLOW");
  assert.equal(wash.verdict, "POLICY_QUARANTINE_CYCLE");
  assert.equal(wash.allowedAsCb, false);
  assert.equal(wash.error?.code, ERR_ARBITRAGE_CYCLE_DETECTED);
  assert.equal(wash.detectedCycles.length, 1);
  assert.equal(wash.timestampReorderingDetected, true);
});

test("V6.3: op-audit-pack/6.0 validates schema and rejects any single-byte edit", () => {
  const schema = JSON.parse(
    readFileSync(
      resolve(process.cwd(), "schemas/op-audit-pack-6.0.schema.json"),
      "utf8"
    )
  ) as Parameters<typeof validateAgainstSchema>[1];

  const netting = executeAtomicCrossEpochNetting({
    batchId: "PACK-TEST",
    initialBalances: createSampleAtomicInitialBalances(),
    legs: createSampleAtomicLegs(),
  });
  const arb = evaluateArbitragePolicy({
    edges: createSampleWashLoopTransferGraph(),
  });

  const pack = buildAuditPackV6({
    packId: "ORION-AUDIT-PACK-TEST-006",
    epoch: 6,
    generatedAtIso: "2026-12-31T03:45:00.000Z",
    opEnvelopeV1Sha256: sha256Hex("v1"),
    opReadinessV2Sha256: sha256Hex("v2"),
    opProofBundleV3Sha256: sha256Hex("v3"),
    opConformanceV4Sha256: sha256Hex("v4"),
    opSolvencyV5Sha256: sha256Hex("v5"),
    atomicNettingTranscript: netting.transcript,
    arbitragePolicyReport: arb,
  });

  assert.deepEqual(validateAgainstSchema(pack, schema), []);
  assert.equal(verifyAuditPackV6(pack).valid, true);

  // Single-character tamper in packId must fail manifest verification
  const tamperedId = { ...pack, packId: "ORION-AUDIT-PACK-TEST-007" };
  assert.equal(verifyAuditPackV6(tamperedId).valid, false);
  assert.equal(verifyAuditPackV6(tamperedId).manifestDigestMatches, false);

  // Single-character tamper in embedded transcript must fail both checks
  const tamperedInner = {
    ...pack,
    atomicNettingTranscript: {
      ...pack.atomicNettingTranscript,
      batchId: "PACK-TESU",
    },
  };
  assert.equal(verifyAuditPackV6(tamperedInner).valid, false);
  assert.equal(verifyAuditPackV6(tamperedInner).nettingDigestValid, false);
});

test("V6.4: lossless migration from v1, v2, v3, v4, and v5 to v6 preserves BigInt strings and rollback", () => {
  const v5 = {
    ...createDefaultPersistedStateV5(),
    epoch: 12,
    verifiedReservesUsdMicro: "888888000000000",
    solvencyAccounts: [
      {
        rawAccountId: "acct-keep",
        provenanceClass: "CB" as const,
        balanceMicroPi: "4200000",
      },
    ],
  };
  const fromV5 = migrateV5ToV6(v5);
  assert.equal(fromV5.version, 6);
  assert.equal(fromV5.migratedFromVersion, 5);
  assert.equal(fromV5.epoch, 12);
  assert.equal(fromV5.verifiedReservesUsdMicro, "888888000000000");
  assert.equal(fromV5.solvencyAccounts[0]?.balanceMicroPi, "4200000");

  const rollbackV5 = exportV5RollbackSnapshot(fromV5);
  assert.equal(rollbackV5.version, 5);
  assert.equal(rollbackV5.verifiedReservesUsdMicro, "888888000000000");

  const fromV4 = migrateV4ToV6({
    ...createDefaultPersistedStateV4(),
    selectedJurisdiction: "ID_DOMESTIC",
  });
  assert.equal(fromV4.version, 6);
  assert.equal(fromV4.migratedFromVersion, 4);
  assert.equal(fromV4.selectedJurisdiction, "ID_DOMESTIC");

  const fromV3 = migrateV3ToV6({
    ...createDefaultPersistedStateV3(),
    pilotState: {
      ...createDefaultPersistedStateV3().pilotState,
      merchantDailyUsedMicroPi: "333000",
    },
  });
  assert.equal(fromV3.version, 6);
  assert.equal(fromV3.migratedFromVersion, 3);
  assert.equal(fromV3.pilotState.merchantDailyUsedMicroPi, "333000");

  const fromV2 = migrateV2ToV6({
    ...createDefaultPersistedStateV2(),
    chaosSeed: "777666555",
  });
  assert.equal(fromV2.version, 6);
  assert.equal(fromV2.migratedFromVersion, 2);
  assert.equal(fromV2.chaosSeed, "777666555");

  const fromV1 = migrateV1ToV6({
    ...createDefaultPersistedStateV1(),
    activeAmountMicroPi: "6283180",
  });
  assert.equal(fromV1.version, 6);
  assert.equal(fromV1.migratedFromVersion, 1);
  assert.equal(fromV1.activeAmountMicroPi, "6283180");
});
