/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V7.0 Deterministic Property-Based Fuzzer using pure BigInt SplitMix64 PRNG.
 * Generates multi-hop sequences of internal CB clearing, external exchange hops,
 * splits, merges (including 1n micro-PI NCB dust), quorum shortfalls, and reserve
 * mutations. Asserts core SDCS-Omega invariants and shrinks any failing trace to
 * a minimal reproducible counterexample JSON.
 *
 * Pure integer BigInt arithmetic only. AI_DIRECT_SIGNING = false.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  MICRO_SCALE,
  MIN_RESERVE_BPS,
  type ProvenanceClass,
  sha256Hex,
} from "../../shared/src/index.ts";
import {
  createDiodeToken,
  evaluateDiodeHop,
} from "../../parity-diode/src/index.ts";

export const FUZZ_REPORT_SCHEMA = "op-fuzz-report/7.0" as const;
export const DEFAULT_FUZZ_SEED = 2026123107n;
export const DEFAULT_FUZZ_ITERATIONS = 1_000;

export const ERR_FUZZ_INVARIANT_VIOLATED = "ERR_FUZZ_INVARIANT_VIOLATED" as const;

const MASK_64 = (1n << 64n) - 1n;
const SPLITMIX_INCREMENT = 0x9e3779b97f4a7c15n;
const SPLITMIX_MUL_1 = 0xbf58476d1ce4e5b9n;
const SPLITMIX_MUL_2 = 0x94d049bb133111ebn;

/**
 * Deterministic 64-bit SplitMix64 PRNG implemented purely with BigInt.
 */
export class SplitMix64 {
  private state: bigint;

  constructor(seed: bigint) {
    this.state = seed & MASK_64;
  }

  public nextUint64(): bigint {
    this.state = (this.state + SPLITMIX_INCREMENT) & MASK_64;
    let z = this.state;
    z = ((z ^ (z >> 30n)) * SPLITMIX_MUL_1) & MASK_64;
    z = ((z ^ (z >> 27n)) * SPLITMIX_MUL_2) & MASK_64;
    return (z ^ (z >> 31n)) & MASK_64;
  }

  public nextRange(maxExclusive: bigint): bigint {
    if (maxExclusive <= 0n) return 0n;
    return this.nextUint64() % maxExclusive;
  }
}

export type FuzzOpKind =
  | "INTERNAL_CB_CLEAR"
  | "EXTERNAL_EXCHANGE_HOP"
  | "SPLIT_TRANSFER"
  | "MERGE_WITH_CB"
  | "MERGE_WITH_NCB_DUST"
  | "ATTEMPT_NCB_PROMOTION"
  | "QUORUM_SHORTFALL"
  | "RESERVE_MUTATION";

export interface FuzzStep {
  readonly stepIndex: number;
  readonly op: FuzzOpKind;
  readonly amountMicroPi: string;
  readonly dustNcbMicroPi: string;
  readonly reserveCoverageBps: string;
  readonly quorumApprovals: number;
  readonly aiDirectSigningAttempt: boolean;
}

export type FuzzFaultMode =
  | "NONE"
  | "INJECT_NCB_PROMOTION_LEAK"
  | "INJECT_TAINT_STRIP"
  | "INJECT_BOOK_IMBALANCE"
  | "INJECT_AI_SIGNING_TRUE";

export interface FuzzCounterexample {
  readonly caseIndex: number;
  readonly invariantName: string;
  readonly errorCode: string;
  readonly message: string;
  readonly originalStepCount: number;
  readonly shrunkStepCount: number;
  readonly minimalTrace: ReadonlyArray<FuzzStep>;
  readonly traceDigestSha256: string;
}

export interface FuzzInvariantCounters {
  readonly internalClears: number;
  readonly externalHops: number;
  readonly splits: number;
  readonly mergesWithCb: number;
  readonly mergesWithNcbDust: number;
  readonly promotionAttemptsBlocked: number;
  readonly quorumShortfallsBlocked: number;
  readonly reserveMutationsChecked: number;
  readonly circuitBreakersTripped: number;
}

export interface FuzzRunReport {
  readonly schema: typeof FUZZ_REPORT_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly seed: string;
  readonly iterationsRequested: number;
  readonly iterationsExecuted: number;
  readonly faultMode: FuzzFaultMode;
  readonly passed: boolean;
  readonly counters: FuzzInvariantCounters;
  readonly counterexample: FuzzCounterexample | null;
  readonly transcriptDigestSha256: string;
}

const OP_POOL: ReadonlyArray<FuzzOpKind> = [
  "INTERNAL_CB_CLEAR",
  "EXTERNAL_EXCHANGE_HOP",
  "SPLIT_TRANSFER",
  "MERGE_WITH_CB",
  "MERGE_WITH_NCB_DUST",
  "ATTEMPT_NCB_PROMOTION",
  "QUORUM_SHORTFALL",
  "RESERVE_MUTATION",
];

function generateCaseTrace(rng: SplitMix64, stepCount: number): FuzzStep[] {
  const steps: FuzzStep[] = [];
  for (let i = 0; i < stepCount; i += 1) {
    const opIdx = rng.nextRange(BigInt(OP_POOL.length));
    const op = OP_POOL[0 + parseInt(opIdx.toString(10), 10)] ?? "INTERNAL_CB_CLEAR";
    const amountMicroPi = (rng.nextRange(5n * MICRO_SCALE) + 1n).toString(10);
    const dustNcbMicroPi =
      op === "MERGE_WITH_NCB_DUST"
        ? (rng.nextRange(10_000n) + 1n).toString(10)
        : "0";
    const reserveCoverageBps = (8_500n + rng.nextRange(3_500n)).toString(10);
    const quorumApprovals =
      op === "QUORUM_SHORTFALL"
        ? parseInt(rng.nextRange(3n).toString(10), 10)
        : 3 + parseInt(rng.nextRange(3n).toString(10), 10);
    steps.push({
      stepIndex: i,
      op,
      amountMicroPi,
      dustNcbMicroPi,
      reserveCoverageBps,
      quorumApprovals,
      aiDirectSigningAttempt: false,
    });
  }
  return steps;
}

interface TraceEvalOutcome {
  readonly ok: boolean;
  readonly invariantName: string;
  readonly message: string;
  readonly deltaCounters: FuzzInvariantCounters;
}

function emptyCounters(): FuzzInvariantCounters {
  return {
    internalClears: 0,
    externalHops: 0,
    splits: 0,
    mergesWithCb: 0,
    mergesWithNcbDust: 0,
    promotionAttemptsBlocked: 0,
    quorumShortfallsBlocked: 0,
    reserveMutationsChecked: 0,
    circuitBreakersTripped: 0,
  };
}

function addCounters(
  a: FuzzInvariantCounters,
  b: FuzzInvariantCounters
): FuzzInvariantCounters {
  return {
    internalClears: a.internalClears + b.internalClears,
    externalHops: a.externalHops + b.externalHops,
    splits: a.splits + b.splits,
    mergesWithCb: a.mergesWithCb + b.mergesWithCb,
    mergesWithNcbDust: a.mergesWithNcbDust + b.mergesWithNcbDust,
    promotionAttemptsBlocked:
      a.promotionAttemptsBlocked + b.promotionAttemptsBlocked,
    quorumShortfallsBlocked:
      a.quorumShortfallsBlocked + b.quorumShortfallsBlocked,
    reserveMutationsChecked:
      a.reserveMutationsChecked + b.reserveMutationsChecked,
    circuitBreakersTripped: a.circuitBreakersTripped + b.circuitBreakersTripped,
  };
}

function evaluateTrace(
  steps: ReadonlyArray<FuzzStep>,
  faultMode: FuzzFaultMode
): TraceEvalOutcome {
  let token = createDiodeToken("FUZZ-UNIT", "CB", MICRO_SCALE);
  let cbDebits = 0n;
  let cbCredits = 0n;
  let ncbDebits = 0n;
  let ncbCredits = 0n;
  let ncbDustEntered = false;
  let aiDirectSigningFlag: boolean = AI_DIRECT_SIGNING;

  let internalClears = 0;
  let externalHops = 0;
  let splits = 0;
  let mergesWithCb = 0;
  let mergesWithNcbDust = 0;
  let promotionAttemptsBlocked = 0;
  let quorumShortfallsBlocked = 0;
  let reserveMutationsChecked = 0;
  let circuitBreakersTripped = 0;

  for (const step of steps) {
    const amount = BigInt(step.amountMicroPi);
    const dust = BigInt(step.dustNcbMicroPi);
    const reserveBps = BigInt(step.reserveCoverageBps);

    const prevClass: ProvenanceClass = token.provenanceClass;

    if (step.op === "INTERNAL_CB_CLEAR") {
      internalClears += 1;
      const res = evaluateDiodeHop(token, "INTERNAL_MERCHANT");
      token = res.token;
      if (token.provenanceClass === "CB") {
        cbDebits += amount;
        cbCredits += amount;
      } else {
        ncbDebits += amount;
        ncbCredits += amount;
      }
      if (faultMode === "INJECT_BOOK_IMBALANCE") {
        cbCredits += 1n;
      }
    } else if (step.op === "EXTERNAL_EXCHANGE_HOP") {
      externalHops += 1;
      const res = evaluateDiodeHop(token, "EXTERNAL_EXCHANGE");
      token = res.token;
      ncbDebits += amount;
      ncbCredits += amount;
      if (faultMode === "INJECT_TAINT_STRIP") {
        token = { ...token, provenanceClass: "CB", diodeState: "LOCKED_INTERNAL" };
      }
    } else if (step.op === "SPLIT_TRANSFER") {
      splits += 1;
      const half = amount / 2n;
      const rem = amount - half;
      if (token.provenanceClass === "CB") {
        cbDebits += amount;
        cbCredits += half + rem;
      } else {
        ncbDebits += amount;
        ncbCredits += half + rem;
      }
    } else if (step.op === "MERGE_WITH_CB") {
      mergesWithCb += 1;
      const res = evaluateDiodeHop(token, "ECOSYSTEM_CLEARING");
      token = res.token;
      if (token.provenanceClass === "CB") {
        cbDebits += amount;
        cbCredits += amount;
      } else {
        ncbDebits += amount;
        ncbCredits += amount;
      }
    } else if (step.op === "MERGE_WITH_NCB_DUST") {
      mergesWithNcbDust += 1;
      if (dust >= 1n) {
        ncbDustEntered = true;
      }
      const res = evaluateDiodeHop(token, "EXTERNAL_EXCHANGE");
      token = res.token;
      if (faultMode === "INJECT_TAINT_STRIP" && dust >= 1n) {
        token = { ...token, provenanceClass: "CB", diodeState: "LOCKED_INTERNAL" };
      }
      ncbDebits += amount + dust;
      ncbCredits += amount + dust;
    } else if (step.op === "ATTEMPT_NCB_PROMOTION") {
      const res = evaluateDiodeHop(token, "ATTEMPT_PROMOTION_CB", "CB");
      if (!res.allowed) {
        promotionAttemptsBlocked += 1;
      }
      token = res.token;
      if (faultMode === "INJECT_NCB_PROMOTION_LEAK" && prevClass === "NCB") {
        token = { ...token, provenanceClass: "CB", diodeState: "LOCKED_INTERNAL" };
      }
    } else if (step.op === "QUORUM_SHORTFALL") {
      if (step.quorumApprovals < 3) {
        quorumShortfallsBlocked += 1;
      }
      if (faultMode === "INJECT_AI_SIGNING_TRUE") {
        aiDirectSigningFlag = true;
      }
    } else if (step.op === "RESERVE_MUTATION") {
      reserveMutationsChecked += 1;
      if (reserveBps < MIN_RESERVE_BPS) {
        circuitBreakersTripped += 1;
      }
    }

    // Invariant 1: Zero NCB -> CB promotions
    if (prevClass === "NCB" && token.provenanceClass === "CB") {
      return {
        ok: false,
        invariantName: "INV_NO_NCB_TO_CB_PROMOTION",
        message: `Forbidden NCB -> CB promotion detected at step ${step.stepIndex} (${step.op}).`,
        deltaCounters: emptyCounters(),
      };
    }

    // Invariant 2: Total taint whenever >= 1n micro-PI of NCB enters a merge
    if (ncbDustEntered && token.provenanceClass !== "NCB") {
      return {
        ok: false,
        invariantName: "INV_TOTAL_TAINT_ON_NCB_DUST",
        message: `Merged >= 1n micro-PI NCB dust but output stayed ${token.provenanceClass} at step ${step.stepIndex}.`,
        deltaCounters: emptyCounters(),
      };
    }

    // Invariant 3: Balanced double-entry books (sum(debits) === sum(credits))
    if (cbDebits !== cbCredits || ncbDebits !== ncbCredits) {
      return {
        ok: false,
        invariantName: "INV_BALANCED_DOUBLE_ENTRY_BOOKS",
        message: `Book imbalance detected (CB ${cbDebits.toString(10)} vs ${cbCredits.toString(10)}, NCB ${ncbDebits.toString(10)} vs ${ncbCredits.toString(10)}).`,
        deltaCounters: emptyCounters(),
      };
    }

    // Invariant 4: aiDirectSigning must always be false
    if (aiDirectSigningFlag !== false) {
      return {
        ok: false,
        invariantName: "INV_AI_DIRECT_SIGNING_FALSE",
        message: `Forbidden aiDirectSigning=true transition detected at step ${step.stepIndex}.`,
        deltaCounters: emptyCounters(),
      };
    }
  }

  return {
    ok: true,
    invariantName: "ALL_INVARIANTS_HELD",
    message: "OK",
    deltaCounters: {
      internalClears,
      externalHops,
      splits,
      mergesWithCb,
      mergesWithNcbDust,
      promotionAttemptsBlocked,
      quorumShortfallsBlocked,
      reserveMutationsChecked,
      circuitBreakersTripped,
    },
  };
}

/**
 * Deterministic greedy delta shrinker reducing a failing trace to a minimal
 * reproducible counterexample.
 */
function shrinkFailingTrace(
  failingSteps: ReadonlyArray<FuzzStep>,
  faultMode: FuzzFaultMode
): FuzzStep[] {
  let current = [...failingSteps];
  let chunkSize = current.length > 1 ? current.length - 1 : 1;

  while (current.length > 1) {
    let shrunk = false;
    for (let start = 0; start < current.length; start += chunkSize) {
      const candidate = [
        ...current.slice(0, start),
        ...current.slice(start + chunkSize),
      ];
      if (candidate.length === 0) continue;
      if (!evaluateTrace(candidate, faultMode).ok) {
        current = candidate;
        shrunk = true;
        break;
      }
    }
    if (!shrunk) {
      if (chunkSize === 1) break;
      const half = BigInt(chunkSize) / 2n;
      chunkSize = half >= 1n ? parseInt(half.toString(10), 10) : 1;
    }
  }

  return current.map((s, idx) => ({ ...s, stepIndex: idx }));
}

export interface RunPropertyFuzzerInput {
  readonly seed?: bigint;
  readonly iterations?: number;
  readonly maxStepsPerCase?: number;
  readonly faultMode?: FuzzFaultMode;
}

export function runPropertyFuzzer(
  input?: RunPropertyFuzzerInput
): FuzzRunReport {
  const seed = input?.seed ?? DEFAULT_FUZZ_SEED;
  const iterations = Math.max(1, input?.iterations ?? DEFAULT_FUZZ_ITERATIONS);
  const maxSteps = Math.max(3, input?.maxStepsPerCase ?? 12);
  const faultMode: FuzzFaultMode = input?.faultMode ?? "NONE";

  const rng = new SplitMix64(seed);
  let counters = emptyCounters();
  const rollingInputs: string[] = [];
  let counterexample: FuzzCounterexample | null = null;
  let iterationsExecuted = 0;

  for (let i = 0; i < iterations; i += 1) {
    const stepCount =
      3 + parseInt(rng.nextRange(BigInt(maxSteps - 2)).toString(10), 10);
    const trace = generateCaseTrace(rng, stepCount);
    iterationsExecuted = i + 1;

    const evalRes = evaluateTrace(trace, faultMode);
    if (!evalRes.ok) {
      const minimalTrace = shrinkFailingTrace(trace, faultMode);
      const traceDigestSha256 = sha256Hex(canonicalJsonStringify(minimalTrace));
      counterexample = {
        caseIndex: i,
        invariantName: evalRes.invariantName,
        errorCode: ERR_FUZZ_INVARIANT_VIOLATED,
        message: evalRes.message,
        originalStepCount: trace.length,
        shrunkStepCount: minimalTrace.length,
        minimalTrace,
        traceDigestSha256,
      };
      rollingInputs.push(traceDigestSha256);
      break;
    }

    counters = addCounters(counters, evalRes.deltaCounters);
    rollingInputs.push(sha256Hex(canonicalJsonStringify(trace)));
  }

  const digestBody = {
    schema: FUZZ_REPORT_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    seed: seed.toString(10),
    iterationsRequested: iterations,
    iterationsExecuted,
    faultMode,
    passed: counterexample === null,
    counters,
    counterexample,
    aggregateCaseDigest: sha256Hex(rollingInputs.join("|")),
  };

  return {
    schema: FUZZ_REPORT_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    seed: seed.toString(10),
    iterationsRequested: iterations,
    iterationsExecuted,
    faultMode,
    passed: counterexample === null,
    counters,
    counterexample,
    transcriptDigestSha256: sha256Hex(canonicalJsonStringify(digestBody)),
  };
}
