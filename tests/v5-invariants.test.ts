/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V5.0 Invariant & Property Tests:
 *   1. Two conflicting epoch roots can never both finalize under N = 5, f = 1,
 *      finality halts below 4 honest attestations, AI votes fail unconditionally,
 *      and TAINTED_EXCHANGE cannot revert across view changes.
 *   2. Any negative liability leaf (-1n) in packages/zk-solvency fails immediately
 *      with ERR_NEGATIVE_LIABILITY_LEAF; valid commitments validate against
 *      schemas/op-solvency-5.0.schema.json and trip CIRCUIT_BREAKER_OPEN below 10,000 bps.
 *   3. Shadow replay never mutates source fixtures and reports exact parity diffs.
 *   4. v1, v2, v3, and v4 persisted states migrate losslessly to v5 with rollback export.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { canonicalJsonStringify, sha256Hex } from "../packages/shared/src/index.ts";
import {
  createValidatorVote,
  DEFAULT_BFT_VALIDATORS,
  ERR_AI_SIGNING_FORBIDDEN,
  ERR_BFT_EQUIVOCATION_DETECTED,
  ERR_BFT_QUORUM_SHORTFALL,
  ERR_BFT_TAINT_REVERSION_BLOCKED,
  runBftFinalityRound,
} from "../packages/bft-finality/src/index.ts";
import {
  buildZkSolvencyCommitment,
  createSampleSolvencyAccounts,
  ERR_NEGATIVE_LIABILITY_LEAF,
  verifyZkSolvencyCommitment,
} from "../packages/zk-solvency/src/index.ts";
import {
  createSampleLegacyShadowEvents,
  replayShadowTraffic,
} from "../packages/shadow-gateway/src/index.ts";
import {
  createDefaultPersistedStateV1,
  createDefaultPersistedStateV2,
  createDefaultPersistedStateV3,
  createDefaultPersistedStateV4,
  exportV4RollbackSnapshot,
  migrateV1ToV5,
  migrateV2ToV5,
  migrateV3ToV5,
  migrateV4ToV5,
} from "../src/state.ts";
import { validateAgainstSchema } from "../scripts/validate-schema.ts";

test("V5.1: BFT N=5, f=1 blocks conflicting roots, quorum shortfall, AI votes, and taint reversion", () => {
  const rootA = sha256Hex("epoch-5-root-A");
  const rootB = sha256Hex("epoch-5-root-B");

  // 4/5 honest votes finalize cleanly
  const honest4 = DEFAULT_BFT_VALIDATORS.slice(0, 4).map((v) =>
    createValidatorVote({
      validatorId: v.validatorId,
      epoch: 5,
      view: 1,
      proposedRootSha256: rootA,
      provenanceClass: "CB",
      diodeState: "LOCKED_INTERNAL",
    })
  );
  const okRound = runBftFinalityRound({ epoch: 5, view: 1, votes: honest4 });
  assert.equal(okRound.ok, true);
  assert.equal(okRound.status, "FINALIZED");
  assert.equal(okRound.checkpoint?.aiDirectSigning, false);
  assert.equal(okRound.checkpoint?.honestVotesCount, 4);

  // 3/5 votes must halt finality
  const shortfall = runBftFinalityRound({
    epoch: 5,
    view: 1,
    votes: honest4.slice(0, 3),
  });
  assert.equal(shortfall.ok, false);
  assert.equal(shortfall.status, "HALTED_QUORUM_SHORTFALL");
  assert.equal(shortfall.error?.code, ERR_BFT_QUORUM_SHORTFALL);

  // Split conflicting roots across validators can never finalize
  const splitVotes = [
    ...DEFAULT_BFT_VALIDATORS.slice(0, 3).map((v) =>
      createValidatorVote({
        validatorId: v.validatorId,
        epoch: 5,
        view: 1,
        proposedRootSha256: rootA,
        provenanceClass: "CB",
        diodeState: "LOCKED_INTERNAL",
      })
    ),
    ...DEFAULT_BFT_VALIDATORS.slice(3, 5).map((v) =>
      createValidatorVote({
        validatorId: v.validatorId,
        epoch: 5,
        view: 1,
        proposedRootSha256: rootB,
        provenanceClass: "CB",
        diodeState: "LOCKED_INTERNAL",
      })
    ),
  ];
  const splitRes = runBftFinalityRound({ epoch: 5, view: 1, votes: splitVotes });
  assert.equal(splitRes.ok, false);
  assert.equal(splitRes.error?.code, ERR_BFT_EQUIVOCATION_DETECTED);

  // Double-vote equivocation by single validator triggers ERR_BFT_EQUIVOCATION_DETECTED
  const equivVotes = [
    ...honest4,
    createValidatorVote({
      validatorId: "VAL-01-TREASURY",
      epoch: 5,
      view: 1,
      proposedRootSha256: rootB,
      provenanceClass: "CB",
      diodeState: "LOCKED_INTERNAL",
    }),
  ];
  const equivRes = runBftFinalityRound({ epoch: 5, view: 1, votes: equivVotes });
  assert.equal(equivRes.ok, false);
  assert.equal(equivRes.error?.code, ERR_BFT_EQUIVOCATION_DETECTED);
  assert.ok(equivRes.equivocatingValidators.includes("VAL-01-TREASURY"));

  // Forged AI vote fails unconditionally
  const aiRes = runBftFinalityRound({
    epoch: 5,
    view: 1,
    votes: [
      ...honest4,
      {
        validatorId: "VAL-05-MERCHANT",
        epoch: 5,
        view: 1,
        proposedRootSha256: rootA,
        provenanceClass: "CB",
        diodeState: "LOCKED_INTERNAL",
        aiDirectSigning: true,
        voteDigestSha256: "0".repeat(64),
      },
    ],
  });
  assert.equal(aiRes.ok, false);
  assert.equal(aiRes.error?.code, ERR_AI_SIGNING_FORBIDDEN);

  // Tainted prior checkpoint prevents reverting to CB across view changes
  const taintedVotes = DEFAULT_BFT_VALIDATORS.slice(0, 4).map((v) =>
    createValidatorVote({
      validatorId: v.validatorId,
      epoch: 5,
      view: 1,
      proposedRootSha256: rootA,
      provenanceClass: "NCB",
      diodeState: "TAINTED_EXCHANGE",
    })
  );
  const taintedCp = runBftFinalityRound({
    epoch: 5,
    view: 1,
    votes: taintedVotes,
  }).checkpoint;
  assert.ok(taintedCp);
  assert.equal(taintedCp.permanentlyTainted, true);

  const revertAttempt = runBftFinalityRound({
    epoch: 5,
    view: 2,
    votes: DEFAULT_BFT_VALIDATORS.slice(0, 4).map((v) =>
      createValidatorVote({
        validatorId: v.validatorId,
        epoch: 5,
        view: 2,
        proposedRootSha256: rootB,
        provenanceClass: "CB",
        diodeState: "LOCKED_INTERNAL",
      })
    ),
    priorCheckpoint: taintedCp,
  });
  assert.equal(revertAttempt.ok, false);
  assert.equal(revertAttempt.error?.code, ERR_BFT_TAINT_REVERSION_BLOCKED);
});

test("V5.2: zk-solvency rejects -1n leaf, validates op-solvency/5.0 schema, and trips breaker < 10,000 bps", () => {
  const schema = JSON.parse(
    readFileSync(
      resolve(process.cwd(), "schemas/op-solvency-5.0.schema.json"),
      "utf8"
    )
  ) as Parameters<typeof validateAgainstSchema>[1];

  const accounts = createSampleSolvencyAccounts();

  // Valid solvent commitment
  const okRes = buildZkSolvencyCommitment({
    epoch: 5,
    timestampIso: "2026-12-31T02:50:00.000Z",
    accounts,
    verifiedReservesUsdMicro: 1_320_000_000_000n,
  });
  assert.equal(okRes.ok, true);
  assert.ok(okRes.commitment);
  assert.equal(okRes.commitment.circuitBreakerState, "CLOSED");
  assert.equal(okRes.commitment.fiatPayoutPermitted, true);
  assert.equal(okRes.commitment.nonNegativeLeavesVerified, true);
  assert.deepEqual(validateAgainstSchema(okRes.commitment, schema), []);
  assert.equal(verifyZkSolvencyCommitment(okRes.commitment).valid, true);

  // Under-reserved commitment trips CIRCUIT_BREAKER_OPEN
  const deficitRes = buildZkSolvencyCommitment({
    epoch: 5,
    timestampIso: "2026-12-31T02:50:00.000Z",
    accounts,
    verifiedReservesUsdMicro: 1_200_000_000_000n,
  });
  assert.equal(deficitRes.ok, true);
  assert.ok(deficitRes.commitment);
  assert.equal(deficitRes.commitment.circuitBreakerState, "CIRCUIT_BREAKER_OPEN");
  assert.equal(deficitRes.commitment.fiatPayoutPermitted, false);
  assert.deepEqual(validateAgainstSchema(deficitRes.commitment, schema), []);

  // Any negative leaf (-1n) fails immediately
  const negRes = buildZkSolvencyCommitment({
    epoch: 5,
    timestampIso: "2026-12-31T02:50:00.000Z",
    accounts: [
      ...accounts,
      { rawAccountId: "acct-neg", provenanceClass: "CB", balanceMicroPi: -1n },
    ],
    verifiedReservesUsdMicro: 1_320_000_000_000n,
  });
  assert.equal(negRes.ok, false);
  assert.equal(negRes.error?.code, ERR_NEGATIVE_LIABILITY_LEAF);
});

test("V5.3: shadow replay never mutates source fixtures and reports all 4 deterministic parity verdicts", () => {
  const sourceEvents = createSampleLegacyShadowEvents();
  const snapshotBefore = canonicalJsonStringify(sourceEvents);
  const report = replayShadowTraffic(sourceEvents);
  const snapshotAfter = canonicalJsonStringify(sourceEvents);

  assert.equal(snapshotBefore, snapshotAfter);
  assert.equal(report.shadowReadOnly, true);
  assert.equal(report.upstreamMutated, false);
  assert.equal(report.inputImmutabilityVerified, true);
  assert.equal(report.aiDirectSigning, false);
  assert.equal(report.exactMatches, 1);
  assert.equal(report.taintDowngrades, 1);
  assert.equal(report.reserveHolds, 1);
  assert.equal(report.railSeparationAlerts, 1);
});

test("V5.4: lossless migration from v1, v2, v3, and v4 to v5 preserves BigInt strings and rollback", () => {
  const v4 = {
    ...createDefaultPersistedStateV4(),
    epoch: 9,
    verifiedReservesUsdMicro: "555555000000000",
    selectedJurisdiction: "ID_DOMESTIC" as const,
  };
  const fromV4 = migrateV4ToV5(v4);
  assert.equal(fromV4.version, 5);
  assert.equal(fromV4.migratedFromVersion, 4);
  assert.equal(fromV4.epoch, 9);
  assert.equal(fromV4.verifiedReservesUsdMicro, "555555000000000");
  assert.equal(fromV4.selectedJurisdiction, "ID_DOMESTIC");
  assert.equal(fromV4.bftOnlineValidators.length, 5);
  assert.ok(fromV4.solvencyAccounts.length >= 5);

  const rollbackV4 = exportV4RollbackSnapshot(fromV4);
  assert.equal(rollbackV4.version, 4);
  assert.equal(rollbackV4.verifiedReservesUsdMicro, "555555000000000");

  const fromV3 = migrateV3ToV5({
    ...createDefaultPersistedStateV3(),
    pilotState: {
      ...createDefaultPersistedStateV3().pilotState,
      merchantDailyUsedMicroPi: "777000",
    },
  });
  assert.equal(fromV3.version, 5);
  assert.equal(fromV3.migratedFromVersion, 3);
  assert.equal(fromV3.pilotState.merchantDailyUsedMicroPi, "777000");

  const fromV2 = migrateV2ToV5({
    ...createDefaultPersistedStateV2(),
    chaosSeed: "123456789",
  });
  assert.equal(fromV2.version, 5);
  assert.equal(fromV2.migratedFromVersion, 2);
  assert.equal(fromV2.chaosSeed, "123456789");

  const fromV1 = migrateV1ToV5({
    ...createDefaultPersistedStateV1(),
    activeAmountMicroPi: "3141590",
  });
  assert.equal(fromV1.version, 5);
  assert.equal(fromV1.migratedFromVersion, 1);
  assert.equal(fromV1.activeAmountMicroPi, "3141590");
});
