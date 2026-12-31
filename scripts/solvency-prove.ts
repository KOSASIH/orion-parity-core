/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI ZK-Solvency Merkle-Sum Commitment Prover (`pnpm run solvency:prove`).
 * Validates output against schemas/op-solvency-5.0.schema.json (Draft 2020-12),
 * verifies non-negative leaf guard, and checks BFT finality checkpoint (N=5, f=1).
 * Exits with code 1 on any negative leaf, equivocation fault, or AI signing violation.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  formatBpsPercent,
  formatMicroPi,
  formatMicroUsd,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  buildZkSolvencyCommitment,
  createSampleSolvencyAccounts,
  ERR_NEGATIVE_LIABILITY_LEAF,
  verifyZkSolvencyCommitment,
} from "../packages/zk-solvency/src/index.ts";
import {
  createValidatorVote,
  DEFAULT_BFT_VALIDATORS,
  ERR_BFT_EQUIVOCATION_DETECTED,
  runBftFinalityRound,
} from "../packages/bft-finality/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

console.log("================================================================================");
console.log(` ORION-PARITY ZK-Solvency Prover (op-solvency/5.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)}`);
console.log("================================================================================");

const accounts = createSampleSolvencyAccounts();
// 4.000000 CB PI * 314,159 USD = 1,256,636.000000 USD required liabilities
// Verified reserves = 1,320,000.000000 USD (~105.04% coverage)
const result = buildZkSolvencyCommitment({
  epoch: 5,
  timestampIso: "2026-12-31T02:50:00.000Z",
  accounts,
  verifiedReservesUsdMicro: 1_320_000_000_000n,
});

if (!result.ok || !result.commitment) {
  console.error("FAIL: Solvency commitment failed:", result.error);
  process.exit(1);
}

const c = result.commitment;
if (c.aiDirectSigning !== false) {
  console.error("FAIL: aiDirectSigning violation detected.");
  process.exit(1);
}

const schema = JSON.parse(
  readFileSync(
    resolve(process.cwd(), "schemas/op-solvency-5.0.schema.json"),
    "utf8"
  )
) as Parameters<typeof validateAgainstSchema>[1];
const schemaErrors = validateAgainstSchema(c, schema);
if (schemaErrors.length > 0) {
  console.error("FAIL: op-solvency/5.0 schema validation failed:", schemaErrors);
  process.exit(1);
}

const verifyRes = verifyZkSolvencyCommitment(c);
if (!verifyRes.valid) {
  console.error("FAIL: Solvency digest verification failed:", verifyRes.reason);
  process.exit(1);
}

// Verify negative leaf attack is rejected immediately
const negAttempt = buildZkSolvencyCommitment({
  epoch: 5,
  timestampIso: "2026-12-31T02:50:00.000Z",
  accounts: [
    ...accounts,
    { rawAccountId: "acct-evil-neg", provenanceClass: "CB", balanceMicroPi: -1n },
  ],
  verifiedReservesUsdMicro: 1_320_000_000_000n,
});
if (negAttempt.ok || negAttempt.error?.code !== ERR_NEGATIVE_LIABILITY_LEAF) {
  console.error("FAIL: Negative liability leaf was not rejected.");
  process.exit(1);
}

// Verify BFT finality checkpoint (4/5 honest votes finalize)
const votes = DEFAULT_BFT_VALIDATORS.slice(0, 4).map((v) =>
  createValidatorVote({
    validatorId: v.validatorId,
    epoch: 5,
    view: 1,
    proposedRootSha256: c.merkleSumRootHash,
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
  })
);
const bft = runBftFinalityRound({ epoch: 5, view: 1, votes });
if (!bft.ok || !bft.checkpoint || bft.checkpoint.aiDirectSigning !== false) {
  console.error("FAIL: BFT finality checkpoint failed:", bft.error);
  process.exit(1);
}

// Verify equivocation attack is detected and halted
const equivVotes = [
  ...votes.slice(0, 3),
  createValidatorVote({
    validatorId: "VAL-01-TREASURY",
    epoch: 5,
    view: 1,
    proposedRootSha256: "f".repeat(64),
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
  }),
];
const equivRes = runBftFinalityRound({ epoch: 5, view: 1, votes: equivVotes });
if (equivRes.ok || equivRes.error?.code !== ERR_BFT_EQUIVOCATION_DETECTED) {
  console.error("FAIL: BFT equivocation was not detected.");
  process.exit(1);
}

console.log(`Merkle-Sum Root        : ${c.merkleSumRootHash}`);
console.log(`CB Liabilities         : ${formatMicroPi(BigInt(c.totalCbLiabilityMicroPi))}`);
console.log(`NCB Liabilities        : ${formatMicroPi(BigInt(c.totalNcbLiabilityMicroPi))}`);
console.log(`Required USD Reserve   : ${formatMicroUsd(BigInt(c.requiredPayoutLiabilitiesUsdMicro), 2)}`);
console.log(`Verified USD Reserve   : ${formatMicroUsd(BigInt(c.verifiedReservesUsdMicro), 2)}`);
console.log(`Coverage / Breaker     : ${formatBpsPercent(BigInt(c.reserveCoverageBps))} / ${c.circuitBreakerState}`);
console.log(`Negative-Leaf Guard    : BLOCKED (${negAttempt.error.code})`);
console.log(`BFT Checkpoint (4/5)   : FINALIZED (${bft.checkpoint.checkpointDigestSha256.slice(0, 16)}...)`);
console.log(`BFT Equivocation Guard : HALTED (${equivRes.error.code})`);
console.log(`Schema & Digest Check  : VALID`);

if (process.argv.includes("--json")) {
  console.log("\n" + prettyJsonStringify(c));
}

console.log("\nOverall: SOLVENCY PROOF & BFT CHECKPOINT VERIFIED");
