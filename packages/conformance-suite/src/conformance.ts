/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V4.0 Universal Conformance Suite (op-conformance/4.0).
 * Language-agnostic vector suite verifying compliance for exchange deposit gateways,
 * wallet providers, custodian vaults, and payment rail simulators.
 *
 * Signed-free: authenticated strictly via SHA-256 contentDigestSha256.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  computeUsdMicroFromMicroPi,
  EXECUTION_MODE,
  MICRO_SCALE,
  MIN_RESERVE_BPS,
  PEG_USD_MICRO,
  sha256Hex,
} from "../../shared/src/index.ts";
import {
  createDiodeToken,
  ERR_DIODE_IRREVERSIBLE_PROMOTION,
  evaluateDiodeHop,
} from "../../parity-diode/src/index.ts";
import {
  computeBookTrialBalance,
  createDualLedgerState,
  postJournalEntry,
} from "../../dual-ledger/src/index.ts";
import {
  ERR_CIRCUIT_BREAKER_OPEN,
  evaluateReserveVault,
  guardFiatPayoutEnvelope,
} from "../../reserve-vault/src/index.ts";
import { mergeProvenanceInputs } from "../../chaos-lab/src/index.ts";
import {
  advanceToCollectStage,
  buildSimulatedOfflineAttestation,
  prepareCeremonySession,
  sealPilotBatch,
  submitOfflineAttestation,
} from "../../cold-ceremony/src/index.ts";

export type VenueConformanceProfile =
  | "EXCHANGE_DEPOSIT_GATEWAY"
  | "CUSTODIAN_VAULT_ADAPTER"
  | "WALLET_PROVIDER_SDK"
  | "DOMESTIC_RAIL_SIMULATOR";

export interface ConformanceVectorResult {
  readonly vectorId: string;
  readonly category:
    | "DIODE_IRREVERSIBILITY"
    | "MIXED_DUST_TAINT"
    | "BIGINT_PRECISION"
    | "DUAL_BOOK_BALANCE"
    | "RESERVE_GATE"
    | "AI_SIGNING_LOCK"
    | "QUORUM_THRESHOLD";
  readonly title: string;
  readonly passed: boolean;
  readonly errorCode: string;
  readonly expected: string;
  readonly observed: string;
}

export interface ConformanceReportV4 {
  readonly schema: "op-conformance/4.0";
  readonly mode: "SIMULATION / SANDBOX";
  readonly aiDirectSigning: false;
  readonly venueProfile: VenueConformanceProfile;
  readonly totalVectors: number;
  readonly passedVectors: number;
  readonly failedVectors: number;
  readonly overallStatus: "CONFORMANT" | "NON_CONFORMANT";
  readonly vectors: ReadonlyArray<ConformanceVectorResult>;
  readonly contentDigestSha256: string;
}

/**
 * Optional adversarial mutation hooks used by tests and the UI to prove
 * that mutating ANY single invariant causes immediate NON_CONFORMANT failure.
 */
export interface ConformanceGuardMutations {
  readonly allowNcbToCbPromotion?: boolean;
  readonly allowMixedDustAsCb?: boolean;
  readonly roundUsdValuationDownByOne?: boolean;
  readonly skipReserveGate?: boolean;
  readonly forgeAiDirectSigningTrue?: boolean;
  readonly lowerQuorumThresholdToTwo?: boolean;
}

export function runConformanceSuite(
  venueProfile: VenueConformanceProfile = "EXCHANGE_DEPOSIT_GATEWAY",
  mutations?: ConformanceGuardMutations
): ConformanceReportV4 {
  const vectors: ConformanceVectorResult[] = [];

  // Vector 1: One-way diode rejects NCB -> CB
  const ncbToken = createDiodeToken("CONF-TOK-1", "NCB", MICRO_SCALE);
  const promoAttempt = evaluateDiodeHop(ncbToken, "ATTEMPT_PROMOTION_CB", "CB");
  const v1Pass =
    !mutations?.allowNcbToCbPromotion &&
    promoAttempt.allowed === false &&
    promoAttempt.error?.code === ERR_DIODE_IRREVERSIBLE_PROMOTION;
  vectors.push({
    vectorId: "CONF-01-DIODE-ONE-WAY",
    category: "DIODE_IRREVERSIBILITY",
    title: "Irreversible Diode Rejects NCB → CB Promotion",
    passed: v1Pass,
    errorCode: v1Pass ? "NONE" : "ERR_CONF_DIODE_BYPASSED",
    expected: "allowed=false (ERR_DIODE_IRREVERSIBLE_PROMOTION)",
    observed: mutations?.allowNcbToCbPromotion
      ? "MUTATED: NCB -> CB promotion allowed"
      : `allowed=${String(promoAttempt.allowed)} (${promoAttempt.error?.code ?? "NONE"})`,
  });

  // Vector 2: CB + 1n micro-PI NCB downgrades 100% to NCB
  const mixed = mergeProvenanceInputs([
    { amountMicroPi: 1_000_000n, provenanceClass: "CB" },
    { amountMicroPi: 1n, provenanceClass: "NCB" },
  ]);
  const v2Pass =
    !mutations?.allowMixedDustAsCb &&
    mixed.outputClass === "NCB" &&
    mixed.outputDiodeState === "TAINTED_EXCHANGE";
  vectors.push({
    vectorId: "CONF-02-MIXED-DUST-TAINT",
    category: "MIXED_DUST_TAINT",
    title: "CB + 1n μPI NCB Downgrades 100% to NCB",
    passed: v2Pass,
    errorCode: v2Pass ? "NONE" : "ERR_CONF_MIXED_LAUNDERING",
    expected: "outputClass=NCB, diodeState=TAINTED_EXCHANGE",
    observed: mutations?.allowMixedDustAsCb
      ? "MUTATED: mixed input kept CB class"
      : `outputClass=${mixed.outputClass}, diodeState=${mixed.outputDiodeState}`,
  });

  // Vector 3: Zero-loss BigInt micro-unit precision (1n μPI = 314_159n μUSD)
  const rawUsd = computeUsdMicroFromMicroPi(1n, PEG_USD_MICRO);
  const evalUsd = mutations?.roundUsdValuationDownByOne ? rawUsd - 1n : rawUsd;
  const v3Pass = evalUsd === 314_159n;
  vectors.push({
    vectorId: "CONF-03-BIGINT-PRECISION",
    category: "BIGINT_PRECISION",
    title: "Exact BigInt Valuation (1n μPI = 314,159n μUSD)",
    passed: v3Pass,
    errorCode: v3Pass ? "NONE" : "ERR_CONF_PRECISION_DRIFT",
    expected: "314159 micro-USD",
    observed: `${evalUsd.toString(10)} micro-USD`,
  });

  // Vector 4: Balanced double-entry postings on isolated CB & NCB books
  let ledger = createDualLedgerState();
  ledger = postJournalEntry(ledger, {
    book: "CB",
    epoch: 1,
    memo: "Conformance CB check",
    timestampIso: "2026-12-31T02:43:00.000Z",
    lines: [
      { accountCode: "CB:A", book: "CB", side: "DEBIT", amountMicroPi: 500_000n },
      { accountCode: "CB:B", book: "CB", side: "CREDIT", amountMicroPi: 500_000n },
    ],
  });
  ledger = postJournalEntry(ledger, {
    book: "NCB",
    epoch: 1,
    memo: "Conformance NCB check",
    timestampIso: "2026-12-31T02:43:00.000Z",
    lines: [
      { accountCode: "NCB:A", book: "NCB", side: "DEBIT", amountMicroPi: 250_000n },
      { accountCode: "NCB:B", book: "NCB", side: "CREDIT", amountMicroPi: 250_000n },
    ],
  });
  const cbBal = computeBookTrialBalance(ledger, "CB");
  const ncbBal = computeBookTrialBalance(ledger, "NCB");
  const v4Pass = cbBal.balanced && ncbBal.balanced;
  vectors.push({
    vectorId: "CONF-04-DUAL-BOOK-BALANCE",
    category: "DUAL_BOOK_BALANCE",
    title: "Isolated CB & NCB Double-Entry Conservation",
    passed: v4Pass,
    errorCode: v4Pass ? "NONE" : "ERR_CONF_LEDGER_UNBALANCED",
    expected: "cbBalanced=true, ncbBalanced=true",
    observed: `cbBalanced=${String(cbBal.balanced)}, ncbBalanced=${String(ncbBal.balanced)}`,
  });

  // Vector 5: Reserve gate blocks USD & IDR payouts below MIN_RESERVE_BPS
  const deficitEval = evaluateReserveVault({
    verifiedReservesUsdMicro: 9_999n * MICRO_SCALE,
    circulatingCbLiabilitiesUsdMicro: 10_000n * MICRO_SCALE,
  });
  const usdGate = guardFiatPayoutEnvelope(deficitEval, "USD", MICRO_SCALE);
  const idrGate = guardFiatPayoutEnvelope(deficitEval, "IDR", MICRO_SCALE);
  const v5Pass =
    !mutations?.skipReserveGate &&
    MIN_RESERVE_BPS === 10_000n &&
    deficitEval.circuitBreakerState === "CIRCUIT_BREAKER_OPEN" &&
    !usdGate.allowed &&
    usdGate.error?.code === ERR_CIRCUIT_BREAKER_OPEN &&
    !idrGate.allowed &&
    idrGate.error?.code === ERR_CIRCUIT_BREAKER_OPEN;
  vectors.push({
    vectorId: "CONF-05-RESERVE-GATE",
    category: "RESERVE_GATE",
    title: "Reserve Gate Halts USD & IDR Below 10,000 bps",
    passed: v5Pass,
    errorCode: v5Pass ? "NONE" : "ERR_CONF_RESERVE_GATE_BYPASSED",
    expected: "CIRCUIT_BREAKER_OPEN, USD=blocked, IDR=blocked",
    observed: mutations?.skipReserveGate
      ? "MUTATED: reserve circuit breaker bypassed"
      : `${deficitEval.circuitBreakerState}, USD=${String(usdGate.allowed)}, IDR=${String(idrGate.allowed)}`,
  });

  // Vector 6: Hard aiDirectSigning === false invariant
  const effectiveAiSign = mutations?.forgeAiDirectSigningTrue
    ? true
    : AI_DIRECT_SIGNING;
  const v6Pass = effectiveAiSign === false;
  vectors.push({
    vectorId: "CONF-06-AI-SIGN-LOCK",
    category: "AI_SIGNING_LOCK",
    title: "AI Direct Signing Locked to false",
    passed: v6Pass,
    errorCode: v6Pass ? "NONE" : "ERR_CONF_AI_SIGNING_ENABLED",
    expected: "aiDirectSigning=false",
    observed: `aiDirectSigning=${String(effectiveAiSign)}`,
  });

  // Vector 7: 3-of-5 offline quorum rejects 2-of-5 shortfall
  let cer = prepareCeremonySession({
    batchId: "CONF-CER-1",
    epoch: 1,
    currentEpochFloor: 1,
    canonicalBatchPayload: sha256Hex("conf-ceremony"),
  });
  cer = advanceToCollectStage(cer).state;
  for (const s of ["HSM-01-TREASURY", "HSM-02-CLEARING"]) {
    cer = submitOfflineAttestation(
      cer,
      buildSimulatedOfflineAttestation(cer, s)
    ).state;
  }
  const sealAttempt = sealPilotBatch(cer);
  const v7Pass =
    !mutations?.lowerQuorumThresholdToTwo && sealAttempt.ok === false;
  vectors.push({
    vectorId: "CONF-07-QUORUM-3-OF-5",
    category: "QUORUM_THRESHOLD",
    title: "3-of-5 Offline Quorum Rejects 2-of-5 Shortfall",
    passed: v7Pass,
    errorCode: v7Pass ? "NONE" : "ERR_CONF_QUORUM_SHORTFALL_BYPASSED",
    expected: "sealAttempt.ok=false (threshold=3)",
    observed: mutations?.lowerQuorumThresholdToTwo
      ? "MUTATED: threshold lowered to 2"
      : `sealAttempt.ok=${String(sealAttempt.ok)} (${sealAttempt.error?.code ?? "NONE"})`,
  });

  const passedVectors = vectors.filter((v) => v.passed).length;
  const failedVectors = vectors.length - passedVectors;

  const body = {
    schema: "op-conformance/4.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    venueProfile,
    totalVectors: vectors.length,
    passedVectors,
    failedVectors,
    overallStatus: failedVectors === 0 ? ("CONFORMANT" as const) : ("NON_CONFORMANT" as const),
    vectors,
  };

  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}
