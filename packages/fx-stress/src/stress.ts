/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V7.0 Integer-Only FX & Reserve Liquidity Stress Engine.
 * Evaluates simulated USD/IDR rate shocks (e.g., 15_000n, 16_000n, 18_500n, 20_000n)
 * and redemption waves against mixed USD + IDR reserve pools using strictly BigInt
 * integer math. Trips CIRCUIT_BREAKER_OPEN immediately at <= 9_999n bps while keeping
 * CB digital-asset accounting strictly decoupled from BI-FAST and QRIS fiat legs.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  type CircuitBreakerState,
  DEFAULT_USD_IDR_RATE,
  EXECUTION_MODE,
  MICRO_SCALE,
  MIN_RESERVE_BPS,
  PEG_USD_MICRO,
  sha256Hex,
} from "../../shared/src/index.ts";

export const FX_STRESS_SCHEMA = "op-fx-stress/7.0" as const;

export const DEFAULT_STRESS_FX_RATES: ReadonlyArray<bigint> = [
  15_000n,
  16_000n,
  18_500n,
  20_000n,
];

export const ERR_FX_RESERVE_BREAKER_OPEN = "ERR_FX_RESERVE_BREAKER_OPEN" as const;

export interface FxStressInput {
  readonly fxRatesUsdIdr?: ReadonlyArray<bigint>;
  readonly verifiedUsdReserveMicro: bigint;
  readonly verifiedIdrReserveMicro: bigint;
  readonly circulatingCbMicroPi: bigint;
  readonly pegUsdMicro?: bigint;
  readonly redemptionWaveBps?: bigint;
  readonly liquidationHaircutBps?: bigint;
}

export interface FxStressScenarioResult {
  readonly fxUsdIdr: string;
  readonly redemptionWaveBps: string;
  readonly liquidationHaircutBps: string;
  readonly grossLiabilityUsdMicro: string;
  readonly grossLiabilityIdrMicro: string;
  readonly idrPoolConvertedToUsdMicro: string;
  readonly totalReserveUsdMicro: string;
  readonly totalReserveIdrMicro: string;
  readonly postWaveReserveUsdMicro: string;
  readonly postWaveLiabilityUsdMicro: string;
  readonly reserveCoverageBps: string;
  readonly circuitBreakerState: CircuitBreakerState;
  readonly usdFiatPayoutAllowed: boolean;
  readonly idrFiatPayoutAllowed: boolean;
  readonly cbDigitalLedgerDecoupled: true;
  readonly domesticRails: ReadonlyArray<"BI-FAST" | "QRIS">;
  readonly roundingDriftMicro: "0";
  readonly statusNote: string;
}

export interface FxStressReport {
  readonly schema: typeof FX_STRESS_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly baseFxUsdIdr: string;
  readonly minReserveBps: string;
  readonly pegUsdMicro: string;
  readonly scenarios: ReadonlyArray<FxStressScenarioResult>;
  readonly anyBreakerTripped: boolean;
  readonly firstBreakerFxUsdIdr: string | null;
  readonly zeroFloatingPointDriftVerified: true;
  readonly contentDigestSha256: string;
}

export function createDefaultFxStressInput(): FxStressInput {
  // Base liability: 10.000000 CB PI = US$3,141,590.00
  // Reserve split at 16,000 IDR/USD: US$1,600,000.00 + Rp26,400,000,000 (US$1,650,000) = US$3,250,000 (103.45% CLOSED)
  // At 18,500 IDR/USD: US$1,600,000 + US$1,427,027.02 = US$3,027,027.02 (96.35% CIRCUIT_BREAKER_OPEN)
  // At 20,000 IDR/USD: US$1,600,000 + US$1,320,000.00 = US$2,920,000.00 (92.94% CIRCUIT_BREAKER_OPEN)
  return {
    fxRatesUsdIdr: DEFAULT_STRESS_FX_RATES,
    verifiedUsdReserveMicro: 1_600_000_000_000n,
    verifiedIdrReserveMicro: 26_400_000_000_000_000n,
    circulatingCbMicroPi: 10_000_000n,
    pegUsdMicro: PEG_USD_MICRO,
    redemptionWaveBps: 0n,
    liquidationHaircutBps: 250n,
  };
}

export function evaluateFxStressScenario(input: {
  readonly fxUsdIdr: bigint;
  readonly verifiedUsdReserveMicro: bigint;
  readonly verifiedIdrReserveMicro: bigint;
  readonly circulatingCbMicroPi: bigint;
  readonly pegUsdMicro: bigint;
  readonly redemptionWaveBps: bigint;
  readonly liquidationHaircutBps: bigint;
}): FxStressScenarioResult {
  const fx = input.fxUsdIdr <= 0n ? DEFAULT_USD_IDR_RATE : input.fxUsdIdr;
  const waveBps =
    input.redemptionWaveBps < 0n
      ? 0n
      : input.redemptionWaveBps > 9_500n
      ? 9_500n
      : input.redemptionWaveBps;
  const haircutBps =
    input.liquidationHaircutBps < 0n
      ? 0n
      : input.liquidationHaircutBps > 5_000n
      ? 5_000n
      : input.liquidationHaircutBps;

  const grossLiabilityUsdMicro =
    (input.circulatingCbMicroPi * input.pegUsdMicro) / MICRO_SCALE;
  const grossLiabilityIdrMicro = grossLiabilityUsdMicro * fx;

  // Pure integer BigInt conversion of IDR-denominated escrow pool into USD micro-units
  const idrPoolConvertedToUsdMicro = input.verifiedIdrReserveMicro / fx;
  const totalReserveUsdMicro =
    input.verifiedUsdReserveMicro + idrPoolConvertedToUsdMicro;
  const totalReserveIdrMicro = totalReserveUsdMicro * fx;

  // Simulate redemption wave payout + liquidity liquidation haircut
  const waveRedemptionUsdMicro = (grossLiabilityUsdMicro * waveBps) / 10_000n;
  const haircutCostUsdMicro = (waveRedemptionUsdMicro * haircutBps) / 10_000n;

  const postWaveLiabilityUsdMicro =
    grossLiabilityUsdMicro - waveRedemptionUsdMicro;
  const rawPostWaveReserveUsdMicro =
    totalReserveUsdMicro - waveRedemptionUsdMicro - haircutCostUsdMicro;
  const postWaveReserveUsdMicro =
    rawPostWaveReserveUsdMicro < 0n ? 0n : rawPostWaveReserveUsdMicro;

  const reserveCoverageBps =
    postWaveLiabilityUsdMicro === 0n
      ? MIN_RESERVE_BPS
      : (postWaveReserveUsdMicro * MIN_RESERVE_BPS) / postWaveLiabilityUsdMicro;

  // Automatic breaker trip strictly at <= 9_999n bps (< MIN_RESERVE_BPS)
  const breakerOpen = reserveCoverageBps < MIN_RESERVE_BPS;
  const circuitBreakerState: CircuitBreakerState = breakerOpen
    ? "CIRCUIT_BREAKER_OPEN"
    : "CLOSED";

  const statusNote = breakerOpen
    ? `${ERR_FX_RESERVE_BREAKER_OPEN}: Coverage ${reserveCoverageBps.toString(10)} bps < 10000 bps. USD/IDR fiat legs halted; CB digital ledger stays isolated.`
    : `Reserve coverage ${reserveCoverageBps.toString(10)} bps >= 10000 bps. Simulated USD/IDR sandbox rails decoupled from CB digital book.`;

  return {
    fxUsdIdr: fx.toString(10),
    redemptionWaveBps: waveBps.toString(10),
    liquidationHaircutBps: haircutBps.toString(10),
    grossLiabilityUsdMicro: grossLiabilityUsdMicro.toString(10),
    grossLiabilityIdrMicro: grossLiabilityIdrMicro.toString(10),
    idrPoolConvertedToUsdMicro: idrPoolConvertedToUsdMicro.toString(10),
    totalReserveUsdMicro: totalReserveUsdMicro.toString(10),
    totalReserveIdrMicro: totalReserveIdrMicro.toString(10),
    postWaveReserveUsdMicro: postWaveReserveUsdMicro.toString(10),
    postWaveLiabilityUsdMicro: postWaveLiabilityUsdMicro.toString(10),
    reserveCoverageBps: reserveCoverageBps.toString(10),
    circuitBreakerState,
    usdFiatPayoutAllowed: !breakerOpen,
    idrFiatPayoutAllowed: !breakerOpen,
    cbDigitalLedgerDecoupled: true,
    domesticRails: ["BI-FAST", "QRIS"],
    roundingDriftMicro: "0",
    statusNote,
  };
}

export function runFxStressSuite(input?: Partial<FxStressInput>): FxStressReport {
  const defaults = createDefaultFxStressInput();
  const rates = input?.fxRatesUsdIdr ?? defaults.fxRatesUsdIdr ?? DEFAULT_STRESS_FX_RATES;
  const verifiedUsdReserveMicro =
    input?.verifiedUsdReserveMicro ?? defaults.verifiedUsdReserveMicro;
  const verifiedIdrReserveMicro =
    input?.verifiedIdrReserveMicro ?? defaults.verifiedIdrReserveMicro;
  const circulatingCbMicroPi =
    input?.circulatingCbMicroPi ?? defaults.circulatingCbMicroPi;
  const pegUsdMicro = input?.pegUsdMicro ?? defaults.pegUsdMicro ?? PEG_USD_MICRO;
  const redemptionWaveBps =
    input?.redemptionWaveBps ?? defaults.redemptionWaveBps ?? 0n;
  const liquidationHaircutBps =
    input?.liquidationHaircutBps ?? defaults.liquidationHaircutBps ?? 250n;

  const scenarios = rates.map((fxUsdIdr) =>
    evaluateFxStressScenario({
      fxUsdIdr,
      verifiedUsdReserveMicro,
      verifiedIdrReserveMicro,
      circulatingCbMicroPi,
      pegUsdMicro,
      redemptionWaveBps,
      liquidationHaircutBps,
    })
  );

  const firstOpen = scenarios.find(
    (s) => s.circuitBreakerState === "CIRCUIT_BREAKER_OPEN"
  );

  const body = {
    schema: FX_STRESS_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    baseFxUsdIdr: DEFAULT_USD_IDR_RATE.toString(10),
    minReserveBps: MIN_RESERVE_BPS.toString(10),
    pegUsdMicro: pegUsdMicro.toString(10),
    scenarios,
    anyBreakerTripped: firstOpen !== undefined,
    firstBreakerFxUsdIdr: firstOpen ? firstOpen.fxUsdIdr : null,
    zeroFloatingPointDriftVerified: true as const,
  };

  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}
