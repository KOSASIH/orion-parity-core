/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Crash-Recovery WAL & Epoch Compaction Verifier (`pnpm run wal:recover`).
 * Tests clean replay, truncated tail quarantine (ERR_WAL_CHECKSUM_MISMATCH),
 * mid-flight crash rollback, out-of-order replay rejection, and epoch compaction
 * taint/supply guards. Exits 1 on any supply drift, dropped taint, or mismatch.
 */

import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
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

const baselineWal = createSampleCommittedWal();

const clean = recoverWalDeterministically({
  baselineCommittedWal: baselineWal,
  replayedFrames: applyWalFaultMode(baselineWal, "NONE"),
  faultMode: "NONE",
});
const truncated = recoverWalDeterministically({
  baselineCommittedWal: baselineWal,
  replayedFrames: applyWalFaultMode(baselineWal, "TRUNCATED_TAIL"),
  faultMode: "TRUNCATED_TAIL",
});
const midFlight = recoverWalDeterministically({
  baselineCommittedWal: baselineWal,
  replayedFrames: applyWalFaultMode(baselineWal, "MID_FLIGHT_CRASH"),
  faultMode: "MID_FLIGHT_CRASH",
});
const outOfOrder = recoverWalDeterministically({
  baselineCommittedWal: baselineWal,
  replayedFrames: applyWalFaultMode(baselineWal, "OUT_OF_ORDER_REPLAY"),
  faultMode: "OUT_OF_ORDER_REPLAY",
});

const history = createSampleEpochHistory();
const compactClean = compactEpochHistory({ sourceEpochs: history });
const compactTaintDrop = compactEpochHistory({
  sourceEpochs: history,
  omitTaintTransitionId: "TAINT-EP3-MIX-DUST-02",
});
const compactSupplyDrift = compactEpochHistory({
  sourceEpochs: history,
  candidateSupplyDeltaCbMicroPi: 1n,
});

const checksOk =
  clean.ok &&
  clean.balanceDiscrepancyMicroPi === "0" &&
  truncated.ok &&
  truncated.balanceDiscrepancyMicroPi === "0" &&
  truncated.quarantined[0]?.reasonCode === ERR_WAL_CHECKSUM_MISMATCH &&
  midFlight.ok &&
  midFlight.rolledBackUncommittedCount === 1 &&
  outOfOrder.ok &&
  outOfOrder.quarantined[0]?.reasonCode === ERR_WAL_OUT_OF_ORDER &&
  compactClean.ok &&
  compactClean.supplyDriftMicroPi === "0" &&
  !compactTaintDrop.ok &&
  compactTaintDrop.errorCode === ERR_COMPACTION_TAINT_LOSS &&
  !compactSupplyDrift.ok &&
  compactSupplyDrift.errorCode === ERR_COMPACTION_SUPPLY_DRIFT;

console.log("================================================================================");
console.log(` ORION-PARITY Crash-Recovery WAL & Epoch Compactor (V8.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Baseline Root: ${clean.recoveredStateRootSha256}`);
console.log("================================================================================");
console.log(`[1] Clean WAL Replay         : ok=${String(clean.ok)} | drift=${clean.balanceDiscrepancyMicroPi} μPI | taint=${clean.recoveredTaintCount}/${clean.recordedTaintCount}`);
console.log(`[2] Truncated Tail Quarantine: ok=${String(truncated.ok)} | code=${truncated.quarantined[0]?.reasonCode ?? "NONE"} | drift=${truncated.balanceDiscrepancyMicroPi} μPI`);
console.log(`[3] Mid-Flight Crash Rollback: ok=${String(midFlight.ok)} | rolledBack=${midFlight.rolledBackUncommittedCount} | drift=${midFlight.balanceDiscrepancyMicroPi} μPI`);
console.log(`[4] Out-of-Order Guard       : ok=${String(outOfOrder.ok)} | code=${outOfOrder.quarantined[0]?.reasonCode ?? "NONE"} | drift=${outOfOrder.balanceDiscrepancyMicroPi} μPI`);
console.log(`[5] Epoch Compaction (1..5)  : ok=${String(compactClean.ok)} | root=${compactClean.snapshot?.snapshotRootSha256.slice(0, 16) ?? "NONE"}... | drift=${compactClean.supplyDriftMicroPi} μPI`);
console.log(`[6] Dropped Taint Guard      : blocked=${String(!compactTaintDrop.ok)} (${compactTaintDrop.errorCode ?? "NONE"})`);
console.log(`[7] 1n μPI Supply Drift Guard: blocked=${String(!compactSupplyDrift.ok)} (${compactSupplyDrift.errorCode ?? "NONE"})`);

if (process.argv.includes("--json")) {
  console.log(
    "\n" +
      prettyJsonStringify({
        clean,
        truncated,
        midFlight,
        outOfOrder,
        compactClean,
        compactTaintDrop,
        compactSupplyDrift,
      })
  );
}

if (!checksOk) {
  console.error("\nFAIL: WAL recovery or epoch compaction invariant check failed.");
  process.exit(1);
}

console.log("\nOverall: WAL RECOVERY & EPOCH COMPACTION VERIFIED");
