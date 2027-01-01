/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V17.0 Invariant & Property Tests:
 * - Cross-Book Inclusion Proof Bridge (Merkle root, nullifier reuse, supply mismatch, promotion, AI guard)
 * - Timelocked Quorum Freeze Governor (3-of-5 quorum, ERR_TIMELOCK_NOT_ELAPSED, < 10,000 bps block, AI guard)
 * - Long-Horizon Cold Archive Scrubber (op-cold-archive/17.0 schema, bit-rot, parent link, taint drop, AI guard)
 * - Policy Lock across all 16 schemas & lossless v1-v16 -> v17 migrations with v16 rollback snapshot
 */

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  PEG_USD_MICRO,
} from "../packages/shared/src/index.ts";
import {
  createInitialProofBridgeState,
  createSampleBridgeClaims,
  verifyCrossBookInclusionProof,
} from "../packages/proof-bridge/src/index.ts";
import {
  completeUnfreeze,
  createInitialFreezeGovernorState,
  startTimelockCooldown,
  triggerEmergencyFreeze,
} from "../packages/freeze-governor/src/index.ts";
import {
  createSampleColdArchive,
  scrubColdArchive,
} from "../packages/cold-archive-scrub/src/index.ts";
import { inspectRepositoryPolicyArtifacts } from "../packages/policy-lock/src/index.ts";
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
  exportV16RollbackSnapshot,
  migrateV1ToV17,
  migrateV2ToV17,
  migrateV3ToV17,
  migrateV4ToV17,
  migrateV5ToV17,
  migrateV6ToV17,
  migrateV7ToV17,
  migrateV8ToV17,
  migrateV9ToV17,
  migrateV10ToV17,
  migrateV11ToV17,
  migrateV12ToV17,
  migrateV13ToV17,
  migrateV14ToV17,
  migrateV15ToV17,
  migrateV16ToV17,
} from "../src/state.ts";
import { validateAgainstSchema } from "../scripts/validate-schema.ts";

function hasErrorCode(code: string): (err: unknown) => boolean {
  return (err: unknown) =>
    err instanceof Error &&
    "code" in err &&
    (err as { code?: string }).code === code;
}

test("V17.0 Proof Bridge: verifies isolated CB/NCB Merkle proofs and blocks replay/mismatch/promotion/AI", () => {
  const { cbClaim, ncbClaim } = createSampleBridgeClaims();
  let state = createInitialProofBridgeState();

  const r1 = verifyCrossBookInclusionProof(state, cbClaim);
  assert.equal(r1.receipt.mode, EXECUTION_MODE);
  assert.equal(r1.receipt.aiDirectSigning, AI_DIRECT_SIGNING);
  assert.equal(r1.receipt.booksIsolated, true);
  assert.equal(r1.receipt.doubleCountPrevented, true);
  state = r1.nextState;

  const r2 = verifyCrossBookInclusionProof(state, ncbClaim);
  state = r2.nextState;
  assert.equal(state.verifiedCount, 2);
  assert.equal(state.cbVerifiedVolumeMicroPi, 1_500_000n);
  assert.equal(state.ncbVerifiedVolumeMicroPi, 750_000n);

  // Replayed nullifier must fail
  assert.throws(
    () => verifyCrossBookInclusionProof(state, cbClaim),
    hasErrorCode("ERR_BRIDGE_NULLIFIER_REUSED")
  );

  // Supply mismatch (+1 micro-PI) must fail
  assert.throws(
    () =>
      verifyCrossBookInclusionProof(createInitialProofBridgeState(), {
        ...cbClaim,
        claimedAmountMicroPi: "1500001",
      }),
    hasErrorCode("ERR_BRIDGE_SUPPLY_MISMATCH")
  );

  // Cross-book total supply drift must fail
  assert.throws(
    () =>
      verifyCrossBookInclusionProof(createInitialProofBridgeState(), {
        ...cbClaim,
        cbBookSupplyAfterMicroPi: "5000001",
      }),
    hasErrorCode("ERR_BRIDGE_SUPPLY_MISMATCH")
  );

  // Claiming CB after external exchange hop must fail
  assert.throws(
    () =>
      verifyCrossBookInclusionProof(createInitialProofBridgeState(), {
        ...ncbClaim,
        claimedProvenance: "CB",
      }),
    hasErrorCode("ERR_DIODE_IRREVERSIBLE_PROMOTION")
  );

  // AI signing must fail
  assert.throws(
    () =>
      verifyCrossBookInclusionProof(createInitialProofBridgeState(), {
        ...cbClaim,
        aiDirectSigning: true,
      }),
    hasErrorCode("ERR_BRIDGE_AI_SIGNING_FORBIDDEN")
  );
});

test("V17.0 Freeze Governor: enforces 3-of-5 quorum, timelock expiry, 10,000 bps reserve gate, and AI guard", () => {
  const approvers = ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"];
  let state = createInitialFreezeGovernorState({
    epoch: 17,
    timelockDurationEpochs: 3,
    wallUnixSec: 1_798_900_000n,
  });
  assert.equal(state.phase, "RUNNING");

  // Immediate protective freeze permitted
  state = triggerEmergencyFreeze(state, {
    reason: "RESERVE_BREACH",
    epoch: 17,
    sequence: 1,
    wallUnixSec: 1_798_900_010n,
  });
  assert.equal(state.phase, "FROZEN_EMERGENCY");

  // Duplicate signer shortfall (< 3 distinct) blocked
  assert.throws(
    () =>
      startTimelockCooldown(state, {
        approverIds: ["HSM-01-TREASURY", "HSM-01-TREASURY", "HSM-02-CLEARING"],
        epoch: 17,
        sequence: 2,
        wallUnixSec: 1_798_900_020n,
      }),
    hasErrorCode("ERR_FREEZE_QUORUM_SHORTFALL")
  );

  // 3-of-5 moves to TIMELOCK_COOLDOWN (unlock eligible at epoch 20)
  state = startTimelockCooldown(state, {
    approverIds: approvers,
    epoch: 17,
    sequence: 2,
    wallUnixSec: 1_798_900_020n,
  });
  assert.equal(state.phase, "TIMELOCK_COOLDOWN");
  assert.equal(state.unlockEligibleEpoch, 20);

  // Premature unfreeze before timelock expiry blocked
  assert.throws(
    () =>
      completeUnfreeze(state, {
        approverIds: approvers,
        reserveCoverageBps: 10_500n,
        epoch: 19,
        sequence: 1,
        wallUnixSec: 1_798_900_120n,
      }),
    hasErrorCode("ERR_TIMELOCK_NOT_ELAPSED")
  );

  // Unfreeze below MIN_RESERVE_BPS blocked even after timelock expiry
  assert.throws(
    () =>
      completeUnfreeze(state, {
        approverIds: approvers,
        reserveCoverageBps: 9_999n,
        epoch: 20,
        sequence: 1,
        wallUnixSec: 1_798_900_220n,
      }),
    hasErrorCode("ERR_CIRCUIT_BREAKER_OPEN")
  );

  // Automated AI signing blocked
  assert.throws(
    () =>
      completeUnfreeze(state, {
        approverIds: approvers,
        reserveCoverageBps: 10_500n,
        epoch: 20,
        sequence: 1,
        wallUnixSec: 1_798_900_220n,
        aiDirectSigning: true,
      }),
    hasErrorCode("ERR_FREEZE_AI_SIGNING_FORBIDDEN")
  );

  // Valid recovery after timelock expiry + healthy reserve + 3-of-5 quorum
  state = completeUnfreeze(state, {
    approverIds: approvers,
    reserveCoverageBps: 10_000n,
    epoch: 20,
    sequence: 1,
    wallUnixSec: 1_798_900_220n,
  });
  assert.equal(state.phase, "RUNNING");
});

test("V17.0 Cold Archive Scrubber: op-cold-archive/17.0 schema validity and bit-rot/taint/AI detection", () => {
  const schema = JSON.parse(
    readFileSync(
      resolve(process.cwd(), "schemas/op-cold-archive-17.0.schema.json"),
      "utf8"
    )
  ) as Parameters<typeof validateAgainstSchema>[1];

  const clean = createSampleColdArchive();
  const cleanReport = scrubColdArchive(clean);
  assert.equal(cleanReport.intact, true);
  assert.equal(cleanReport.findings.length, 0);
  assert.equal(cleanReport.taintLatched, true);
  assert.equal(validateAgainstSchema(cleanReport, schema).length, 0);

  // Single-character flip (bit-rot) detected
  const bitRot = clean.map((e, i) =>
    i === 4 ? { ...e, cbVolumeMicroPi: "400001" } : e
  );
  const bitRotReport = scrubColdArchive(bitRot);
  assert.equal(bitRotReport.intact, false);
  assert.ok(
    bitRotReport.findings.some((f) => f.code === "ERR_ARCHIVE_BIT_ROT_DETECTED")
  );
  assert.equal(validateAgainstSchema(bitRotReport, schema).length, 0);

  // Dropped TAINTED_EXCHANGE marker detected
  const droppedTaint = clean.map((e, i) =>
    i === 10 ? { ...e, taintedExchangeLatched: false } : e
  );
  const taintReport = scrubColdArchive(droppedTaint);
  assert.equal(taintReport.intact, false);
  assert.ok(
    taintReport.findings.some((f) => f.code === "ERR_ARCHIVE_TAINT_DROPPED")
  );

  // Missing schema version detected
  const missingSchemaReport = scrubColdArchive(clean.slice(0, clean.length - 1));
  assert.equal(missingSchemaReport.intact, false);
  assert.ok(
    missingSchemaReport.findings.some(
      (f) => f.code === "ERR_ARCHIVE_MISSING_SCHEMA_VERSION"
    )
  );

  // AI signing poison detected
  const aiBad = clean.map((e, i) => (i === 0 ? { ...e, aiDirectSigning: true } : e));
  const aiReport = scrubColdArchive(aiBad);
  assert.equal(aiReport.intact, false);
  assert.ok(
    aiReport.findings.some((f) => f.code === "ERR_ARCHIVE_AI_SIGNING_FORBIDDEN")
  );
});

test("V17.0 Policy Lock holds across all 16 schemas", () => {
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
  assert.ok(report.schemasInspected >= 16);
});

test("V17.0 State Migrations: v1-v16 migrate losslessly to v17 and rollback to v16", () => {
  const migrations = [
    { from: 1, out: migrateV1ToV17({ ...createDefaultPersistedStateV1(), activeAmountMicroPi: "6100001" }) },
    { from: 2, out: migrateV2ToV17({ ...createDefaultPersistedStateV2(), activeAmountMicroPi: "6100002" }) },
    { from: 3, out: migrateV3ToV17({ ...createDefaultPersistedStateV3(), activeAmountMicroPi: "6100003" }) },
    { from: 4, out: migrateV4ToV17({ ...createDefaultPersistedStateV4(), activeAmountMicroPi: "6100004" }) },
    { from: 5, out: migrateV5ToV17({ ...createDefaultPersistedStateV5(), activeAmountMicroPi: "6100005" }) },
    { from: 6, out: migrateV6ToV17({ ...createDefaultPersistedStateV6(), activeAmountMicroPi: "6100006" }) },
    { from: 7, out: migrateV7ToV17({ ...createDefaultPersistedStateV7(), activeAmountMicroPi: "6100007" }) },
    { from: 8, out: migrateV8ToV17({ ...createDefaultPersistedStateV8(), activeAmountMicroPi: "6100008" }) },
    { from: 9, out: migrateV9ToV17({ ...createDefaultPersistedStateV9(), activeAmountMicroPi: "6100009" }) },
    { from: 10, out: migrateV10ToV17({ ...createDefaultPersistedStateV10(), activeAmountMicroPi: "6100010" }) },
    { from: 11, out: migrateV11ToV17({ ...createDefaultPersistedStateV11(), activeAmountMicroPi: "6100011" }) },
    { from: 12, out: migrateV12ToV17({ ...createDefaultPersistedStateV12(), activeAmountMicroPi: "6100012" }) },
    { from: 13, out: migrateV13ToV17({ ...createDefaultPersistedStateV13(), activeAmountMicroPi: "6100013" }) },
    { from: 14, out: migrateV14ToV17({ ...createDefaultPersistedStateV14(), activeAmountMicroPi: "6100014" }) },
    { from: 15, out: migrateV15ToV17({ ...createDefaultPersistedStateV15(), activeAmountMicroPi: "6100015" }) },
    { from: 16, out: migrateV16ToV17({ ...createDefaultPersistedStateV16(), activeAmountMicroPi: "6100016" }) },
  ];

  for (const m of migrations) {
    assert.equal(m.out.version, 17);
    assert.equal(m.out.migratedFromVersion, m.from);
    assert.equal(m.out.activeAmountMicroPi, String(6100000 + m.from));
    assert.equal(m.out.pegUsdMicro, PEG_USD_MICRO.toString(10));
    assert.equal(m.out.freezeTimelockDurationEpochs, 3);
    assert.equal(m.out.freezeReserveBps, "10250");
    assert.equal(m.out.bridgeReplayAttempted, false);
    assert.ok(m.out.priorSnapshotJson !== null);
  }

  const v17 = migrations[15]!.out;
  const v16Rollback = exportV16RollbackSnapshot(v17);
  assert.equal(v16Rollback.version, 16);
  assert.equal(v16Rollback.activeAmountMicroPi, "6100016");
});
