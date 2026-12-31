/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V3.0 Capped Merchant Pilot Settlement Controller.
 * Enforces:
 *   - Per-merchant and epoch-wide BigInt caps (perTxCapMicroPi, dailyCapMicroPi)
 *   - Deterministic integer velocity cooldown windows (BigInt seconds)
 *   - Strict separation between internal CB barter receipts and domestic IDR/USD rails
 *   - Reserve coverage gate >= MIN_RESERVE_BPS (10_000n) on all fiat payout envelopes
 *
 * Zero IEEE-754 floating-point calls are used anywhere in this package.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  computeIdrMicroFromUsdMicro,
  computeUsdMicroFromMicroPi,
  type CurrencyDisplay,
  DEFAULT_USD_IDR_RATE,
  EXECUTION_MODE,
  MIN_RESERVE_BPS,
  PEG_USD_MICRO,
  type ProvenanceClass,
  type RailFormat,
  sha256Hex,
  type StructuredError,
} from "../../shared/src/index.ts";
import {
  ERR_CIRCUIT_BREAKER_OPEN,
  evaluateReserveVault,
  guardFiatPayoutEnvelope,
} from "../../reserve-vault/src/index.ts";

export const ERR_PILOT_CAP_EXCEEDED = "ERR_PILOT_CAP_EXCEEDED" as const;
export const ERR_PILOT_COOLDOWN_ACTIVE = "ERR_PILOT_COOLDOWN_ACTIVE" as const;
export const ERR_RAIL_SEPARATION_REQUIRED = "ERR_RAIL_SEPARATION_REQUIRED" as const;

export type PilotSettlementMode =
  | "INTERNAL_CB_BARTER"
  | "FIAT_PAYOUT_USD"
  | "FIAT_PAYOUT_IDR";

export interface MerchantCapConfig {
  readonly merchantId: string;
  readonly merchantName: string;
  readonly perTxCapMicroPi: bigint;
  readonly dailyCapMicroPi: bigint;
  readonly epochGlobalCapMicroPi: bigint;
  readonly cooldownSeconds: bigint;
}

export interface MerchantPilotState {
  readonly merchantId: string;
  readonly epoch: number;
  readonly merchantDailyUsedMicroPi: bigint;
  readonly epochGlobalUsedMicroPi: bigint;
  readonly lastSettledUnixSec: bigint | null;
  readonly receipts: ReadonlyArray<PilotReconciliationReceipt>;
}

export interface PilotSettlementRequest {
  readonly requestId: string;
  readonly epoch: number;
  readonly amountMicroPi: bigint;
  readonly provenanceClass: ProvenanceClass;
  readonly settlementMode: PilotSettlementMode;
  readonly railFormat: RailFormat;
  /** Must be true for fiat rails confirming asset/fiat legal separation. */
  readonly railSeparated: boolean;
  readonly verifiedReservesUsdMicro: bigint;
  readonly circulatingCbLiabilitiesUsdMicro: bigint;
  readonly fxUsdIdr?: bigint;
  readonly nowUnixSec: bigint;
}

export interface PilotReconciliationReceipt {
  readonly receiptId: string;
  readonly mode: "SIMULATION / SANDBOX";
  readonly aiDirectSigning: false;
  readonly merchantId: string;
  readonly epoch: number;
  readonly settlementMode: PilotSettlementMode;
  readonly railFormat: RailFormat;
  readonly provenanceClass: ProvenanceClass;
  readonly amountMicroPi: string;
  readonly valuationUsdMicro: string;
  readonly valuationIdrMicro: string;
  readonly reserveCoverageBps: string;
  readonly railSeparated: boolean;
  readonly pairedOmniRailRef: string;
  readonly settledAtUnixSec: string;
  readonly receiptDigestSha256: string;
}

export interface PilotSettlementDecision {
  readonly allowed: boolean;
  readonly state: MerchantPilotState;
  readonly receipt?: PilotReconciliationReceipt;
  readonly error?: StructuredError;
}

export function createDefaultMerchantCapConfig(): MerchantCapConfig {
  return {
    merchantId: "ID-KNG-PILOT-001",
    merchantName: "Koperasi Sandbox Kuningan",
    perTxCapMicroPi: 1_000_000n, // 1.000000 PI per transaction
    dailyCapMicroPi: 3_000_000n, // 3.000000 PI per merchant per day
    epochGlobalCapMicroPi: 5_000_000n, // 5.000000 PI across pilot epoch
    cooldownSeconds: 60n,
  };
}

export function createInitialMerchantPilotState(
  merchantId: string,
  epoch: number
): MerchantPilotState {
  return {
    merchantId,
    epoch,
    merchantDailyUsedMicroPi: 0n,
    epochGlobalUsedMicroPi: 0n,
    lastSettledUnixSec: null,
    receipts: [],
  };
}

/**
 * Evaluates a single merchant pilot settlement request against:
 *   1. Non-negative BigInt amount guard
 *   2. Regulatory separation between digital asset provenance and domestic fiat rails
 *   3. Velocity cooldown window
 *   4. Per-tx, per-merchant daily, and epoch-global BigInt caps (overflow-safe)
 *   5. Reserve coverage circuit breaker (>= MIN_RESERVE_BPS) for USD/IDR payouts
 */
export function processPilotSettlement(
  config: MerchantCapConfig,
  state: MerchantPilotState,
  req: PilotSettlementRequest
): PilotSettlementDecision {
  if (req.amountMicroPi <= 0n) {
    return {
      allowed: false,
      state,
      error: {
        code: "ERR_INVALID_AMOUNT",
        message: "Pilot settlement amountMicroPi must be strictly greater than 0n.",
      },
    };
  }

  const isFiatPayout =
    req.settlementMode === "FIAT_PAYOUT_USD" ||
    req.settlementMode === "FIAT_PAYOUT_IDR";
  const isDomesticRail =
    req.railFormat === "BI_FAST_SANDBOX" || req.railFormat === "QRIS_SANDBOX";

  // Hard regulatory separation check
  if ((isFiatPayout || isDomesticRail) && !req.railSeparated) {
    return {
      allowed: false,
      state,
      error: {
        code: ERR_RAIL_SEPARATION_REQUIRED,
        message:
          "Unseparated crypto-asset / domestic fiat rail payload rejected. BI-FAST, QRIS, and USD payouts require explicit decoupled classification (railSeparated=true).",
        details: {
          railFormat: req.railFormat,
          settlementMode: req.settlementMode,
        },
      },
    };
  }

  // Internal CB barter cannot mix NCB assets
  if (
    req.settlementMode === "INTERNAL_CB_BARTER" &&
    req.provenanceClass !== "CB"
  ) {
    return {
      allowed: false,
      state,
      error: {
        code: "ERR_DIODE_IRREVERSIBLE_PROMOTION",
        message:
          "NCB assets cannot settle through INTERNAL_CB_BARTER; route exclusively to external market clearing.",
      },
    };
  }

  // Velocity cooldown enforcement
  if (state.lastSettledUnixSec !== null && config.cooldownSeconds > 0n) {
    const elapsed =
      req.nowUnixSec >= state.lastSettledUnixSec
        ? req.nowUnixSec - state.lastSettledUnixSec
        : 0n;
    if (elapsed < config.cooldownSeconds) {
      const remaining = config.cooldownSeconds - elapsed;
      return {
        allowed: false,
        state,
        error: {
          code: ERR_PILOT_COOLDOWN_ACTIVE,
          message: `Velocity cooldown active for merchant ${config.merchantId}. Retry after ${remaining.toString(10)}s.`,
          details: {
            remainingSeconds: remaining.toString(10),
            cooldownSeconds: config.cooldownSeconds.toString(10),
          },
        },
      };
    }
  }

  // Per-transaction cap
  if (req.amountMicroPi > config.perTxCapMicroPi) {
    return {
      allowed: false,
      state,
      error: {
        code: ERR_PILOT_CAP_EXCEEDED,
        message: `Transaction amount (${req.amountMicroPi.toString(10)} μPI) exceeds per-transaction cap (${config.perTxCapMicroPi.toString(10)} μPI).`,
        details: {
          capScope: "PER_TX",
          requestedMicroPi: req.amountMicroPi.toString(10),
          capMicroPi: config.perTxCapMicroPi.toString(10),
        },
      },
    };
  }

  // Per-merchant daily cap
  const nextMerchantDaily = state.merchantDailyUsedMicroPi + req.amountMicroPi;
  if (nextMerchantDaily > config.dailyCapMicroPi) {
    return {
      allowed: false,
      state,
      error: {
        code: ERR_PILOT_CAP_EXCEEDED,
        message: `Merchant daily volume (${nextMerchantDaily.toString(10)} μPI) would exceed dailyCapMicroPi (${config.dailyCapMicroPi.toString(10)} μPI).`,
        details: {
          capScope: "MERCHANT_DAILY",
          usedMicroPi: state.merchantDailyUsedMicroPi.toString(10),
          requestedMicroPi: req.amountMicroPi.toString(10),
          capMicroPi: config.dailyCapMicroPi.toString(10),
        },
      },
    };
  }

  // Epoch global cap
  const nextEpochGlobal = state.epochGlobalUsedMicroPi + req.amountMicroPi;
  if (nextEpochGlobal > config.epochGlobalCapMicroPi) {
    return {
      allowed: false,
      state,
      error: {
        code: ERR_PILOT_CAP_EXCEEDED,
        message: `Epoch global pilot volume (${nextEpochGlobal.toString(10)} μPI) would exceed epochGlobalCapMicroPi (${config.epochGlobalCapMicroPi.toString(10)} μPI).`,
        details: {
          capScope: "EPOCH_GLOBAL",
          usedMicroPi: state.epochGlobalUsedMicroPi.toString(10),
          requestedMicroPi: req.amountMicroPi.toString(10),
          capMicroPi: config.epochGlobalCapMicroPi.toString(10),
        },
      },
    };
  }

  // Reserve coverage gate for fiat payout modes
  const reserveEval = evaluateReserveVault({
    verifiedReservesUsdMicro: req.verifiedReservesUsdMicro,
    circulatingCbLiabilitiesUsdMicro: req.circulatingCbLiabilitiesUsdMicro,
  });

  if (isFiatPayout) {
    const payoutCurrency: CurrencyDisplay =
      req.settlementMode === "FIAT_PAYOUT_IDR" ? "IDR" : "USD";
    const gateDecision = guardFiatPayoutEnvelope(
      reserveEval,
      payoutCurrency,
      req.amountMicroPi
    );
    if (!gateDecision.allowed) {
      return {
        allowed: false,
        state,
        error: {
          code: ERR_CIRCUIT_BREAKER_OPEN,
          message: `${payoutCurrency} pilot payout blocked: reserve coverage (${reserveEval.reserveCoverageBps.toString(10)} bps) is below MIN_RESERVE_BPS (${MIN_RESERVE_BPS.toString(10)} bps).`,
          details: {
            currency: payoutCurrency,
            reserveCoverageBps: reserveEval.reserveCoverageBps.toString(10),
            minReserveBps: MIN_RESERVE_BPS.toString(10),
          },
        },
      };
    }
  }

  const fxUsdIdr = req.fxUsdIdr ?? DEFAULT_USD_IDR_RATE;
  const usdMicro = computeUsdMicroFromMicroPi(req.amountMicroPi, PEG_USD_MICRO);
  const idrMicro = computeIdrMicroFromUsdMicro(usdMicro, fxUsdIdr);

  const receiptBody = {
    receiptId: `RCPT-${req.epoch}-${String(state.receipts.length + 1).padStart(4, "0")}`,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    merchantId: config.merchantId,
    epoch: req.epoch,
    settlementMode: req.settlementMode,
    railFormat: req.railFormat,
    provenanceClass: req.provenanceClass,
    amountMicroPi: req.amountMicroPi.toString(10),
    valuationUsdMicro: usdMicro.toString(10),
    valuationIdrMicro: idrMicro.toString(10),
    reserveCoverageBps: reserveEval.reserveCoverageBps.toString(10),
    railSeparated: req.railSeparated,
    pairedOmniRailRef: `${req.railFormat}:${req.requestId}`,
    settledAtUnixSec: req.nowUnixSec.toString(10),
  };

  const receipt: PilotReconciliationReceipt = {
    ...receiptBody,
    receiptDigestSha256: sha256Hex(canonicalJsonStringify(receiptBody)),
  };

  const nextState: MerchantPilotState = {
    merchantId: config.merchantId,
    epoch: req.epoch,
    merchantDailyUsedMicroPi: nextMerchantDaily,
    epochGlobalUsedMicroPi: nextEpochGlobal,
    lastSettledUnixSec: req.nowUnixSec,
    receipts: [...state.receipts, receipt],
  };

  return {
    allowed: true,
    state: nextState,
    receipt,
  };
}
