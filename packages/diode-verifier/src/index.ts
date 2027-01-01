export const EXECUTION_MODE = "SIMULATION / SANDBOX" as const;
export const AI_DIRECT_SIGNING = false as const;

export const MICRO_SCALE = 1_000_000n;
export const PEG_USD_MICRO = 314_159_000_000n;
export const DEFAULT_USD_IDR_RATE = 16_000n;
export const MIN_RESERVE_BPS = 10_000n;

export type BalanceClass = "CB" | "NCB";
export type DiodeState = "LOCKED_INTERNAL" | "TAINTED_EXCHANGE";

export type DiodeVerdict =
  | {
      ok: true;
      mode: typeof EXECUTION_MODE;
      aiDirectSigning: typeof AI_DIRECT_SIGNING;
      outputClass: BalanceClass;
      diodeState: DiodeState;
      amountMicroPi: bigint;
      referenceUsdMicro: bigint;
      verdict: "ALLOW_INTERNAL_CB" | "ROUTE_MARKET_NCB";
    }
  | {
      ok: false;
      mode: typeof EXECUTION_MODE;
      aiDirectSigning: typeof AI_DIRECT_SIGNING;
      errorCode:
        | "ERR_INVALID_MICRO_AMOUNT"
        | "ERR_DIODE_IRREVERSIBLE_PROMOTION"
        | "CIRCUIT_BREAKER_OPEN";
      message: string;
    };

export function parseDecimalToMicroBigInt(raw: string): bigint {
  const trimmed = raw.trim();
  if (!/^\d+(\.\d{1,6})?$/.test(trimmed)) {
    throw new Error(`ERR_INVALID_MICRO_AMOUNT: "${raw}"`);
  }
  const [wholePart = "0", fracPart = ""] = trimmed.split(".");
  const paddedFrac = fracPart.padEnd(6, "0");
  return BigInt(wholePart) * MICRO_SCALE + BigInt(paddedFrac);
}

export function evaluateDiodeTransition(input: {
  sourceClass: BalanceClass;
  targetClass: BalanceClass;
  amountMicroPi: bigint;
  crossedExternalExchange: boolean;
  mixedNcbMicroPi?: bigint;
}): DiodeVerdict {
  const mixedNcb = input.mixedNcbMicroPi ?? 0n;
  if (input.amountMicroPi <= 0n || mixedNcb < 0n) {
    return {
      ok: false,
      mode: EXECUTION_MODE,
      aiDirectSigning: AI_DIRECT_SIGNING,
      errorCode: "ERR_INVALID_MICRO_AMOUNT",
      message: "Micro-PI amounts must be strictly positive integers.",
    };
  }

  const effectiveSource: BalanceClass =
    input.sourceClass === "NCB" || input.crossedExternalExchange || mixedNcb > 0n
      ? "NCB"
      : "CB";

  if (effectiveSource === "NCB" && input.targetClass === "CB") {
    return {
      ok: false,
      mode: EXECUTION_MODE,
      aiDirectSigning: AI_DIRECT_SIGNING,
      errorCode: "ERR_DIODE_IRREVERSIBLE_PROMOTION",
      message: "NCB or exchange-tainted units cannot be promoted back to CB.",
    };
  }

  const totalMicroPi = input.amountMicroPi + mixedNcb;
  const referenceUsdMicro =
    effectiveSource === "CB"
      ? (totalMicroPi * PEG_USD_MICRO) / MICRO_SCALE
      : 0n;

  return {
    ok: true,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    outputClass: effectiveSource,
    diodeState:
      effectiveSource === "CB" ? "LOCKED_INTERNAL" : "TAINTED_EXCHANGE",
    amountMicroPi: totalMicroPi,
    referenceUsdMicro,
    verdict:
      effectiveSource === "CB" ? "ALLOW_INTERNAL_CB" : "ROUTE_MARKET_NCB",
  };
}

export function evaluateReserveGate(reserveCoverageBps: bigint): DiodeVerdict | {
  ok: true;
  gateState: "OPEN";
  reserveCoverageBps: bigint;
} {
  if (reserveCoverageBps < MIN_RESERVE_BPS) {
    return {
      ok: false,
      mode: EXECUTION_MODE,
      aiDirectSigning: AI_DIRECT_SIGNING,
      errorCode: "CIRCUIT_BREAKER_OPEN",
      message: `Reserve coverage (${reserveCoverageBps.toString()} bps) is below ${MIN_RESERVE_BPS.toString()} bps.`,
    };
  }
  return {
    ok: true,
    gateState: "OPEN",
    reserveCoverageBps,
  };
}
