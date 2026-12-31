/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V10.0 Zero-Dependency Read-Only Live Public Market Feed Adapter.
 * Strictly prohibits IEEE-754 floating-point parsing/math: raw JSON tokens are
 * extracted directly from response text and converted to integer BigInt micro-units
 * via pure string splitting (parseDecimalToMicroBigInt).
 * Never fabricates mock prices when offline, rate-limited, or CORS-blocked.
 */

import {
  AI_DIRECT_SIGNING,
  BPS_DENOMINATOR,
  canonicalJsonStringify,
  DEFAULT_USD_IDR_RATE,
  EXECUTION_MODE,
  MICRO_SCALE,
  OrionParityError,
  PEG_USD_MICRO,
  sha256Hex,
} from "../../shared/src/index.ts";

export const LIVE_FEED_SCHEMA = "op-live-feed/10.0" as const;

export const PROVENANCE_LIVE_PUBLIC_API = "LIVE_PUBLIC_API" as const;
export const PROVENANCE_FALLBACK_DEFAULT_RATE = "FALLBACK_DEFAULT_RATE" as const;
export const PROVENANCE_USER_IMPORTED_FILE = "USER_IMPORTED_FILE" as const;
export const PROVENANCE_SANDBOX_DETERMINISTIC = "SANDBOX_DETERMINISTIC" as const;

export type SourceProvenanceLabel =
  | typeof PROVENANCE_LIVE_PUBLIC_API
  | typeof PROVENANCE_USER_IMPORTED_FILE
  | typeof PROVENANCE_SANDBOX_DETERMINISTIC;

export type FxSourceLabel =
  | typeof PROVENANCE_LIVE_PUBLIC_API
  | typeof PROVENANCE_FALLBACK_DEFAULT_RATE;

export const DEFAULT_COINGECKO_PI_URL =
  "https://api.coingecko.com/api/v3/simple/price?ids=pi-network&vs_currencies=usd,idr" as const;
export const DEFAULT_FX_USD_IDR_URL =
  "https://open.er-api.com/v6/latest/USD" as const;

export const ERR_INVALID_ENDPOINT_URL = "ERR_INVALID_ENDPOINT_URL" as const;
export const ERR_INVALID_DECIMAL_STRING = "ERR_INVALID_DECIMAL_STRING" as const;

const UNSIGNED_DECIMAL_RE = /^(0|[1-9][0-9]*)(?:\.([0-9]+))?$/;
const UNSIGNED_INT_STRING_RE = /^[0-9]+$/;

export interface LiveFeedSnapshotV10 {
  readonly schema: typeof LIVE_FEED_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly provenanceLabel: typeof PROVENANCE_LIVE_PUBLIC_API;
  readonly status: "LIVE_OK" | "FETCH_ERROR";
  readonly sourceUrl: string;
  readonly fxSourceUrl: string;
  readonly fxSourceLabel: FxSourceLabel;
  readonly fetchedAtIso: string;
  readonly rawBodySha256: string;
  readonly fxRawBodySha256?: string;
  readonly pegUsdMicro: string;
  readonly fxUsdIdrWhole: string;
  readonly marketPiUsdRaw?: string;
  readonly marketPiIdrRaw?: string;
  readonly marketPiUsdMicro?: string;
  readonly marketPiIdrMicro?: string;
  readonly spreadVsPegUsdMicro?: string;
  readonly spreadVsPegBps?: string;
  readonly marketPiAbovePeg?: boolean;
  readonly httpStatus?: number;
  readonly errorMessage?: string;
  readonly fxErrorMessage?: string;
  readonly contentDigestSha256: string;
}

export type FetchLike = (
  input: string,
  init?: { readonly method?: string; readonly signal?: AbortSignal; readonly headers?: Record<string, string> }
) => Promise<{
  readonly ok: boolean;
  readonly status: number;
  readonly statusText: string;
  text(): Promise<string>;
}>;

export interface FetchMarketSnapshotOptions {
  readonly spotUrl?: string;
  readonly fxUrl?: string;
  readonly timeoutMs?: number;
  readonly nowIso?: string;
  readonly fetchImpl?: FetchLike;
}

/**
 * Validates that an endpoint URL uses strictly http: or https: scheme.
 */
export function validatePublicEndpointUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new OrionParityError(
      ERR_INVALID_ENDPOINT_URL,
      `Invalid endpoint URL: "${trimmed}".`
    );
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new OrionParityError(
      ERR_INVALID_ENDPOINT_URL,
      `Disallowed URL protocol "${parsed.protocol}". Only http: and https: are permitted.`
    );
  }
  return parsed.toString();
}

/**
 * Pure string-splitting parser converting an unsigned base-10 decimal string
 * into an integer BigInt scaled by MICRO_SCALE (1_000_000n).
 * Zero IEEE-754 floating-point math is performed.
 * Excess fractional digits beyond 6 decimal places are truncated deterministically.
 */
export function parseDecimalToMicroBigInt(
  raw: string,
  fieldName = "value"
): bigint {
  const trimmed = raw.trim();
  const match = UNSIGNED_DECIMAL_RE.exec(trimmed);
  if (!match) {
    throw new OrionParityError(
      ERR_INVALID_DECIMAL_STRING,
      `Field "${fieldName}" must be a non-negative base-10 decimal string without exponents or signs (received "${raw}").`,
      { field: fieldName, received: raw }
    );
  }
  const intPart = match[1] ?? "0";
  const fracPart = match[2] ?? "";
  if (!UNSIGNED_INT_STRING_RE.test(intPart)) {
    throw new OrionParityError(
      ERR_INVALID_DECIMAL_STRING,
      `Invalid integer part in "${fieldName}".`
    );
  }
  const microFrac = fracPart.length > 6 ? fracPart.slice(0, 6) : fracPart.padEnd(6, "0");
  return BigInt(intPart) * MICRO_SCALE + BigInt(microFrac);
}

/**
 * Pure string-splitting parser converting a positive decimal string (e.g. FX rate "16245.75")
 * into its whole integer BigInt ("16245n") with zero floating-point conversion.
 */
export function parseDecimalToWholeBigInt(
  raw: string,
  fieldName = "fxRate"
): bigint {
  const trimmed = raw.trim();
  const match = UNSIGNED_DECIMAL_RE.exec(trimmed);
  if (!match) {
    throw new OrionParityError(
      ERR_INVALID_DECIMAL_STRING,
      `Field "${fieldName}" must be a valid non-negative decimal string (received "${raw}").`,
      { field: fieldName, received: raw }
    );
  }
  const intPart = match[1] ?? "0";
  const result = BigInt(intPart);
  if (result <= 0n) {
    throw new OrionParityError(
      ERR_INVALID_DECIMAL_STRING,
      `Field "${fieldName}" must be strictly positive (received "${raw}").`,
      { field: fieldName, received: raw }
    );
  }
  return result;
}

/**
 * Minimal recursive-descent JSON token extractor returning raw decimal/string tokens
 * directly from the wire text without converting numeric literals to IEEE-754 floats.
 */
export function extractRawJsonDecimalToken(
  rawJson: string,
  path: ReadonlyArray<string>
): string | null {
  let pos = 0;
  const len = rawJson.length;

  const skipWs = (): void => {
    while (pos < len) {
      const ch = rawJson.charCodeAt(pos);
      if (ch === 32 || ch === 9 || ch === 10 || ch === 13) {
        pos += 1;
      } else {
        break;
      }
    }
  };

  const readString = (): string | null => {
    skipWs();
    if (rawJson[pos] !== '"') return null;
    pos += 1;
    let out = "";
    while (pos < len) {
      const ch = rawJson[pos];
      if (ch === "\\") {
        const next = rawJson[pos + 1];
        if (next === undefined) return null;
        if (next === "u") {
          pos += 6;
          continue;
        }
        out += next;
        pos += 2;
        continue;
      }
      if (ch === '"') {
        pos += 1;
        return out;
      }
      out += ch;
      pos += 1;
    }
    return null;
  };

  const readRawNumber = (): string | null => {
    skipWs();
    const start = pos;
    if (rawJson[pos] === "-") pos += 1;
    while (pos < len) {
      const ch = rawJson[pos];
      if (ch !== undefined && /[0-9.eE+-]/.test(ch)) {
        pos += 1;
      } else {
        break;
      }
    }
    return pos > start ? rawJson.slice(start, pos) : null;
  };

  const skipValue = (): boolean => {
    skipWs();
    const ch = rawJson[pos];
    if (ch === '"') return readString() !== null;
    if (ch === "{") {
      pos += 1;
      skipWs();
      if (rawJson[pos] === "}") {
        pos += 1;
        return true;
      }
      while (pos < len) {
        if (readString() === null) return false;
        skipWs();
        if (rawJson[pos] !== ":") return false;
        pos += 1;
        if (!skipValue()) return false;
        skipWs();
        if (rawJson[pos] === "}") {
          pos += 1;
          return true;
        }
        if (rawJson[pos] !== ",") return false;
        pos += 1;
      }
      return false;
    }
    if (ch === "[") {
      pos += 1;
      skipWs();
      if (rawJson[pos] === "]") {
        pos += 1;
        return true;
      }
      while (pos < len) {
        if (!skipValue()) return false;
        skipWs();
        if (rawJson[pos] === "]") {
          pos += 1;
          return true;
        }
        if (rawJson[pos] !== ",") return false;
        pos += 1;
      }
      return false;
    }
    if (rawJson.startsWith("true", pos)) {
      pos += 4;
      return true;
    }
    if (rawJson.startsWith("false", pos)) {
      pos += 5;
      return true;
    }
    if (rawJson.startsWith("null", pos)) {
      pos += 4;
      return true;
    }
    return readRawNumber() !== null;
  };

  const walk = (depth: number): string | null => {
    skipWs();
    if (depth === path.length) {
      const ch = rawJson[pos];
      if (ch === '"') return readString();
      if (ch === "-" || (ch !== undefined && ch >= "0" && ch <= "9")) {
        return readRawNumber();
      }
      return null;
    }
    if (rawJson[pos] !== "{") return null;
    pos += 1;
    skipWs();
    if (rawJson[pos] === "}") {
      pos += 1;
      return null;
    }
    const targetKey = path[depth];
    while (pos < len) {
      const key = readString();
      if (key === null) return null;
      skipWs();
      if (rawJson[pos] !== ":") return null;
      pos += 1;
      if (key === targetKey) {
        return walk(depth + 1);
      }
      if (!skipValue()) return null;
      skipWs();
      if (rawJson[pos] === "}") {
        pos += 1;
        return null;
      }
      if (rawJson[pos] !== ",") return null;
      pos += 1;
    }
    return null;
  };

  return walk(0);
}

async function fetchTextWithTimeout(
  url: string,
  timeoutMs: number,
  fetchImpl: FetchLike
): Promise<{
  readonly ok: boolean;
  readonly status: number;
  readonly statusText: string;
  readonly bodyText: string;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    const bodyText = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      bodyText,
    };
  } finally {
    clearTimeout(timer);
  }
}

function finalizeSnapshot(
  body: Omit<LiveFeedSnapshotV10, "contentDigestSha256">
): LiveFeedSnapshotV10 {
  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}

/**
 * Fetches open-market PI spot price (USD & IDR) and optional USD/IDR reference FX rate
 * in strictly read-only mode. Returns FETCH_ERROR with zero fabricated numbers if the
 * spot fetch fails, times out, returns non-2xx, or omits required decimal tokens.
 */
export async function fetchPublicMarketSnapshot(
  options: FetchMarketSnapshotOptions = {}
): Promise<LiveFeedSnapshotV10> {
  const sourceUrl = validatePublicEndpointUrl(
    options.spotUrl ?? DEFAULT_COINGECKO_PI_URL
  );
  const fxSourceUrl = validatePublicEndpointUrl(
    options.fxUrl ?? DEFAULT_FX_USD_IDR_URL
  );
  const timeoutMs = options.timeoutMs ?? 8_000;
  const fetchedAtIso = options.nowIso ?? new Date().toISOString();
  const fetchImpl: FetchLike =
    options.fetchImpl ??
    ((input, init) => fetch(input, init));

  // Fetch FX rate independently; explicit fallback is DEFAULT_USD_IDR_RATE (16,000n)
  let fxUsdIdrWhole: bigint = DEFAULT_USD_IDR_RATE;
  let fxSourceLabel: FxSourceLabel = PROVENANCE_FALLBACK_DEFAULT_RATE;
  let fxRawBodySha256: string | undefined;
  let fxErrorMessage: string | undefined;

  try {
    const fxRes = await fetchTextWithTimeout(fxSourceUrl, timeoutMs, fetchImpl);
    fxRawBodySha256 = sha256Hex(fxRes.bodyText);
    if (!fxRes.ok) {
      fxErrorMessage = `FX HTTP ${fxRes.status} ${fxRes.statusText}`.trim();
    } else {
      const fxToken =
        extractRawJsonDecimalToken(fxRes.bodyText, ["rates", "IDR"]) ??
        extractRawJsonDecimalToken(fxRes.bodyText, ["idr"]) ??
        extractRawJsonDecimalToken(fxRes.bodyText, ["IDR"]);
      if (!fxToken) {
        fxErrorMessage = "FX endpoint response omitted rates.IDR decimal token.";
      } else {
        fxUsdIdrWhole = parseDecimalToWholeBigInt(fxToken, "rates.IDR");
        fxSourceLabel = PROVENANCE_LIVE_PUBLIC_API;
      }
    }
  } catch (err) {
    fxErrorMessage = err instanceof Error ? err.message : "FX fetch failed.";
  }

  // Fetch spot market price for PI (USD & IDR) — NEVER fabricate fallback prices
  try {
    const spotRes = await fetchTextWithTimeout(sourceUrl, timeoutMs, fetchImpl);
    const rawBodySha256 = sha256Hex(spotRes.bodyText);

    if (!spotRes.ok) {
      return finalizeSnapshot({
        schema: LIVE_FEED_SCHEMA,
        mode: EXECUTION_MODE,
        aiDirectSigning: AI_DIRECT_SIGNING,
        provenanceLabel: PROVENANCE_LIVE_PUBLIC_API,
        status: "FETCH_ERROR",
        sourceUrl,
        fxSourceUrl,
        fxSourceLabel,
        fetchedAtIso,
        rawBodySha256,
        ...(fxRawBodySha256 ? { fxRawBodySha256 } : {}),
        pegUsdMicro: PEG_USD_MICRO.toString(10),
        fxUsdIdrWhole: fxUsdIdrWhole.toString(10),
        httpStatus: spotRes.status,
        errorMessage: `Spot API HTTP ${spotRes.status} ${spotRes.statusText}`.trim(),
        ...(fxErrorMessage ? { fxErrorMessage } : {}),
      });
    }

    const usdRaw = extractRawJsonDecimalToken(spotRes.bodyText, ["pi-network", "usd"]);
    const idrRaw = extractRawJsonDecimalToken(spotRes.bodyText, ["pi-network", "idr"]);

    if (!usdRaw) {
      return finalizeSnapshot({
        schema: LIVE_FEED_SCHEMA,
        mode: EXECUTION_MODE,
        aiDirectSigning: AI_DIRECT_SIGNING,
        provenanceLabel: PROVENANCE_LIVE_PUBLIC_API,
        status: "FETCH_ERROR",
        sourceUrl,
        fxSourceUrl,
        fxSourceLabel,
        fetchedAtIso,
        rawBodySha256,
        ...(fxRawBodySha256 ? { fxRawBodySha256 } : {}),
        pegUsdMicro: PEG_USD_MICRO.toString(10),
        fxUsdIdrWhole: fxUsdIdrWhole.toString(10),
        httpStatus: spotRes.status,
        errorMessage: "Spot response omitted pi-network.usd decimal token.",
        ...(fxErrorMessage ? { fxErrorMessage } : {}),
      });
    }

    const marketPiUsdMicro = parseDecimalToMicroBigInt(usdRaw, "pi-network.usd");
    const marketPiIdrMicro = idrRaw
      ? parseDecimalToMicroBigInt(idrRaw, "pi-network.idr")
      : marketPiUsdMicro * fxUsdIdrWhole;

    const spreadVsPegUsdMicro = PEG_USD_MICRO - marketPiUsdMicro;
    const marketPiAbovePeg = marketPiUsdMicro > PEG_USD_MICRO;
    const spreadVsPegBps =
      marketPiUsdMicro > 0n
        ? (spreadVsPegUsdMicro * BPS_DENOMINATOR) / marketPiUsdMicro
        : 0n;

    return finalizeSnapshot({
      schema: LIVE_FEED_SCHEMA,
      mode: EXECUTION_MODE,
      aiDirectSigning: AI_DIRECT_SIGNING,
      provenanceLabel: PROVENANCE_LIVE_PUBLIC_API,
      status: "LIVE_OK",
      sourceUrl,
      fxSourceUrl,
      fxSourceLabel,
      fetchedAtIso,
      rawBodySha256,
      ...(fxRawBodySha256 ? { fxRawBodySha256 } : {}),
      pegUsdMicro: PEG_USD_MICRO.toString(10),
      fxUsdIdrWhole: fxUsdIdrWhole.toString(10),
      marketPiUsdRaw: usdRaw,
      ...(idrRaw ? { marketPiIdrRaw: idrRaw } : {}),
      marketPiUsdMicro: marketPiUsdMicro.toString(10),
      marketPiIdrMicro: marketPiIdrMicro.toString(10),
      spreadVsPegUsdMicro: spreadVsPegUsdMicro.toString(10),
      spreadVsPegBps: spreadVsPegBps.toString(10),
      marketPiAbovePeg,
      httpStatus: spotRes.status,
      ...(fxErrorMessage ? { fxErrorMessage } : {}),
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === "AbortError"
          ? `Spot API request timed out after ${timeoutMs}ms`
          : err.message
        : "Network or CORS error while fetching spot feed.";
    return finalizeSnapshot({
      schema: LIVE_FEED_SCHEMA,
      mode: EXECUTION_MODE,
      aiDirectSigning: AI_DIRECT_SIGNING,
      provenanceLabel: PROVENANCE_LIVE_PUBLIC_API,
      status: "FETCH_ERROR",
      sourceUrl,
      fxSourceUrl,
      fxSourceLabel,
      fetchedAtIso,
      rawBodySha256: sha256Hex(message),
      ...(fxRawBodySha256 ? { fxRawBodySha256 } : {}),
      pegUsdMicro: PEG_USD_MICRO.toString(10),
      fxUsdIdrWhole: fxUsdIdrWhole.toString(10),
      errorMessage: message,
      ...(fxErrorMessage ? { fxErrorMessage } : {}),
    });
  }
}

export function verifyLiveFeedSnapshotDigest(
  snapshot: LiveFeedSnapshotV10
): boolean {
  if (snapshot.schema !== LIVE_FEED_SCHEMA) return false;
  if (snapshot.mode !== EXECUTION_MODE) return false;
  if (snapshot.aiDirectSigning !== false) return false;
  const { contentDigestSha256, ...body } = snapshot;
  const recomputed = sha256Hex(canonicalJsonStringify(body));
  return recomputed === contentDigestSha256;
}
