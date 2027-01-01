/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V13.0 Crypto-Agile PQ Envelope Migrator, Bit-Exact Full-System Replay
 * Verifier & Zero-Trust Offline Auditor invariant tests.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  OrionParityError,
} from "../packages/shared/src/index.ts";
import { createDefaultPassports } from "../packages/conformance-passport/src/index.ts";
import {
  ATTEST_V13_SCHEMA,
  ERR_PQ_AI_SIGNING_FORBIDDEN,
  ERR_PQ_DOWNGRADE_FORBIDDEN,
  ERR_PQ_QUORUM_SHORTFALL,
  migrateEnvelopeToV13,
  verifyAttestV13,
} from "../packages/pq-migrator/src/index.ts";
import {
  createDefaultReplayTranscript,
  ERR_REPLAY_ROOT_DIVERGENCE,
  executeTranscriptReplay,
  verifyTranscriptReplay,
} from "../packages/transcript-replay/src/index.ts";
import { auditBundleZeroTrust } from "../packages/zerotrust-verifier/src/index.ts";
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
  exportV12RollbackSnapshot,
  migrateV1ToV13,
  migrateV2ToV13,
  migrateV3ToV13,
  migrateV4ToV13,
  migrateV5ToV13,
  migrateV6ToV13,
  migrateV7ToV13,
  migrateV8ToV13,
  migrateV9ToV13,
  migrateV10ToV13,
  migrateV11ToV13,
  migrateV12ToV13,
} from "../src/state.ts";

test("V13 guardrails remain locked to SIMULATION / SANDBOX and AI_DIRECT_SIGNING = false", () => {
  assert.equal(EXECUTION_MODE, "SIMULATION / SANDBOX");
  assert.equal(AI_DIRECT_SIGNING, false);
});

test("V13 pq-migrator upgrades ED25519_SIM -> HYBRID -> ML_DSA_65_SIM and passes Draft 2020-12 schema", () => {
  const schemaPath = path.resolve(
    process.cwd(),
    "schemas/op-attest-v13-13.0.schema.json"
  );
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8")) as Record<
    string,
    unknown
  >;

  const passport = createDefaultPassports(1, 200)[0]!;
  const replay = executeTranscriptReplay(createDefaultReplayTranscript());
  const reviewers = ["PQ-HW-01", "PQ-HW-02", "PQ-HW-03"];

  const hybrid = migrateEnvelopeToV13({
    legacySchema: passport.schema,
    legacyDigestSha256: passport.contentDigestSha256,
    sourceSuite: "ED25519_SIM",
    targetSuite: "HYBRID_ED25519_ML_DSA_65_SIM",
    approvedReviewerIds: reviewers,
    epoch: 13,
    replayRootSha256: replay.headRootSha256,
  });

  const fullPq = migrateEnvelopeToV13({
    legacySchema: hybrid.schema,
    legacyDigestSha256: hybrid.contentDigestSha256,
    sourceSuite: "HYBRID_ED25519_ML_DSA_65_SIM",
    targetSuite: "ML_DSA_65_SIM",
    approvedReviewerIds: reviewers,
    epoch: 13,
    replayRootSha256: replay.headRootSha256,
  });

  assert.equal(fullPq.schema, ATTEST_V13_SCHEMA);
  assert.equal(fullPq.simulationOnly, true);
  assert.equal(fullPq.hsmCertifiedInBrowser, false);
  assert.equal(fullPq.aiDirectSigning, false);
  assert.deepEqual(validateAgainstSchema(hybrid, schema, "$"), []);
  assert.deepEqual(validateAgainstSchema(fullPq, schema, "$"), []);
  assert.equal(verifyAttestV13(hybrid).valid, true);
  assert.equal(verifyAttestV13(fullPq).valid, true);

  // Downgrade ML_DSA_65_SIM -> ED25519_SIM must fail
  assert.throws(
    () =>
      migrateEnvelopeToV13({
        legacySchema: fullPq.schema,
        legacyDigestSha256: fullPq.contentDigestSha256,
        sourceSuite: "ML_DSA_65_SIM",
        targetSuite: "ED25519_SIM",
        approvedReviewerIds: reviewers,
        epoch: 13,
        replayRootSha256: replay.headRootSha256,
      }),
    (err: unknown) =>
      err instanceof OrionParityError && err.code === ERR_PQ_DOWNGRADE_FORBIDDEN
  );

  // < 3 reviewer approvals must fail
  assert.throws(
    () =>
      migrateEnvelopeToV13({
        legacySchema: passport.schema,
        legacyDigestSha256: passport.contentDigestSha256,
        sourceSuite: "ED25519_SIM",
        targetSuite: "ML_DSA_65_SIM",
        approvedReviewerIds: ["PQ-HW-01", "PQ-HW-02"],
        epoch: 13,
        replayRootSha256: replay.headRootSha256,
      }),
    (err: unknown) =>
      err instanceof OrionParityError && err.code === ERR_PQ_QUORUM_SHORTFALL
  );

  // aiDirectSigning: true must fail
  assert.throws(
    () =>
      migrateEnvelopeToV13({
        legacySchema: passport.schema,
        legacyDigestSha256: passport.contentDigestSha256,
        sourceSuite: "ED25519_SIM",
        targetSuite: "ML_DSA_65_SIM",
        approvedReviewerIds: reviewers,
        epoch: 13,
        replayRootSha256: replay.headRootSha256,
        aiDirectSigning: true,
      }),
    (err: unknown) =>
      err instanceof OrionParityError &&
      err.code === ERR_PQ_AI_SIGNING_FORBIDDEN
  );
});

test("V13 transcript-replay detects 1n uPI edit and stripped taint hop", () => {
  const steps = createDefaultReplayTranscript();
  const baseline = executeTranscriptReplay(steps);
  assert.equal(verifyTranscriptReplay(steps, baseline).ok, true);

  // 1n uPI tamper at step 0
  const plusOne = steps.map((s, idx) =>
    idx === 0 ? { ...s, amountMicroPi: "2500001" } : s
  );
  const diff1 = verifyTranscriptReplay(plusOne, baseline);
  assert.equal(diff1.ok, false);
  assert.equal(diff1.errorCode, ERR_REPLAY_ROOT_DIVERGENCE);
  assert.equal(diff1.divergedStepIndex, 0);

  // Stripped taint hop at step 4
  const stripped = steps.map((s) =>
    s.kind === "NCB_EXCHANGE_HOP"
      ? { ...s, kind: "CB_CLEAR" as const, originClass: "CB" as const }
      : s
  );
  const diff2 = verifyTranscriptReplay(stripped, baseline);
  assert.equal(diff2.ok, false);
  assert.equal(diff2.errorCode, ERR_REPLAY_ROOT_DIVERGENCE);
  assert.equal(diff2.divergedStepIndex, 4);
});

test("V13 zerotrust-verifier rejects aiDirectSigning: true, float literals, taint reversion, and reserve bypass", () => {
  const passport = createDefaultPassports(1, 200)[0]!;
  const replay = executeTranscriptReplay(createDefaultReplayTranscript());
  const validAttest = migrateEnvelopeToV13({
    legacySchema: passport.schema,
    legacyDigestSha256: passport.contentDigestSha256,
    sourceSuite: "ED25519_SIM",
    targetSuite: "ML_DSA_65_SIM",
    approvedReviewerIds: ["PQ-HW-01", "PQ-HW-02", "PQ-HW-03"],
    epoch: 13,
    replayRootSha256: replay.headRootSha256,
  });

  const clean = auditBundleZeroTrust(JSON.stringify(validAttest));
  assert.equal(clean.overallPassed, true);
  assert.equal(clean.networkRequestsMade, 0);

  const aiPoison = auditBundleZeroTrust(
    JSON.stringify({ ...validAttest, aiDirectSigning: true })
  );
  assert.equal(aiPoison.overallPassed, false);

  const floatPoison = auditBundleZeroTrust(
    JSON.stringify({
      schema: "op-merchant-catalog/12.0",
      mode: EXECUTION_MODE,
      aiDirectSigning: false,
      unitPriceMicroPi: 0.5,
    })
  );
  assert.equal(floatPoison.overallPassed, false);

  const reservePoison = auditBundleZeroTrust(
    JSON.stringify({
      schema: "op-merchant-catalog/12.0",
      mode: EXECUTION_MODE,
      aiDirectSigning: false,
      reserveCoverageBps: "9999",
      fiatCheckoutAllowed: true,
    })
  );
  assert.equal(reservePoison.overallPassed, false);

  const taintPoison = auditBundleZeroTrust(
    JSON.stringify({
      schema: "op-envelope/1.0",
      mode: EXECUTION_MODE,
      aiDirectSigning: false,
      diodeState: "TAINTED_EXCHANGE",
      provenanceClass: "CB",
    })
  );
  assert.equal(taintPoison.overallPassed, false);
});

test("V13 lossless migrations from v1..v12 to v13 and v12 rollback snapshot", () => {
  const cases = [
    [1, migrateV1ToV13(createDefaultPersistedStateV1())],
    [2, migrateV2ToV13(createDefaultPersistedStateV2())],
    [3, migrateV3ToV13(createDefaultPersistedStateV3())],
    [4, migrateV4ToV13(createDefaultPersistedStateV4())],
    [5, migrateV5ToV13(createDefaultPersistedStateV5())],
    [6, migrateV6ToV13(createDefaultPersistedStateV6())],
    [7, migrateV7ToV13(createDefaultPersistedStateV7())],
    [8, migrateV8ToV13(createDefaultPersistedStateV8())],
    [9, migrateV9ToV13(createDefaultPersistedStateV9())],
    [10, migrateV10ToV13(createDefaultPersistedStateV10())],
    [11, migrateV11ToV13(createDefaultPersistedStateV11())],
    [12, migrateV12ToV13(createDefaultPersistedStateV12())],
  ] as const;

  for (const [fromVersion, migrated] of cases) {
    assert.equal(migrated.version, 13);
    assert.equal(migrated.migratedFromVersion, fromVersion);
    assert.equal(migrated.pqSourceSuite, "ED25519_SIM");
    assert.equal(migrated.pqTargetSuite, "HYBRID_ED25519_ML_DSA_65_SIM");
    assert.equal(migrated.replayTranscript.length, 6);
  }

  const v13 = migrateV12ToV13(createDefaultPersistedStateV12());
  const rollback = exportV12RollbackSnapshot(v13);
  assert.equal(rollback.version, 12);
});
