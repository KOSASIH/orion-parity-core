/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * Pure integer BigInt arithmetic, parsing, and formatting utilities.
 * No IEEE-754 number arithmetic, parseFloat, or Math.round is used anywhere.
 */

import {
  DEFAULT_USD_IDR_RATE,
  MICRO_SCALE,
  OrionParityError,
  PEG_USD_MICRO,
} from "./constants.ts";

const UNSIGNED_INT_RE = /^(0|[1-9][0-9]*)$/;
const DECIMAL_INPUT_RE = /^(0|[1-9][0-9]*)(?:\.([0-9]+))?$/;

/**
 * Parses a decimal string strictly into an unsigned BigInt.
 */
export function parseUnsignedBigInt(raw: string, fieldName = "value"): bigint {
  const trimmed = raw.trim();
  if (!UNSIGNED_INT_RE.test(trimmed)) {
    throw new OrionParityError(
      "ERR_INVALID_BIGINT",
      `Field "${fieldName}" must be a non-negative base-10 integer string.`,
      { field: fieldName, received: raw }
    );
  }
  return BigInt(trimmed);
}

/**
 * Parses a user-entered decimal unit string (e.g. "1.500000" PI) into micro-units
 * scaled by MICRO_SCALE (1_000_000n) strictly via string slicing and BigInt.
 */
export function parseDecimalToMicro(raw: string, fieldName = "amount"): bigint {
  const trimmed = raw.trim().replace(/,/g, "");
  const match = DECIMAL_INPUT_RE.exec(trimmed);
  if (!match) {
    throw new OrionParityError(
      "ERR_INVALID_DECIMAL_MICRO",
      `Field "${fieldName}" must be a valid non-negative decimal with up to 6 fractional digits.`,
      { field: fieldName, received: raw }
    );
  }
  const intPart = match[1] ?? "0";
  const fracPart = match[2] ?? "";
  if (fracPart.length > 6) {
    throw new OrionParityError(
      "ERR_PRECISION_OVERFLOW",
      `Field "${fieldName}" exceeds micro-unit precision (maximum 6 decimal places).`,
      { field: fieldName, received: raw }
    );
  }
  const paddedFrac = fracPart.padEnd(6, "0");
  return BigInt(intPart) * MICRO_SCALE + BigInt(paddedFrac);
}

/**
 * Evaluates micro-PI to micro-USD using exact BigInt division:
 *   valuationUsdMicro = (amountMicroPi * pegUsdMicro) / MICRO_SCALE
 * Proof: 1n * 314_159_000_000n / 1_000_000n === 314_159n (US$0.314159).
 */
export function computeUsdMicroFromMicroPi(
  amountMicroPi: bigint,
  pegUsdMicro: bigint = PEG_USD_MICRO
): bigint {
  if (amountMicroPi < 0n) {
    throw new OrionParityError(
      "ERR_NEGATIVE_AMOUNT",
      "amountMicroPi must be non-negative."
    );
  }
  if (pegUsdMicro < 0n) {
    throw new OrionParityError(
      "ERR_NEGATIVE_PEG",
      "pegUsdMicro must be non-negative."
    );
  }
  return (amountMicroPi * pegUsdMicro) / MICRO_SCALE;
}

/**
 * Evaluates micro-USD to micro-IDR using an integer USD/IDR FX rate.
 */
export function computeIdrMicroFromUsdMicro(
  amountUsdMicro: bigint,
  fxUsdIdr: bigint = DEFAULT_USD_IDR_RATE
): bigint {
  if (amountUsdMicro < 0n) {
    throw new OrionParityError(
      "ERR_NEGATIVE_AMOUNT",
      "amountUsdMicro must be non-negative."
    );
  }
  if (fxUsdIdr <= 0n) {
    throw new OrionParityError(
      "ERR_INVALID_FX_RATE",
      "fxUsdIdr must be strictly positive."
    );
  }
  return amountUsdMicro * fxUsdIdr;
}

/**
 * Evaluates micro-PI directly to micro-IDR via integer BigInt arithmetic.
 */
export function computeIdrMicroFromMicroPi(
  amountMicroPi: bigint,
  pegUsdMicro: bigint = PEG_USD_MICRO,
  fxUsdIdr: bigint = DEFAULT_USD_IDR_RATE
): bigint {
  const usdMicro = computeUsdMicroFromMicroPi(amountMicroPi, pegUsdMicro);
  return computeIdrMicroFromUsdMicro(usdMicro, fxUsdIdr);
}

/**
 * Groups digits of an unsigned integer string with a separator every 3 digits.
 */
export function groupThousands(digits: string, separator = ","): string {
  let result = "";
  let count = 0;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    const ch = digits[i];
    if (ch === undefined) continue;
    if (count > 0 && count % 3 === 0) {
      result = separator + result;
    }
    result = ch + result;
    count += 1;
  }
  return result;
}

/**
 * Formats a micro-unit BigInt into a fixed decimal string with thousands separators.
 */
export function formatMicro(
  value: bigint,
  options?: {
    decimals?: number;
    thousandsSep?: string;
    decimalSep?: string;
    trimTrailingZeros?: boolean;
  }
): string {
  const decimals = options?.decimals ?? 6;
  const thousandsSep = options?.thousandsSep ?? ",";
  const decimalSep = options?.decimalSep ?? ".";
  const trimTrailing = options?.trimTrailingZeros ?? false;

  const isNeg = value < 0n;
  const abs = isNeg ? -value : value;
  const intPart = abs / MICRO_SCALE;
  const fracRaw = (abs % MICRO_SCALE).toString().padStart(6, "0");
  let frac = decimals >= 6 ? fracRaw : fracRaw.slice(0, decimals);

  if (trimTrailing) {
    frac = frac.replace(/0+$/, "");
  }

  const intFormatted = groupThousands(intPart.toString(), thousandsSep);
  const sign = isNeg ? "-" : "";
  if (frac.length === 0) {
    return `${sign}${intFormatted}`;
  }
  return `${sign}${intFormatted}${decimalSep}${frac}`;
}

export function formatMicroPi(microPi: bigint, decimals = 6): string {
  return `${formatMicro(microPi, { decimals, thousandsSep: ",", decimalSep: "." })} PI`;
}

export function formatMicroUsd(microUsd: bigint, decimals = 6): string {
  const isNeg = microUsd < 0n;
  const abs = isNeg ? -microUsd : microUsd;
  const body = formatMicro(abs, {
    decimals,
    thousandsSep: ",",
    decimalSep: ".",
  });
  return isNeg ? `-US$${body}` : `US$${body}`;
}

export function formatMicroIdr(microIdr: bigint, decimals = 0): string {
  const isNeg = microIdr < 0n;
  const abs = isNeg ? -microIdr : microIdr;
  const body = formatMicro(abs, {
    decimals,
    thousandsSep: ".",
    decimalSep: ",",
  });
  return isNeg ? `-Rp${body}` : `Rp${body}`;
}

/**
 * Formats integer basis points (10_000n = 100.00%) without floating-point math.
 */
export function formatBpsPercent(bps: bigint): string {
  const isNeg = bps < 0n;
  const abs = isNeg ? -bps : bps;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, "0");
  return `${isNeg ? "-" : ""}${whole.toString()}.${frac}%`;
}

/**
 * Computes integer percentage ratio [0..100] as BigInt clamped for visual progress bars.
 */
export function clampBpsToBarWidthPercent(bps: bigint, maxBps = 12_000n): bigint {
  if (bps <= 0n) return 0n;
  if (bps >= maxBps) return 100n;
  return (bps * 100n) / maxBps;
}

/**
 * Safely serializes an object that may contain BigInt fields into canonical JSON
 * with sorted keys and BigInt encoded strictly as base-10 decimal strings.
 */
export function canonicalJsonStringify(value: unknown): string {
  const normalize = (node: unknown): unknown => {
    if (typeof node === "bigint") {
      return node.toString(10);
    }
    if (Array.isArray(node)) {
      return node.map((item) => normalize(item));
    }
    if (node !== null && typeof node === "object") {
      const record = node as Record<string, unknown>;
      const sorted: Record<string, unknown> = {};
      const keys = Object.keys(record).sort();
      for (const key of keys) {
        const val = record[key];
        if (val !== undefined) {
          sorted[key] = normalize(val);
        }
      }
      return sorted;
    }
    return node;
  };
  return JSON.stringify(normalize(value));
}

export function prettyJsonStringify(value: unknown): string {
  return JSON.stringify(
    value,
    (_key, val: unknown) => (typeof val === "bigint" ? val.toString(10) : val),
    2
  );
}
