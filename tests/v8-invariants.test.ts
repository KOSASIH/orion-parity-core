/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V8.0 Invariant & Regression Test Suite:
 *  1. Truncated WAL tails, mid-flight crashes, and out-of-order replays never
 *     corrupt committed balances (0n drift) and preserve TAINTED_EXCHANGE flags.
 *  2. Compacted epoch snapshots preserve CB/NCB supply to 0n delta, retain all
 *     taint inclusion proofs, and reject dropped taint or 1n μPI drift.
 *  3. Repeated op-release/8.0 manifest builds produce identical SHA-256 roots
 *     (including CRLF -> LF normalization), validate against Draft 2020-12 schema,
 *     and detect single-line artifact drift.
 *  4. Lossless v1–v7 -> v8 localStorage migrations preserve BigInt decimal strings
 *     and export valid rollback snapshots.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
} from "../packages/shared/src/index.ts";
import {
  applyWalFaultMode,
  createSampleCommittedWal,
  ERR_WAL_CHECKSUM_MISMATCH,
  ERR_WAL_OUT_OF_ORDER,
  recoverWalDeterministically,
} from "../packages/wal-recovery/src/index.ts";
import {
  compactEpochHistory,
  createSampleEpochHistory,
  ERR_COMPACTION_SUPPLY_DRIFT,
  ERR_COMPACTION_TAINT_LOSS,
} from "../packages/epoch-compactor/src/index.ts";
import {
  buildReproManifestV8,
  compareReproManifests,
  createSampleReproSourceFiles,
  ERR_REPRO_HASH_MISMATCH,
  RELEASE_MANIFEST_SCHEMA,
  verifyReproManifestDigest,
} from "../packages/repro-attest/src/index.ts";
import { validateAgainstSchema } from "../scripts/validate-schema.ts";
import {
  createDefaultPersistedStateV1,
  createDefaultPersistedStateV2,
  createDefaultPersistedStateV3,
  createDefaultPersistedStateV4,
  createDefaultPersistedStateV5,
  createDefaultPersistedStateV6,
  createDefaultPersistedStateV7,
  exportV7RollbackSnapshot,
  migrateV1ToV8,
  migrateV2ToV8,
  migrateV3ToV8,
  migrateV4ToV8,
  migrateV5ToV8,
  migrateV6ToV8,
  migrateV7ToV8,
} from "../src/state.ts";

test("V8.0 WAL Recovery: truncated tails, mid-flight crashes, and OOO replay recover with 0n drift", () => {
  const baseline = createSampleCommittedWal();

  const truncated = recoverWalDeterministically({
    baselineCommittedWal: baseline,
    replayedFrames: applyWalFaultMode(baseline, "TRUNCATED_TAIL"),
    faultMode: "TRUNCATED_TAIL",
  });
  assert.equal(truncated.mode, EXECUTION_MODE);
  assert.equal(truncated.aiDirectSigning, AI_DIRECT_SIGNING);
  assert.equal(truncated.ok, true);
  assert.equal(truncated.balanceDiscrepancyMicroPi, "0");
  assert.equal(truncated.recoveredTaintCount, truncated.recordedTaintCount);
  assert.equal(truncated.quarantined[0]?.reasonCode, ERR_WAL_CHECKSUM_MISMATCH);
  assert.equal(
    truncated.recoveredStateRootSha256,
    truncated.expectedStateRootSha256
  );

  const midFlight = recoverWalDeterministically({
    baselineCommittedWal: baseline,
    replayedFrames: applyWalFaultMode(baseline, "MID_FLIGHT_CRASH"),
    faultMode: "MID_FLIGHT_CRASH",
  });
  assert.equal(midFlight.ok, true);
  assert.equal(midFlight.rolledBackUncommittedCount, 1);
  assert.equal(midFlight.balanceDiscrepancyMicroPi, "0");

  const ooo = recoverWalDeterministically({
    baselineCommittedWal: baseline,
    replayedFrames: applyWalFaultMode(baseline, "OUT_OF_ORDER_REPLAY"),
    faultMode: "OUT_OF_ORDER_REPLAY",
  });
  assert.equal(ooo.ok, true);
  assert.equal(ooo.quarantined[0]?.reasonCode, ERR_WAL_OUT_OF_ORDER);
  assert.equal(ooo.balanceDiscrepancyMicroPi, "0");
});

test("V8.0 Epoch Compactor: preserves 0n supply delta, retains taint proofs, rejects loss or 1n drift", () => {
  const history = createSampleEpochHistory();
  const clean = compactEpochHistory({ sourceEpochs: history });
  assert.equal(clean.ok, true);
  assert.equal(clean.supplyDriftMicroPi, "0");
  assert.equal(clean.retainedTaintCount, clean.sourceTaintCount);
  assert.ok(clean.snapshot !== null);
  assert.equal(clean.snapshot.aiDirectSigning, false);
  assert.deepEqual(clean.snapshot.retainedBreakerEpochs, [3]);

  const droppedTaint = compactEpochHistory({
    sourceEpochs: history,
    omitTaintTransitionId: "TAINT-EP3-MIX-DUST-02",
  });
  assert.equal(droppedTaint.ok, false);
  assert.equal(droppedTaint.errorCode, ERR_COMPACTION_TAINT_LOSS);
  assert.equal(droppedTaint.snapshot, null);

  const drifted = compactEpochHistory({
    sourceEpochs: history,
    candidateSupplyDeltaCbMicroPi: 1n,
  });
  assert.equal(drifted.ok, false);
  assert.equal(drifted.errorCode, ERR_COMPACTION_SUPPLY_DRIFT);
  assert.equal(drifted.supplyDriftMicroPi, "1");
});

test("V8.0 Repro Manifest: identical SHA-256 roots across LF/CRLF, schema valid, detects mismatch", () => {
  const lfFiles = createSampleReproSourceFiles();
  const crlfFilesReversed = [...lfFiles]
    .reverse()
    .map((f) => ({
      path: f.path,
      content: f.content.replace(/\n/g, "\r\n"),
    }));

  const mA = buildReproManifestV8(lfFiles);
  const mB = buildReproManifestV8(crlfFilesReversed);

  assert.equal(mA.schema, RELEASE_MANIFEST_SCHEMA);
  assert.equal(mA.mode, EXECUTION_MODE);
  assert.equal(mA.aiDirectSigning, false);
  assert.equal(mA.manifestRootSha256, mB.manifestRootSha256);
  assert.equal(compareReproManifests(mA, mB).reproducible, true);
  assert.equal(verifyReproManifestDigest(mA).valid, true);

  const schema = JSON.parse(
    readFileSync(
      resolve(process.cwd(), "schemas/op-release-8.0.schema.json"),
      "utf8"
    )
  ) as Parameters<typeof validateAgainstSchema>[1];
  assert.deepEqual(validateAgainstSchema(mA, schema), []);

  const tamperedB = buildReproManifestV8(
    lfFiles.map((f) =>
      f.path === "packages/shared/src/constants.ts"
        ? { ...f, content: f.content + "// drift\n" }
        : f
    )
  );
  const cmp = compareReproManifests(mA, tamperedB);
  assert.equal(cmp.reproducible, false);
  assert.equal(cmp.mismatchedCount, 1);
  assert.equal(cmp.errorCode, ERR_REPRO_HASH_MISMATCH);
});

test("V8.0 State Migrations: v1–v7 migrate losslessly to v8 and rollback to v7", () => {
  const s1 = { ...createDefaultPersistedStateV1(), activeAmountMicroPi: "5550001" };
  const s2 = { ...createDefaultPersistedStateV2(), chaosSeed: "424242" };
  const s3 = { ...createDefaultPersistedStateV3(), epoch: 12 };
  const s4 = { ...createDefaultPersistedStateV4(), selectedJurisdiction: "SG_CUSTODY" as const };
  const s5 = { ...createDefaultPersistedStateV5(), bftOnlineValidators: ["VAL-02-CLEARING"] };
  const s6 = { ...createDefaultPersistedStateV6(), marketNcbUsdMicro: "2222222" };
  const s7 = { ...createDefaultPersistedStateV7(), fuzzSeed: "99887766" };

  assert.equal(migrateV1ToV8(s1).activeAmountMicroPi, "5550001");
  assert.equal(migrateV1ToV8(s1).migratedFromVersion, 1);
  assert.equal(migrateV2ToV8(s2).chaosSeed, "424242");
  assert.equal(migrateV2ToV8(s2).migratedFromVersion, 2);
  assert.equal(migrateV3ToV8(s3).epoch, 12);
  assert.equal(migrateV3ToV8(s3).migratedFromVersion, 3);
  assert.equal(migrateV4ToV8(s4).selectedJurisdiction, "SG_CUSTODY");
  assert.equal(migrateV4ToV8(s4).migratedFromVersion, 4);
  assert.deepEqual(migrateV5ToV8(s5).bftOnlineValidators, ["VAL-02-CLEARING"]);
  assert.equal(migrateV5ToV8(s5).migratedFromVersion, 5);
  assert.equal(migrateV6ToV8(s6).marketNcbUsdMicro, "2222222");
  assert.equal(migrateV6ToV8(s6).migratedFromVersion, 6);

  const m7 = migrateV7ToV8(s7);
  assert.equal(m7.version, 8);
  assert.equal(m7.migratedFromVersion, 7);
  assert.equal(m7.fuzzSeed, "99887766");

  const rollback = exportV7RollbackSnapshot({ ...m7, activeTab: 26 });
  assert.equal(rollback.version, 7);
  assert.equal(rollback.activeTab, 0);
  assert.equal(rollback.fuzzSeed, "99887766");
  assert.equal(rollback.migratedFromVersion, null);
});
