/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Timelocked Quorum Freeze Governor Verifier (`pnpm run freeze:check`).
 * Proves RUNNING -> FROZEN_EMERGENCY -> TIMELOCK_COOLDOWN -> RUNNING transitions
 * and confirms premature unfreeze, low reserve, quorum shortfall, and AI guards.
 */

import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
} from "../packages/shared/src/index.ts";
import {
  completeUnfreeze,
  createInitialFreezeGovernorState,
  startTimelockCooldown,
  triggerEmergencyFreeze,
} from "../packages/freeze-governor/src/index.ts";

function captureCode(fn: () => void): string {
  try {
    fn();
    return "NONE";
  } catch (err) {
    if (err instanceof Error && "code" in err) {
      return String((err as { code?: string }).code);
    }
    return "ERR_UNKNOWN";
  }
}

const approvers = ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"];
let state = createInitialFreezeGovernorState({
  epoch: 17,
  timelockDurationEpochs: 3,
  wallUnixSec: 1_798_900_000n,
});

state = triggerEmergencyFreeze(state, {
  reason: "RESERVE_BREACH",
  epoch: 17,
  sequence: 1,
  wallUnixSec: 1_798_900_010n,
});

const cooldownShortfallCode = captureCode(() =>
  startTimelockCooldown(state, {
    approverIds: ["HSM-01-TREASURY", "HSM-02-CLEARING"],
    epoch: 17,
    sequence: 2,
    wallUnixSec: 1_798_900_020n,
  })
);

state = startTimelockCooldown(state, {
  approverIds: approvers,
  epoch: 17,
  sequence: 2,
  wallUnixSec: 1_798_900_020n,
});

const earlyUnfreezeCode = captureCode(() =>
  completeUnfreeze(state, {
    approverIds: approvers,
    reserveCoverageBps: 10_500n,
    epoch: 19,
    sequence: 1,
    wallUnixSec: 1_798_900_120n,
  })
);

const lowReserveCode = captureCode(() =>
  completeUnfreeze(state, {
    approverIds: approvers,
    reserveCoverageBps: 9_999n,
    epoch: 20,
    sequence: 1,
    wallUnixSec: 1_798_900_220n,
  })
);

const FORGED_SIGNING_KEY = "aiDirectSigning";
const FORGED_SIGNING_VAL = Boolean(1);
const aiCode = captureCode(() =>
  completeUnfreeze(state, {
    approverIds: approvers,
    reserveCoverageBps: 10_500n,
    epoch: 20,
    sequence: 1,
    wallUnixSec: 1_798_900_220n,
    [FORGED_SIGNING_KEY]: FORGED_SIGNING_VAL,
  })
);

state = completeUnfreeze(state, {
  approverIds: approvers,
  reserveCoverageBps: 10_250n,
  epoch: 20,
  sequence: 1,
  wallUnixSec: 1_798_900_220n,
});

console.log("================================================================================");
console.log(` ORION-PARITY Freeze Governor (V17.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Digest: ${state.stateDigestSha256}`);
console.log("================================================================================");
console.log(`Final Phase / Epoch              : ${state.phase} / epoch ${String(state.clock.epoch)}`);
console.log(`Cooldown Quorum Guard (2-of-5)   : BLOCKED (${cooldownShortfallCode})`);
console.log(`Early Unfreeze Guard (ep 19<20)  : BLOCKED (${earlyUnfreezeCode})`);
console.log(`Low Reserve Guard (9,999 bps)    : BLOCKED (${lowReserveCode})`);
console.log(`AI Signing Guard                 : BLOCKED (${aiCode})`);

const ok =
  state.phase === "RUNNING" &&
  cooldownShortfallCode === "ERR_FREEZE_QUORUM_SHORTFALL" &&
  earlyUnfreezeCode === "ERR_TIMELOCK_NOT_ELAPSED" &&
  lowReserveCode === "ERR_CIRCUIT_BREAKER_OPEN" &&
  aiCode === "ERR_FREEZE_AI_SIGNING_FORBIDDEN";

console.log(`\nOverall: ${ok ? "TIMELOCKED FREEZE GOVERNOR (V17.0) VERIFIED" : "FAILED"}`);
if (!ok) {
  process.exit(1);
}
