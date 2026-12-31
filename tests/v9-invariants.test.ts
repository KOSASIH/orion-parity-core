/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V9.0 Invariant & Regression Test Suite:
 *  1. Compound faults trigger deterministic keyless containment with 0n supply
 *     drift and preserve every TAINTED_EXCHANGE flag intact.
 *  2. USD/IDR fiat payouts stay halted while reserveCoverageBps < 10_000n.
 *  3. No quarantine lock clears without explicit 3-of-5 human/hardware quorum,
 *     passing post-checks, and aiDirectSigning === false.
 *  4. op-incident/9.0 passes Draft 2020-12 schema validation & tamper checks.
 *  5. Lossless v1–v8 -> v9 localStorage migrations preserve BigInt decimal strings
 *     and produce valid rollback snapshots.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
} from "../packages/shared/src/index.ts";
import { runSelfHealingSupervisor } from "../packages/self-healer/src/index.ts";
import {
  attemptReleaseQuarantineLock,
  ERR_HEALER_AI_SIGNING_FORBIDDEN,
  ERR_HEALER_POSTCHECK_FAILED,
  ERR_HEALER_QUORUM_REQUIRED,
  ERR_HEALER_RESERVE_NOT_RESTORED,
  verifyQuarantineRegistryIntegrity,
} from "../packages/quarantine-registry/src/index.ts";
import {
  buildIncidentReportV9,
  INCIDENT_REPORT_SCHEMA,
  verifyIncidentReportV9,
} from "../packages/remediation-playbook/src/index.ts";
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
  exportV8RollbackSnapshot,
  migrateV1ToV9,
  migrateV2ToV9,
  migrateV3ToV9,
  migrateV4ToV9,
  migrateV5ToV9,
  migrateV6ToV9,
  migrateV7ToV9,
  migrateV8ToV9,
} from "../src/state.ts";

test("V9.0 Self-Healer: compound faults contain deterministically with 0n drift and fiat halted below 10,000 bps", () => {
  const res = runSelfHealingSupervisor({
    epoch: 9,
    injectWalChecksumFault: true,
    reserveCoverageBps: 9_999n,
    injectFederationFork: true,
    injectBftEquivocation: true,
    injectArbitrageCycle: true,
  });

  assert.equal(res.mode, EXECUTION_MODE);
  assert.equal(res.aiDirectSigning, AI_DIRECT_SIGNING);
  assert.equal(res.faultCount, 5);
  assert.equal(res.containedCount, 5);
  assert.equal(res.supplyDriftMicroPi, "0");
  assert.equal(res.taintedFlagsPreserved, true);
  assert.equal(res.circuitBreakerState, "CIRCUIT_BREAKER_OPEN");
  assert.equal(res.usdFiatPayoutAllowed, false);
  assert.equal(res.idrFiatPayoutAllowed, false);
  assert.deepEqual(res.domesticRailsDecoupled, ["BI-FAST", "QRIS"]);
  assert.equal(verifyQuarantineRegistryIntegrity(res.registry).valid, true);
});

test("V9.0 Quarantine Registry: lock release requires 3-of-5 human quorum, post-checks, and restored reserves", () => {
  const healer = runSelfHealingSupervisor({
    epoch: 9,
    injectWalChecksumFault: true,
    reserveCoverageBps: 9_999n,
  });

  const aiBlocked = attemptReleaseQuarantineLock({
    registry: healer.registry,
    incidentId: "INC-EP9-WAL-TAIL",
    approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"],
    postChecksPassed: true,
    reserveCoverageBps: 10_500n,
    aiDirectSigningAttempt: true,
  });
  assert.equal(aiBlocked.ok, false);
  assert.equal(aiBlocked.errorCode, ERR_HEALER_AI_SIGNING_FORBIDDEN);

  const postCheckBlocked = attemptReleaseQuarantineLock({
    registry: healer.registry,
    incidentId: "INC-EP9-WAL-TAIL",
    approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"],
    postChecksPassed: false,
    reserveCoverageBps: 10_500n,
  });
  assert.equal(postCheckBlocked.ok, false);
  assert.equal(postCheckBlocked.errorCode, ERR_HEALER_POSTCHECK_FAILED);

  const reserveBlocked = attemptReleaseQuarantineLock({
    registry: healer.registry,
    incidentId: "INC-EP9-RESERVE-CLIFF",
    approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"],
    postChecksPassed: true,
    reserveCoverageBps: 9_999n,
  });
  assert.equal(reserveBlocked.ok, false);
  assert.equal(reserveBlocked.errorCode, ERR_HEALER_RESERVE_NOT_RESTORED);

  const quorumBlocked = attemptReleaseQuarantineLock({
    registry: healer.registry,
    incidentId: "INC-EP9-WAL-TAIL",
    approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING"],
    postChecksPassed: true,
    reserveCoverageBps: 10_500n,
  });
  assert.equal(quorumBlocked.ok, false);
  assert.equal(quorumBlocked.errorCode, ERR_HEALER_QUORUM_REQUIRED);

  const released = attemptReleaseQuarantineLock({
    registry: healer.registry,
    incidentId: "INC-EP9-RESERVE-CLIFF",
    approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"],
    postChecksPassed: true,
    reserveCoverageBps: 10_500n,
  });
  assert.equal(released.ok, true);
  assert.equal(released.entry?.taintFlagsPreserved, true);
  assert.equal(verifyQuarantineRegistryIntegrity(released.registry).valid, true);
});

test("V9.0 Incident Report (op-incident/9.0): Draft 2020-12 schema valid and tamper-evident", () => {
  const healerResult = runSelfHealingSupervisor({
    epoch: 9,
    injectWalChecksumFault: true,
    reserveCoverageBps: 9_999n,
    injectFederationFork: true,
    injectArbitrageCycle: true,
  });
  const report = buildIncidentReportV9({
    reportId: "ORION-INCIDENT-TEST-009",
    healerResult,
  });
  assert.equal(report.schema, INCIDENT_REPORT_SCHEMA);
  assert.equal(report.aiDirectSigning, false);
  assert.equal(verifyIncidentReportV9(report).valid, true);

  const schema = JSON.parse(
    readFileSync(
      resolve(process.cwd(), "schemas/op-incident-9.0.schema.json"),
      "utf8"
    )
  ) as Parameters<typeof validateAgainstSchema>[1];
  assert.deepEqual(validateAgainstSchema(report, schema), []);

  assert.equal(
    verifyIncidentReportV9({ ...report, reportId: "ORION-INCIDENT-TEST-010" }).valid,
    false
  );
});

test("V9.0 State Migrations: v1–v8 migrate losslessly to v9 and rollback to v8", () => {
  assert.equal(
    migrateV1ToV9({ ...createDefaultPersistedStateV1(), activeAmountMicroPi: "8880001" }).activeAmountMicroPi,
    "8880001"
  );
  assert.equal(
    migrateV2ToV9({ ...createDefaultPersistedStateV2(), chaosSeed: "717171" }).chaosSeed,
    "717171"
  );
  assert.equal(
    migrateV3ToV9({ ...createDefaultPersistedStateV3(), epoch: 15 }).epoch,
    15
  );
  assert.equal(
    migrateV4ToV9({ ...createDefaultPersistedStateV4(), selectedJurisdiction: "ID_DOMESTIC" }).selectedJurisdiction,
    "ID_DOMESTIC"
  );
  assert.deepEqual(
    migrateV5ToV9({ ...createDefaultPersistedStateV5(), bftOnlineValidators: ["VAL-03-COMPLIANCE"] }).bftOnlineValidators,
    ["VAL-03-COMPLIANCE"]
  );
  assert.equal(
    migrateV6ToV9({ ...createDefaultPersistedStateV6(), marketNcbUsdMicro: "3333333" }).marketNcbUsdMicro,
    "3333333"
  );
  assert.equal(
    migrateV7ToV9({ ...createDefaultPersistedStateV7(), fuzzSeed: "55443322" }).fuzzSeed,
    "55443322"
  );

  const m8 = migrateV8ToV9({ ...createDefaultPersistedStateV8(), walCommittedSeqFloor: 9 });
  assert.equal(m8.version, 9);
  assert.equal(m8.migratedFromVersion, 8);
  assert.equal(m8.walCommittedSeqFloor, 9);

  const rollback = exportV8RollbackSnapshot({ ...m8, activeTab: 29 });
  assert.equal(rollback.version, 8);
  assert.equal(rollback.activeTab, 0);
  assert.equal(rollback.walCommittedSeqFloor, 9);
  assert.equal(rollback.migratedFromVersion, null);
});
