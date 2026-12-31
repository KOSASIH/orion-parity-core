/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V12.0 Dual-Value Merchant Catalog Verifier (op-merchant-catalog/12.0).
 * Pure integer BigInt pricing comparing internal CB consensus units (PEG_USD_MICRO)
 * against separate NCB open-market equivalents (strictly provenance-labeled, never
 * fabricating live prices when offline) and gating USD / IDR (BI-FAST & QRIS decoupled)
 * checkout quotes on MIN_RESERVE_BPS = 10_000n.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  type CircuitBreakerState,
  computeIdrMicroFromUsdMicro,
  computeUsdMicroFromMicroPi,
  DEFAULT_USD_IDR_RATE,
  EXECUTION_MODE,
  MIN_RESERVE_BPS,
  OrionParityError,
  PEG_USD_MICRO,
  type ProvenanceClass,
  sha256Hex,
} from "../../shared/src/index.ts";
import { parseDecimalToMicroBigInt } from "../../live-feed-adapter/src/index.ts";
import { evaluateReserveVault } from "../../reserve-vault/src/index.ts";

export const CATALOG_SCHEMA = "op-merchant-catalog/12.0" as const;
export const ERR_CATALOG_AI_SIGNING_FORBIDDEN = "ERR_CATALOG_AI_SIGNING_FORBIDDEN" as const;
export const ERR_CATALOG_INVALID_ITEM = "ERR_CATALOG_INVALID_ITEM" as const;
export const ERR_CATALOG_CIRCUIT_BREAKER_OPEN = "ERR_CATALOG_CIRCUIT_BREAKER_OPEN" as const;

export type CatalogSourceLabel =
  | "LIVE_PUBLIC_API"
  | "USER_IMPORTED_FILE"
  | "SANDBOX_DETERMINISTIC";

export type MarketPriceSourceLabel =
  | "LIVE_PUBLIC_API"
  | "USER_IMPORTED_FILE"
  | "UNAVAILABLE";

export interface MerchantCatalogItemInput {
  readonly sku: string;
  readonly title: string;
  readonly unitPriceMicroPi: string;
  readonly quantity: string;
  readonly provenanceClass: ProvenanceClass;
}

export interface EvaluatedCatalogLine {
  readonly sku: string;
  readonly title: string;
  readonly unitPriceMicroPi: string;
  readonly quantity: string;
  readonly provenanceClass: ProvenanceClass;
  readonly lineMicroPi: string;
  readonly cbReferenceUsdMicro: string;
  readonly cbReferenceIdrMicro: string;
  readonly ncbMarketUsdMicro: string | null;
  readonly ncbMarketIdrMicro: string | null;
  readonly ncbMarketSourceLabel: MarketPriceSourceLabel;
  readonly fiatQuoteAllowed: boolean;
  readonly checkoutStatus: "ALLOWED_SANDBOX_QUOTE" | "BLOCKED_RESERVE_DEFICIT" | "NCB_NO_AUTOMATIC_PEG_CONVERSION";
}

export interface MerchantCatalogReportV12 {
  readonly schema: typeof CATALOG_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly sourceLabel: CatalogSourceLabel;
  readonly fxSourceLabel: "LIVE_PUBLIC_API" | "FALLBACK_DEFAULT_RATE";
  readonly fxUsdIdrWhole: string;
  readonly pegUsdMicro: string;
  readonly marketSpotUsdMicro: string | null;
  readonly marketSpotSourceLabel: MarketPriceSourceLabel;
  readonly reserveCoverageBps: string;
  readonly minReserveBps: string;
  readonly circuitBreakerState: CircuitBreakerState;
  readonly fiatCheckoutAllowed: boolean;
  readonly checkoutBlockCode: string | null;
  readonly domesticRailsDecoupled: ReadonlyArray<"BI-FAST" | "QRIS">;
  readonly domesticRailStatus: "SIMULATED_QUOTE_DECOUPLED" | "BLOCKED_CIRCUIT_BREAKER_OPEN";
  readonly itemCount: number;
  readonly totalCbMicroPi: string;
  readonly totalNcbMicroPi: string;
  readonly totalCbReferenceUsdMicro: string;
  readonly totalCbReferenceIdrMicro: string;
  readonly totalNcbMarketUsdMicro: string | null;
  readonly totalNcbMarketIdrMicro: string | null;
  readonly lines: ReadonlyArray<EvaluatedCatalogLine>;
  readonly contentDigestSha256: string;
}

export function createDefaultMerchantCatalog(): ReadonlyArray<MerchantCatalogItemInput> {
  return [
    {
      sku: "SANDBOX-ID-001",
      title: "Kuningan Arabica Roast (1 kg Batch)",
      unitPriceMicroPi: "100",
      quantity: "1",
      provenanceClass: "CB",
    },
    {
      sku: "SANDBOX-ID-002",
      title: "Precision Micro-Unit Audit Voucher",
      unitPriceMicroPi: "1",
      quantity: "1",
      provenanceClass: "CB",
    },
    {
      sku: "SANDBOX-MKT-003",
      title: "Open-Market Imported Electronics Bundle",
      unitPriceMicroPi: "500000",
      quantity: "2",
      provenanceClass: "NCB",
    },
  ];
}

function parsePositiveIntegerString(raw: string, fieldName: string): bigint {
  const cleaned = raw.trim();
  if (!/^[1-9][0-9]*$/.test(cleaned)) {
    throw new OrionParityError(
      ERR_CATALOG_INVALID_ITEM,
      `Field "${fieldName}" must be a strictly positive integer string (got "${raw}").`
    );
  }
  return BigInt(cleaned);
}

export function parseMerchantCatalogCsv(
  rawCsv: string
): ReadonlyArray<MerchantCatalogItemInput> {
  const lines = rawCsv
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
  if (lines.length === 0) {
    throw new OrionParityError(ERR_CATALOG_INVALID_ITEM, "Catalog CSV is empty.");
  }

  const hasHeader = /^sku\s*,/i.test(lines[0] ?? "");
  const dataLines = hasHeader ? lines.slice(1) : lines;
  if (dataLines.length === 0) {
    throw new OrionParityError(ERR_CATALOG_INVALID_ITEM, "Catalog CSV has no data rows.");
  }

  return dataLines.map((row, idx) => {
    const cols = row.split(",").map((c) => c.trim());
    if (cols.length < 5) {
      throw new OrionParityError(
        ERR_CATALOG_INVALID_ITEM,
        `CSV row ${String(idx + 1)} requires 5 columns: sku,title,unit_price_pi,quantity,provenance_class.`
      );
    }
    const [sku, title, unitPricePi, qty, rawClass] = cols;
    const upperClass = (rawClass ?? "").toUpperCase();
    if (upperClass !== "CB" && upperClass !== "NCB") {
      throw new OrionParityError(
        ERR_CATALOG_INVALID_ITEM,
        `CSV row ${String(idx + 1)} provenance_class must be CB or NCB.`
      );
    }
    const unitPriceMicroPi = parseDecimalToMicroBigInt(unitPricePi ?? "");
    if (unitPriceMicroPi <= 0n) {
      throw new OrionParityError(
        ERR_CATALOG_INVALID_ITEM,
        `CSV row ${String(idx + 1)} unit_price_pi must be positive.`
      );
    }
    const quantity = parsePositiveIntegerString(qty ?? "", "quantity");
    return {
      sku: sku ?? `SKU-${String(idx + 1)}`,
      title: title ?? `Item ${String(idx + 1)}`,
      unitPriceMicroPi: unitPriceMicroPi.toString(10),
      quantity: quantity.toString(10),
      provenanceClass: upperClass,
    };
  });
}

export function evaluateMerchantCatalog(input: {
  readonly items: ReadonlyArray<MerchantCatalogItemInput>;
  readonly verifiedReservesUsdMicro: bigint;
  readonly circulatingCbLiabilitiesUsdMicro: bigint;
  readonly fxUsdIdrWhole?: bigint;
  readonly fxSourceLabel?: "LIVE_PUBLIC_API" | "FALLBACK_DEFAULT_RATE";
  readonly marketSpotUsdMicro?: bigint | null;
  readonly marketSpotSourceLabel?: MarketPriceSourceLabel;
  readonly sourceLabel?: CatalogSourceLabel;
  readonly aiDirectSigning?: boolean;
}): MerchantCatalogReportV12 {
  if (input.aiDirectSigning === true) {
    throw new OrionParityError(
      ERR_CATALOG_AI_SIGNING_FORBIDDEN,
      "Automated AI signing is forbidden for merchant catalog verification."
    );
  }
  if (input.items.length === 0) {
    throw new OrionParityError(
      ERR_CATALOG_INVALID_ITEM,
      "Merchant catalog must contain at least one item."
    );
  }

  const fxUsdIdr = input.fxUsdIdrWhole ?? DEFAULT_USD_IDR_RATE;
  const fxSourceLabel = input.fxSourceLabel ?? "FALLBACK_DEFAULT_RATE";
  const spotMicro =
    input.marketSpotUsdMicro !== undefined ? input.marketSpotUsdMicro : null;
  const marketSpotSourceLabel: MarketPriceSourceLabel =
    spotMicro === null
      ? "UNAVAILABLE"
      : input.marketSpotSourceLabel ?? "USER_IMPORTED_FILE";

  const reserveEval = evaluateReserveVault({
    verifiedReservesUsdMicro: input.verifiedReservesUsdMicro,
    circulatingCbLiabilitiesUsdMicro: input.circulatingCbLiabilitiesUsdMicro,
  });
  const circuitBreakerOpen =
    reserveEval.circuitBreakerState === "CIRCUIT_BREAKER_OPEN";
  const fiatCheckoutAllowed = !circuitBreakerOpen;

  let totalCbMicroPi = 0n;
  let totalNcbMicroPi = 0n;
  let totalCbReferenceUsdMicro = 0n;
  let totalCbReferenceIdrMicro = 0n;
  let totalNcbMarketUsdMicro = 0n;
  let totalNcbMarketIdrMicro = 0n;

  const lines: EvaluatedCatalogLine[] = input.items.map((item) => {
    const unitMicroPi = parsePositiveIntegerString(
      item.unitPriceMicroPi,
      `${item.sku}.unitPriceMicroPi`
    );
    const qty = parsePositiveIntegerString(item.quantity, `${item.sku}.quantity`);
    const lineMicroPi = unitMicroPi * qty;

    const cbRefUsdMicro =
      item.provenanceClass === "CB"
        ? computeUsdMicroFromMicroPi(lineMicroPi, PEG_USD_MICRO)
        : 0n;
    const cbRefIdrMicro =
      item.provenanceClass === "CB"
        ? computeIdrMicroFromUsdMicro(cbRefUsdMicro, fxUsdIdr)
        : 0n;

    const ncbMktUsdMicro =
      spotMicro !== null
        ? computeUsdMicroFromMicroPi(lineMicroPi, spotMicro)
        : null;
    const ncbMktIdrMicro =
      ncbMktUsdMicro !== null
        ? computeIdrMicroFromUsdMicro(ncbMktUsdMicro, fxUsdIdr)
        : null;

    if (item.provenanceClass === "CB") {
      totalCbMicroPi += lineMicroPi;
      totalCbReferenceUsdMicro += cbRefUsdMicro;
      totalCbReferenceIdrMicro += cbRefIdrMicro;
    } else {
      totalNcbMicroPi += lineMicroPi;
      if (ncbMktUsdMicro !== null && ncbMktIdrMicro !== null) {
        totalNcbMarketUsdMicro += ncbMktUsdMicro;
        totalNcbMarketIdrMicro += ncbMktIdrMicro;
      }
    }

    const fiatQuoteAllowed = item.provenanceClass === "CB" && fiatCheckoutAllowed;
    const checkoutStatus: EvaluatedCatalogLine["checkoutStatus"] =
      item.provenanceClass === "NCB"
        ? "NCB_NO_AUTOMATIC_PEG_CONVERSION"
        : fiatCheckoutAllowed
          ? "ALLOWED_SANDBOX_QUOTE"
          : "BLOCKED_RESERVE_DEFICIT";

    return {
      sku: item.sku.trim(),
      title: item.title.trim(),
      unitPriceMicroPi: unitMicroPi.toString(10),
      quantity: qty.toString(10),
      provenanceClass: item.provenanceClass,
      lineMicroPi: lineMicroPi.toString(10),
      cbReferenceUsdMicro: cbRefUsdMicro.toString(10),
      cbReferenceIdrMicro: cbRefIdrMicro.toString(10),
      ncbMarketUsdMicro: ncbMktUsdMicro !== null ? ncbMktUsdMicro.toString(10) : null,
      ncbMarketIdrMicro: ncbMktIdrMicro !== null ? ncbMktIdrMicro.toString(10) : null,
      ncbMarketSourceLabel: marketSpotSourceLabel,
      fiatQuoteAllowed,
      checkoutStatus,
    };
  });

  const body = {
    schema: CATALOG_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    sourceLabel: input.sourceLabel ?? "SANDBOX_DETERMINISTIC",
    fxSourceLabel,
    fxUsdIdrWhole: fxUsdIdr.toString(10),
    pegUsdMicro: PEG_USD_MICRO.toString(10),
    marketSpotUsdMicro: spotMicro !== null ? spotMicro.toString(10) : null,
    marketSpotSourceLabel,
    reserveCoverageBps: reserveEval.reserveCoverageBps.toString(10),
    minReserveBps: MIN_RESERVE_BPS.toString(10),
    circuitBreakerState: reserveEval.circuitBreakerState,
    fiatCheckoutAllowed,
    checkoutBlockCode: fiatCheckoutAllowed ? null : ERR_CATALOG_CIRCUIT_BREAKER_OPEN,
    domesticRailsDecoupled: ["BI-FAST", "QRIS"] as const,
    domesticRailStatus: fiatCheckoutAllowed
      ? ("SIMULATED_QUOTE_DECOUPLED" as const)
      : ("BLOCKED_CIRCUIT_BREAKER_OPEN" as const),
    itemCount: lines.length,
    totalCbMicroPi: totalCbMicroPi.toString(10),
    totalNcbMicroPi: totalNcbMicroPi.toString(10),
    totalCbReferenceUsdMicro: totalCbReferenceUsdMicro.toString(10),
    totalCbReferenceIdrMicro: totalCbReferenceIdrMicro.toString(10),
    totalNcbMarketUsdMicro: spotMicro !== null ? totalNcbMarketUsdMicro.toString(10) : null,
    totalNcbMarketIdrMicro: spotMicro !== null ? totalNcbMarketIdrMicro.toString(10) : null,
    lines,
  };

  const contentDigestSha256 = sha256Hex(canonicalJsonStringify(body));
  return { ...body, contentDigestSha256 };
}
