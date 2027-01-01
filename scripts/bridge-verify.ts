/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Cross-Book Inclusion Proof Bridge Verifier (`pnpm run bridge:verify`).
 * Verifies Merkle inclusion proofs, nullifier uniqueness, supply conservation,
 * irreversible taint, and AI_DIRECT_SIGNING = false. Exits 1 on any guard breach.
 */

import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
} from "../packages/shared/src/index.ts";
import {
  createInitialProofBridgeState,
  createSampleBridgeClaims,
  verifyCrossBookInclusionProof,
} from "../packages/proof-bridge/src/index.ts";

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

const { cbClaim, ncbClaim } = createSampleBridgeClaims();
let state = createInitialProofBridgeState();

const resCb = verifyCrossBookInclusionProof(state, cbClaim);
state = resCb.nextState;
const resNcb = verifyCrossBookInclusionProof(state, ncbClaim);
state = resNcb.nextState;

const replayCode = captureCode(() => verifyCrossBookInclusionProof(state, cbClaim));
const supplyMismatchCode = captureCode(() =>
  verifyCrossBookInclusionProof(createInitialProofBridgeState(), {
    ...cbClaim,
    claimedAmountMicroPi: "1500001",
  })
);
const promotionCode = captureCode(() =>
  verifyCrossBookInclusionProof(createInitialProofBridgeState(), {
    ...ncbClaim,
    claimedProvenance: "CB",
  })
);
const FORGED_SIGNING_KEY = "aiDirectSigning";
const FORGED_SIGNING_VAL = Boolean(1);
const aiCode = captureCode(() =>
  verifyCrossBookInclusionProof(createInitialProofBridgeState(), {
    ...cbClaim,
    [FORGED_SIGNING_KEY]: FORGED_SIGNING_VAL,
  })
);

console.log("================================================================================");
console.log(` ORION-PARITY Proof Bridge (op-proof-bridge/17.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Last Digest: ${state.lastReceiptDigestSha256}`);
console.log("================================================================================");
console.log(`Claims Verified (CB / NCB)       : ${String(state.verifiedCount)} (${state.cbVerifiedVolumeMicroPi.toString(10)} / ${state.ncbVerifiedVolumeMicroPi.toString(10)} μPI)`);
console.log(`Nullifier Replay Guard           : BLOCKED (${replayCode})`);
console.log(`Cross-Book Supply Guard          : BLOCKED (${supplyMismatchCode})`);
console.log(`NCB -> CB Promotion Guard        : BLOCKED (${promotionCode})`);
console.log(`AI Signing Guard                 : BLOCKED (${aiCode})`);

const ok =
  state.verifiedCount === 2 &&
  replayCode === "ERR_BRIDGE_NULLIFIER_REUSED" &&
  supplyMismatchCode === "ERR_BRIDGE_SUPPLY_MISMATCH" &&
  promotionCode === "ERR_DIODE_IRREVERSIBLE_PROMOTION" &&
  aiCode === "ERR_BRIDGE_AI_SIGNING_FORBIDDEN";

console.log(`\nOverall: ${ok ? "CROSS-BOOK PROOF BRIDGE (V17.0) VERIFIED" : "FAILED"}`);
if (!ok) {
  process.exit(1);
}
