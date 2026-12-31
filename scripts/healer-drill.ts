/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Self-Healing Supervisor Fault Drill (`pnpm run healer:drill`).
 * Executes a compound multi-fault drill (truncated WAL tail + 9,999 bps reserve
 * cliff + federation fork + BFT equivocation + arbitrage wash-loop), confirms
 * deterministic containment, 0n supply drift, intact TAINTED_EXCHANGE flags,
 * fiat payout pause, and quorum-gated lock release. Exits 1 on any violation.
 */

import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import { runSelfHealingSupervisor } from "../packages/self-healer/src/index.ts";
import {
  attemptReleaseQuarantineLock,
  ERR_HEALER_AI_SIGNING_FORBIDDEN,
  ERR_HEALER_QUORUM_REQUIRED,
  ERR_HEALER_RESERVE_NOT_RESTORED,
} from "../packages/quarantine-registry/src/index.ts";

const drill = runSelfHealingSupervisor({
  epoch: 9,
  injectWalChecksumFault: true,
  reserveCoverageBps: 9_999n,
  injectFederationFork: true,
  injectBftEquivocation: true,
  injectArbitrageCycle: true,
});

// Verify release guards on fiat reserve lock
const aiAttempt = attemptReleaseQuarantineLock({
  registry: drill.registry,
  incidentId: "INC-EP9-RESERVE-CLIFF",
  approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"],
  postChecksPassed: true,
  reserveCoverageBps: 10_500n,
  aiDirectSigningAttempt: true,
});
const belowReserveAttempt = attemptReleaseQuarantineLock({
  registry: drill.registry,
  incidentId: "INC-EP9-RESERVE-CLIFF",
  approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"],
  postChecksPassed: true,
  reserveCoverageBps: 9_999n,
});
const shortfallAttempt = attemptReleaseQuarantineLock({
  registry: drill.registry,
  incidentId: "INC-EP9-WAL-TAIL",
  approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING"],
  postChecksPassed: true,
  reserveCoverageBps: 10_500n,
});
const quorumRelease = attemptReleaseQuarantineLock({
  registry: drill.registry,
  incidentId: "INC-EP9-WAL-TAIL",
  approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"],
  postChecksPassed: true,
  reserveCoverageBps: 10_500n,
});

const ok =
  drill.aiDirectSigning === false &&
  drill.faultCount === 5 &&
  drill.containedCount === 5 &&
  drill.supplyDriftMicroPi === "0" &&
  drill.taintedFlagsPreserved &&
  drill.registryValid &&
  drill.circuitBreakerState === "CIRCUIT_BREAKER_OPEN" &&
  !drill.usdFiatPayoutAllowed &&
  !drill.idrFiatPayoutAllowed &&
  !aiAttempt.ok &&
  aiAttempt.errorCode === ERR_HEALER_AI_SIGNING_FORBIDDEN &&
  !belowReserveAttempt.ok &&
  belowReserveAttempt.errorCode === ERR_HEALER_RESERVE_NOT_RESTORED &&
  !shortfallAttempt.ok &&
  shortfallAttempt.errorCode === ERR_HEALER_QUORUM_REQUIRED &&
  quorumRelease.ok;

console.log("================================================================================");
console.log(` ORION-PARITY Self-Healing Supervisor Drill (V9.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Digest: ${drill.contentDigestSha256}`);
console.log("================================================================================");
console.log(`Compound Faults Contained : ${drill.containedCount} / ${drill.faultCount}`);
console.log(`Supply Drift / Taint Kept : ${drill.supplyDriftMicroPi} μPI / ${String(drill.taintedFlagsPreserved)}`);
console.log(`Breaker / Fiat Allowed    : ${drill.circuitBreakerState} / USD=${String(drill.usdFiatPayoutAllowed)}, IDR=${String(drill.idrFiatPayoutAllowed)}`);
console.log(`AI Sign Release Guard     : BLOCKED (${aiAttempt.errorCode ?? "NONE"})`);
console.log(`Reserve < 10k bps Guard   : BLOCKED (${belowReserveAttempt.errorCode ?? "NONE"})`);
console.log(`2-of-5 Shortfall Guard    : BLOCKED (${shortfallAttempt.errorCode ?? "NONE"})`);
console.log(`3-of-5 Human Release      : ALLOWED (ok=${String(quorumRelease.ok)})`);

if (process.argv.includes("--json")) {
  console.log("\n" + prettyJsonStringify(drill));
}

if (!ok) {
  console.error("\nFAIL: Self-healing drill invariant violated.");
  process.exit(1);
}

console.log("\nOverall: SELF-HEALING SUPERVISOR DRILL PASSED");
