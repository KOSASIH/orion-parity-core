/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V16.0 Invariant & Property Tests:
 * - Delay-Tolerant Offline Sync Relay (op-dtn-bundle/16.0 schema, parent chain, replay nonce, orphan, corruption, AI signing guard)
 * - Monotonic Epoch Clock Guard (pure BigInt HLC, rollback detection, stale epoch/sequence, AI signing guard)
 * - Multi-Site Replica Merge Verifier (commutativity, idempotence, NCB taint & breaker dominance, 3-of-5 conflict resolution)
 * - Policy Lock across all 15 schemas & lossless v1-v15 -> v16 migrations with v15 rollback snapshot
 */

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  PEG_USD_MICRO,
  sha256Hex,
} from "../packages/shared/src/index.ts";
import {
  createDefaultDtnChain,
  createDtnSyncBundle,
  createInitialDtnRelayState,
  DTN_GENESIS_DIGEST,
  verifyAndApplyDtnBundle,
} from "../packages/dtn-sync-relay/src/index.ts";
import {
  compareHlc,
  createInitialClockGuardState,
  verifyMonotonicEpochEvent,
} from "../packages/epoch-clock-guard/src/index.ts";
import {
  createSampleReplicaBranches,
  mergeReplicaSnapshots,
  type ReplicaSnapshot,
} from "../packages/replica-merge/src/index.ts";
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
  exportV15RollbackSnapshot,
  migrateV1ToV16,
  migrateV2ToV16,
  migrateV3ToV16,
  migrateV4ToV16,
  migrateV5ToV16,
  migrateV6ToV16,
  migrateV7ToV16,
  migrateV8ToV16,
  migrateV9ToV16,
  migrateV10ToV16,
  migrateV11ToV16,
  migrateV12ToV16,
  migrateV13ToV16,
  migrateV14ToV16,
  migrateV15ToV16,
} from "../src/state.ts";
import { validateAgainstSchema } from "../scripts/validate-schema.ts";

function hasErrorCode(code: string): (err: unknown) => boolean {
  return (err: unknown) =>
    err instanceof Error &&
    "code" in err &&
    (err as { code?: string }).code === code;
}

test("V16.0 DTN Sync Relay: schema validity, parent links, replay/orphan/corrupt/AI rejection", () => {
  const schema = JSON.parse(
    readFileSync(
      resolve(process.cwd(), "schemas/op-dtn-bundle-16.0.schema.json"),
      "utf8"
    )
  ) as Parameters<typeof validateAgainstSchema>[1];

  const chain = createDefaultDtnChain();
  assert.equal(chain.length, 2);
  let state = createInitialDtnRelayState();

  for (const bundle of chain) {
    assert.equal(bundle.mode, EXECUTION_MODE);
    assert.equal(bundle.aiDirectSigning, AI_DIRECT_SIGNING);
    assert.equal(validateAgainstSchema(bundle, schema).length, 0);
    state = verifyAndApplyDtnBundle(state, bundle);
  }

  assert.equal(state.headDigestSha256, chain[1]!.contentDigestSha256);
  assert.equal(state.cumulativeCbMicroPi, 2_500_000n);
  assert.equal(state.cumulativeNcbMicroPi, 250_000n);
  assert.equal(state.taintLatched, true);
  assert.equal(state.seenNonces.length, 2);

  // Replay nonce rejected
  assert.throws(
    () => verifyAndApplyDtnBundle(state, chain[0]!),
    hasErrorCode("ERR_DTN_REPLAY_NONCE")
  );

  // Orphan parent rejected
  const orphan = createDtnSyncBundle({
    bundleId: "DTN-ORPHAN-001",
    epoch: 16,
    sequence: 9,
    parentBundleDigestSha256: sha256Hex("MISSING-PARENT"),
    replayNonce: "NONCE-ORPHAN-0001",
    cbStateRootSha256: sha256Hex("CB-ORPHAN"),
    ncbStateRootSha256: sha256Hex("NCB-ORPHAN"),
    cbDeltaMicroPi: 1n,
    ncbDeltaMicroPi: 0n,
    taintedExchangeLatched: false,
    reserveCoverageBps: 10_000n,
    hlcWallUnixSec: 1_798_800_999n,
    hlcLogical: 0,
  });
  assert.equal(validateAgainstSchema(orphan, schema).length, 0);
  assert.throws(
    () => verifyAndApplyDtnBundle(state, orphan),
    hasErrorCode("ERR_DTN_ORPHAN_BUNDLE")
  );

  // Tampered checksum rejected
  const tampered = {
    ...chain[0]!,
    replayNonce: "NONCE-FRESH-TAMPERED",
    cbDeltaMicroPi: "99999999",
  };
  assert.throws(
    () => verifyAndApplyDtnBundle(createInitialDtnRelayState(), tampered),
    hasErrorCode("ERR_DTN_BUNDLE_CORRUPT")
  );

  // Automated AI signing rejected
  const aiBad = {
    ...chain[0]!,
    aiDirectSigning: true,
  };
  assert.throws(
    () => verifyAndApplyDtnBundle(createInitialDtnRelayState(), aiBad),
    hasErrorCode("ERR_DTN_AI_SIGNING_FORBIDDEN")
  );

  // Genesis parent accepted on fresh state
  assert.equal(chain[0]!.parentBundleDigestSha256, DTN_GENESIS_DIGEST);
});

test("V16.0 Epoch Clock Guard: monotonic HLC progression, rollback, stale epoch, and AI guard", () => {
  assert.equal(
    compareHlc({ wallUnixSec: 100n, logical: 0n }, { wallUnixSec: 100n, logical: 1n }),
    -1
  );
  assert.equal(
    compareHlc({ wallUnixSec: 101n, logical: 0n }, { wallUnixSec: 100n, logical: 9n }),
    1
  );
  assert.equal(
    compareHlc({ wallUnixSec: 100n, logical: 2n }, { wallUnixSec: 100n, logical: 2n }),
    0
  );

  let state = createInitialClockGuardState({
    epoch: 16,
    sequence: 0,
    wallUnixSec: 1_798_800_000n,
    logical: 0n,
    maxBackwardSkewSec: 5n,
  });

  state = verifyMonotonicEpochEvent(state, {
    eventId: "EV-1",
    epoch: 16,
    sequence: 1,
    wallUnixSec: "1798800010",
    logical: "0",
    aiDirectSigning: false,
  });
  assert.equal(state.sequence, 1);
  assert.equal(state.hlc.wallUnixSec, 1_798_800_010n);
  assert.equal(state.hlc.logical, 0n);

  // Allowed minor skew advances logical clock without rolling back wall clock
  state = verifyMonotonicEpochEvent(state, {
    eventId: "EV-2",
    epoch: 16,
    sequence: 2,
    wallUnixSec: "1798800006",
    logical: "3",
    aiDirectSigning: false,
  });
  assert.equal(state.hlc.wallUnixSec, 1_798_800_010n);
  assert.equal(state.hlc.logical, 4n);

  // Rollback exceeding maxBackwardSkewSec rejected
  assert.throws(
    () =>
      verifyMonotonicEpochEvent(state, {
        eventId: "EV-ROLLBACK",
        epoch: 16,
        sequence: 3,
        wallUnixSec: "1798800000",
        logical: "0",
      }),
    hasErrorCode("ERR_CLOCK_ROLLBACK_DETECTED")
  );

  // Stale epoch rejected
  assert.throws(
    () =>
      verifyMonotonicEpochEvent(state, {
        eventId: "EV-STALE-EPOCH",
        epoch: 15,
        sequence: 99,
        wallUnixSec: "1798800020",
        logical: "0",
      }),
    hasErrorCode("ERR_STALE_EPOCH_REJECTED")
  );

  // Out-of-order / duplicate sequence in same epoch rejected
  assert.throws(
    () =>
      verifyMonotonicEpochEvent(state, {
        eventId: "EV-DUP-SEQ",
        epoch: 16,
        sequence: 2,
        wallUnixSec: "1798800020",
        logical: "0",
      }),
    hasErrorCode("ERR_STALE_EPOCH_REJECTED")
  );

  // AI signing rejected
  assert.throws(
    () =>
      verifyMonotonicEpochEvent(state, {
        eventId: "EV-AI",
        epoch: 16,
        sequence: 3,
        wallUnixSec: "1798800020",
        logical: "0",
        aiDirectSigning: true,
      }),
    hasErrorCode("ERR_CLOCK_AI_SIGNING_FORBIDDEN")
  );
});

test("V16.0 Replica Merge: commutativity, idempotence, taint/breaker dominance, and 3-of-5 conflict quorum", () => {
  const { siteA, siteB } = createSampleReplicaBranches();

  // Commutativity
  const ab = mergeReplicaSnapshots(siteA, siteB);
  const ba = mergeReplicaSnapshots(siteB, siteA);
  assert.equal(ab.mode, EXECUTION_MODE);
  assert.equal(ab.aiDirectSigning, AI_DIRECT_SIGNING);
  assert.equal(ab.mergeDigestSha256, ba.mergeDigestSha256);

  // Dominance checks: NCB / TAINTED_EXCHANGE & CIRCUIT_BREAKER_OPEN / min bps dominate
  assert.equal(ab.provenanceClass, "NCB");
  assert.equal(ab.diodeState, "TAINTED_EXCHANGE");
  assert.equal(ab.circuitBreakerState, "CIRCUIT_BREAKER_OPEN");
  assert.equal(ab.reserveCoverageBps, "9999");
  assert.deepEqual(ab.lineageUnitIds, ["UNIT-001", "UNIT-002", "UNIT-003"]);
  assert.equal(ab.hlcWallUnixSec, "1798800150");
  assert.equal(ab.hlcLogical, "1");

  // Idempotence
  const aa = mergeReplicaSnapshots(siteA, siteA);
  assert.equal(aa.provenanceClass, siteA.provenanceClass);
  assert.equal(aa.diodeState, siteA.diodeState);
  assert.equal(aa.circuitBreakerState, siteA.circuitBreakerState);
  assert.equal(aa.reserveCoverageBps, String(siteA.reserveCoverageBps));
  assert.equal(aa.hlcWallUnixSec, String(siteA.hlcWallUnixSec));
  assert.equal(aa.hlcLogical, String(siteA.hlcLogical));
  assert.equal(aa.epoch, siteA.epoch);
  assert.equal(aa.sequence, siteA.sequence);
  assert.deepEqual(aa.lineageUnitIds, ["UNIT-001", "UNIT-002"]);

  // Conflicting uncommitted ledger roots require 3-of-5 unique human/hardware approvers
  const conflictB: ReplicaSnapshot = {
    ...siteB,
    uncommittedLedgerRootSha256: sha256Hex("DIVERGENT-ROOT-EP16"),
  };
  assert.throws(
    () =>
      mergeReplicaSnapshots(siteA, conflictB, {
        manualQuorumApproverIds: ["OP-1", "OP-1", "OP-2"],
      }),
    hasErrorCode("ERR_REPLICA_CONFLICT_MANUAL_QUORUM")
  );

  const resolvedAB = mergeReplicaSnapshots(siteA, conflictB, {
    manualQuorumApproverIds: ["OP-1", "OP-2", "OP-3"],
  });
  const resolvedBA = mergeReplicaSnapshots(conflictB, siteA, {
    manualQuorumApproverIds: ["OP-3", "OP-1", "OP-2"],
  });
  assert.equal(resolvedAB.conflictResolvedByQuorum, true);
  assert.equal(resolvedAB.mergeDigestSha256, resolvedBA.mergeDigestSha256);

  // Automated AI signing rejected
  assert.throws(
    () =>
      mergeReplicaSnapshots(
        { ...siteA, aiDirectSigning: true },
        siteB
      ),
    hasErrorCode("ERR_REPLICA_AI_SIGNING_FORBIDDEN")
  );
});

test("V16.0 Policy Lock holds across all 15 schemas", () => {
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
  assert.ok(report.schemasInspected >= 15);
});

test("V16.0 State Migrations: v1-v15 migrate losslessly to v16 and rollback to v15", () => {
  const migrations = [
    { from: 1, out: migrateV1ToV16({ ...createDefaultPersistedStateV1(), activeAmountMicroPi: "5100001" }) },
    { from: 2, out: migrateV2ToV16({ ...createDefaultPersistedStateV2(), activeAmountMicroPi: "5100002" }) },
    { from: 3, out: migrateV3ToV16({ ...createDefaultPersistedStateV3(), activeAmountMicroPi: "5100003" }) },
    { from: 4, out: migrateV4ToV16({ ...createDefaultPersistedStateV4(), activeAmountMicroPi: "5100004" }) },
    { from: 5, out: migrateV5ToV16({ ...createDefaultPersistedStateV5(), activeAmountMicroPi: "5100005" }) },
    { from: 6, out: migrateV6ToV16({ ...createDefaultPersistedStateV6(), activeAmountMicroPi: "5100006" }) },
    { from: 7, out: migrateV7ToV16({ ...createDefaultPersistedStateV7(), activeAmountMicroPi: "5100007" }) },
    { from: 8, out: migrateV8ToV16({ ...createDefaultPersistedStateV8(), activeAmountMicroPi: "5100008" }) },
    { from: 9, out: migrateV9ToV16({ ...createDefaultPersistedStateV9(), activeAmountMicroPi: "5100009" }) },
    { from: 10, out: migrateV10ToV16({ ...createDefaultPersistedStateV10(), activeAmountMicroPi: "5100010" }) },
    { from: 11, out: migrateV11ToV16({ ...createDefaultPersistedStateV11(), activeAmountMicroPi: "5100011" }) },
    { from: 12, out: migrateV12ToV16({ ...createDefaultPersistedStateV12(), activeAmountMicroPi: "5100012" }) },
    { from: 13, out: migrateV13ToV16({ ...createDefaultPersistedStateV13(), activeAmountMicroPi: "5100013" }) },
    { from: 14, out: migrateV14ToV16({ ...createDefaultPersistedStateV14(), activeAmountMicroPi: "5100014" }) },
    { from: 15, out: migrateV15ToV16({ ...createDefaultPersistedStateV15(), activeAmountMicroPi: "5100015" }) },
  ];

  for (const m of migrations) {
    assert.equal(m.out.version, 16);
    assert.equal(m.out.migratedFromVersion, m.from);
    assert.equal(m.out.activeAmountMicroPi, String(5100000 + m.from));
    assert.equal(m.out.pegUsdMicro, PEG_USD_MICRO.toString(10));
    assert.equal(m.out.clockMaxBackwardSkewSec, "0");
    assert.equal(m.out.replicaSiteAReserveBps, "10850");
    assert.equal(m.out.replicaSiteBReserveBps, "9999");
    assert.equal(m.out.replicaSiteBTainted, true);
    assert.ok(m.out.priorSnapshotJson !== null);
  }

  const v16 = migrations[14]!.out;
  const v15Rollback = exportV15RollbackSnapshot(v16);
  assert.equal(v15Rollback.version, 15);
  assert.equal(v15Rollback.activeAmountMicroPi, "5100015");
});
