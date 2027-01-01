/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Atomic Cross-Epoch Netting & Arbitrage Cycle Guard (`pnpm run netting:atomic`).
 * Exits with code 1 on any partial commit, cycle bypass, reserve shortfall, or
 * forged aiDirectSigning=true violation.
 */

import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  formatMicroPi,
} from "../packages/shared/src/index.ts";
import {
  createSampleAtomicInitialBalances,
  createSampleAtomicLegs,
  ERR_ATOMIC_BATCH_ABORTED,
  executeAtomicCrossEpochNetting,
} from "../packages/atomic-netting/src/index.ts";
import {
  createSampleCleanTransferGraph,
  createSampleWashLoopTransferGraph,
  ERR_ARBITRAGE_CYCLE_DETECTED,
  evaluateArbitragePolicy,
} from "../packages/arbitrage-guard/src/index.ts";

console.log("================================================================================");
console.log(` ORION-PARITY Atomic Netting & Arbitrage Guard (V6.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)}`);
console.log("================================================================================");

const initialBalances = createSampleAtomicInitialBalances();
const sampleLegs = createSampleAtomicLegs();

// 1. Clean 2PC atomic batch must COMMIT cleanly
const commitRes = executeAtomicCrossEpochNetting({
  batchId: "CLI-ATM-COMMIT-01",
  initialBalances,
  legs: sampleLegs,
});
if (
  !commitRes.ok ||
  commitRes.transcript.finalPhase !== "COMMIT" ||
  commitRes.transcript.aiDirectSigning !== false
) {
  console.error("FAIL: Expected clean atomic batch to COMMIT:", commitRes.transcript.error);
  process.exit(1);
}
console.log(
  `[1] Clean Atomic Batch    : COMMIT (${commitRes.transcript.traces.length} legs | delta=${formatMicroPi(BigInt(commitRes.transcript.totalBalanceDeltaMicroPi))})`
);

// 2. Inject single reserve drop (9,999 bps) -> must ABORT with 0n delta
const abortLegs = sampleLegs.map((leg, idx) =>
  idx === 2 ? { ...leg, reserveCoverageBps: 9_999n } : leg
);
const abortRes = executeAtomicCrossEpochNetting({
  batchId: "CLI-ATM-ABORT-01",
  initialBalances,
  legs: abortLegs,
});
if (
  abortRes.ok ||
  abortRes.transcript.finalPhase !== "ABORT" ||
  abortRes.transcript.totalBalanceDeltaMicroPi !== "0" ||
  abortRes.transcript.error?.code !== ERR_ATOMIC_BATCH_ABORTED
) {
  console.error("FAIL: Atomic abort violated 0n zero-drift invariant.");
  process.exit(1);
}
console.log(
  `[2] Reserve Cliff (9,999) : ABORT (${abortRes.transcript.error.code} | delta=${abortRes.transcript.totalBalanceDeltaMicroPi} μPI)`
);

// 3. Inject quorum shortfall (< 4 of 5) -> must ABORT with 0n delta
const quorumAbort = executeAtomicCrossEpochNetting({
  batchId: "CLI-ATM-QUORUM-01",
  initialBalances,
  legs: sampleLegs.map((leg, idx) =>
    idx === 1 ? { ...leg, bftAttestationCount: 3 } : leg
  ),
});
if (quorumAbort.ok || quorumAbort.transcript.totalBalanceDeltaMicroPi !== "0") {
  console.error("FAIL: Quorum shortfall batch was not aborted cleanly.");
  process.exit(1);
}
console.log(
  `[3] Quorum Shortfall (3/5): ABORT (${quorumAbort.transcript.error?.code ?? "ABORT"} | delta=0 μPI)`
);

// 4. Anti-Arbitrage Policy Kernel checks
const cleanPol = evaluateArbitragePolicy({
  edges: createSampleCleanTransferGraph(),
});
if (cleanPol.verdict !== "POLICY_ALLOW") {
  console.error("FAIL: Clean acyclic CB graph should yield POLICY_ALLOW.");
  process.exit(1);
}
console.log(`[4] Acyclic CB Graph      : ${cleanPol.verdict}`);

const washPol = evaluateArbitragePolicy({
  edges: createSampleWashLoopTransferGraph(),
});
if (
  washPol.verdict !== "POLICY_QUARANTINE_CYCLE" ||
  washPol.allowedAsCb !== false ||
  washPol.error?.code !== ERR_ARBITRAGE_CYCLE_DETECTED
) {
  console.error("FAIL: Circular wash loop was not quarantined.");
  process.exit(1);
}
console.log(
  `[5] Wash-Loop Cycle Graph : ${washPol.verdict} (${washPol.error.code})`
);

console.log("\nOverall: ATOMIC NETTING & ARBITRAGE GUARD VERIFIED");
