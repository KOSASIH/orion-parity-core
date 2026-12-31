/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Deterministic Property-Based Fuzzer (`pnpm run fuzz:run`).
 * Supports `--seed=<uint64>`, `--iterations=<int>`, `--inject-fault=<mode>`, and `--json`.
 * Exits with code 1 and emits a minimal shrunk counterexample JSON on any invariant violation.
 */

import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  DEFAULT_FUZZ_ITERATIONS,
  DEFAULT_FUZZ_SEED,
  type FuzzFaultMode,
  runPropertyFuzzer,
} from "../packages/property-fuzzer/src/index.ts";

function getArgValue(prefix: string): string | undefined {
  const arg = process.argv.find((a) => a.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : undefined;
}

const seedRaw = getArgValue("--seed=");
const iterationsRaw = getArgValue("--iterations=");
const faultRaw = getArgValue("--inject-fault=");

const seed = seedRaw ? BigInt(seedRaw) : DEFAULT_FUZZ_SEED;
const iterations = iterationsRaw
  ? Math.max(1, parseInt(iterationsRaw, 10))
  : DEFAULT_FUZZ_ITERATIONS;
const faultMode: FuzzFaultMode =
  faultRaw === "INJECT_NCB_PROMOTION_LEAK" ||
  faultRaw === "INJECT_TAINT_STRIP" ||
  faultRaw === "INJECT_BOOK_IMBALANCE" ||
  faultRaw === "INJECT_AI_SIGNING_TRUE"
    ? faultRaw
    : "NONE";

const report = runPropertyFuzzer({ seed, iterations, faultMode });

console.log("================================================================================");
console.log(` ORION-PARITY Deterministic Property Fuzzer (V7.0) | ${EXECUTION_MODE}`);
console.log(` Seed: ${report.seed} | Iterations: ${report.iterationsExecuted}/${report.iterationsRequested} | AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)}`);
console.log(` Transcript Digest: ${report.transcriptDigestSha256}`);
console.log("================================================================================");
console.log(`Fault Mode                : ${report.faultMode}`);
console.log(`Internal CB Clears        : ${report.counters.internalClears}`);
console.log(`External Exchange Hops    : ${report.counters.externalHops}`);
console.log(`Split Transfers           : ${report.counters.splits}`);
console.log(`CB Merges                 : ${report.counters.mergesWithCb}`);
console.log(`NCB Dust Merges (>= 1n)   : ${report.counters.mergesWithNcbDust}`);
console.log(`Promotions Blocked        : ${report.counters.promotionAttemptsBlocked}`);
console.log(`Quorum Shortfalls Blocked : ${report.counters.quorumShortfallsBlocked}`);
console.log(`Reserve Checks / Breakers : ${report.counters.reserveMutationsChecked} / ${report.counters.circuitBreakersTripped}`);

if (!report.passed && report.counterexample) {
  console.error("\nFAIL: Invariant violated — minimal shrunk counterexample:");
  console.error(prettyJsonStringify(report.counterexample));
  if (process.argv.includes("--json")) {
    console.log("\n" + prettyJsonStringify(report));
  }
  process.exit(1);
}

if (process.argv.includes("--json")) {
  console.log("\n" + prettyJsonStringify(report));
}

console.log(`\nOverall: PROPERTY FUZZER PASSED (${report.iterationsExecuted} cases, 0 violations)`);
