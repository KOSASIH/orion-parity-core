/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * Layer 4 — Proof-of-Reserve (PoR) Evaluator & Circuit Breaker.
 * Evaluates reserveCoverageBps using pure integer BigInt division.
 * Trips CIRCUIT_BREAKER_OPEN and blocks USD/IDR payout envelopes whenever
 * coverage falls strictly below MIN_RESERVE_BPS (10_000n = 100.00%).
 */

import {
  BPS_DENOMINATOR,
  type CircuitBreakerState,
  type CurrencyDisplay,
  MIN_RESERVE_BPS,
  OrionParityError,
  type StructuredError,
} from "../../shared/src/index.ts";

export const ERR_CIRCUIT_BREAKER_OPEN = "ERR_CIRCUIT_BREAKER_OPEN" as const;

export interface ReserveEvaluationInput {
  readonly verifiedReservesUsdMicro: bigint;
  readonly circulatingCbLiabilitiesUsdMicro: bigint;
  readonly minReserveBps?: bigint;
}

export interface ReserveEvaluation {
  readonly verifiedReservesUsdMicro: bigint;
  readonly circulatingCbLiabilitiesUsdMicro: bigint;
  readonly reserveCoverageBps: bigint;
  readonly minReserveBps: bigint;
  readonly circuitBreakerState: CircuitBreakerState;
  readonly payoutsAllowed: boolean;
  readonly deficitUsdMicro: bigint;
  readonly surplusUsdMicro: bigint;
  readonly statusMessage: string;
}

export interface PayoutGateDecision {
  readonly allowed: boolean;
  readonly currency: CurrencyDisplay;
  readonly requestedAmountMicro: bigint;
  readonly circuitBreakerState: CircuitBreakerState;
  readonly reserveCoverageBps: bigint;
  readonly error?: StructuredError;
}

export function evaluateReserveVault(
  input: ReserveEvaluationInput
): ReserveEvaluation {
  const minReserveBps = input.minReserveBps ?? MIN_RESERVE_BPS;
  if (input.verifiedReservesUsdMicro < 0n) {
    throw new OrionParityError(
      "ERR_NEGATIVE_RESERVES",
      "verifiedReservesUsdMicro cannot be negative."
    );
  }
  if (input.circulatingCbLiabilitiesUsdMicro < 0n) {
    throw new OrionParityError(
      "ERR_NEGATIVE_LIABILITIES",
      "circulatingCbLiabilitiesUsdMicro cannot be negative."
    );
  }

  let reserveCoverageBps: bigint;
  if (input.circulatingCbLiabilitiesUsdMicro === 0n) {
    reserveCoverageBps =
      input.verifiedReservesUsdMicro > 0n ? minReserveBps : 0n;
  } else {
    reserveCoverageBps =
      (input.verifiedReservesUsdMicro * BPS_DENOMINATOR) /
      input.circulatingCbLiabilitiesUsdMicro;
  }

  const circuitBreakerOpen = reserveCoverageBps < minReserveBps;
  const deficitUsdMicro =
    input.circulatingCbLiabilitiesUsdMicro > input.verifiedReservesUsdMicro
      ? input.circulatingCbLiabilitiesUsdMicro - input.verifiedReservesUsdMicro
      : 0n;
  const surplusUsdMicro =
    input.verifiedReservesUsdMicro > input.circulatingCbLiabilitiesUsdMicro
      ? input.verifiedReservesUsdMicro - input.circulatingCbLiabilitiesUsdMicro
      : 0n;

  return {
    verifiedReservesUsdMicro: input.verifiedReservesUsdMicro,
    circulatingCbLiabilitiesUsdMicro: input.circulatingCbLiabilitiesUsdMicro,
    reserveCoverageBps,
    minReserveBps,
    circuitBreakerState: circuitBreakerOpen ? "CIRCUIT_BREAKER_OPEN" : "CLOSED",
    payoutsAllowed: !circuitBreakerOpen,
    deficitUsdMicro,
    surplusUsdMicro,
    statusMessage: circuitBreakerOpen
      ? `Coverage ${reserveCoverageBps.toString(10)} bps is below threshold ${minReserveBps.toString(10)} bps. Automatic circuit breaker engaged; USD and IDR payout envelopes are blocked.`
      : `Coverage ${reserveCoverageBps.toString(10)} bps meets or exceeds threshold ${minReserveBps.toString(10)} bps. Payout envelopes permitted subject to M-of-N quorum.`,
  };
}

export function guardFiatPayoutEnvelope(
  evaluation: ReserveEvaluation,
  currency: CurrencyDisplay,
  requestedAmountMicro: bigint
): PayoutGateDecision {
  if (requestedAmountMicro < 0n) {
    return {
      allowed: false,
      currency,
      requestedAmountMicro,
      circuitBreakerState: evaluation.circuitBreakerState,
      reserveCoverageBps: evaluation.reserveCoverageBps,
      error: {
        code: "ERR_NEGATIVE_AMOUNT",
        message: "Fiat payout request amount cannot be negative.",
      },
    };
  }

  if (
    evaluation.circuitBreakerState === "CIRCUIT_BREAKER_OPEN" ||
    evaluation.reserveCoverageBps < evaluation.minReserveBps
  ) {
    return {
      allowed: false,
      currency,
      requestedAmountMicro,
      circuitBreakerState: "CIRCUIT_BREAKER_OPEN",
      reserveCoverageBps: evaluation.reserveCoverageBps,
      error: {
        code: ERR_CIRCUIT_BREAKER_OPEN,
        message: `${currency} payout envelope blocked because verified reserve coverage (${evaluation.reserveCoverageBps.toString(10)} bps) is below MIN_RESERVE_BPS (${evaluation.minReserveBps.toString(10)} bps).`,
        details: {
          currency,
          reserveCoverageBps: evaluation.reserveCoverageBps.toString(10),
          minReserveBps: evaluation.minReserveBps.toString(10),
        },
      },
    };
  }

  return {
    allowed: true,
    currency,
    requestedAmountMicro,
    circuitBreakerState: "CLOSED",
    reserveCoverageBps: evaluation.reserveCoverageBps,
  };
}
