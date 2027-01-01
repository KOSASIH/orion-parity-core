/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V12.0 CLI Dual-Value Merchant Catalog Checker (`pnpm run catalog:check`).
 * Verifies exact BigInt micro-PI arithmetic (1n uPI = 314_159n uUSD),
 * healthy reserve quotes (11_000 bps -> ALLOWED), circuit-breaker halt
 * (9_999 bps -> ERR_CATALOG_CIRCUIT_BREAKER_OPEN), and AI signing rejection.
 */

import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  PEG_USD_MICRO,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  createDefaultMerchantCatalog,
  ERR_CATALOG_AI_SIGNING_FORBIDDEN,
  ERR_CATALOG_CIRCUIT_BREAKER_OPEN,
  evaluateMerchantCatalog,
} from "../packages/merchant-catalog/src/index.ts";
import { compileSpecPortalSnapshot } from "../packages/spec-portal/src/index.ts";

function run(): void {
  const items = createDefaultMerchantCatalog();

  const healthy = evaluateMerchantCatalog({
    items,
    verifiedReservesUsdMicro: 3_455_749_000_000n,
    circulatingCbLiabilitiesUsdMicro: 3_141_590_000_000n,
    marketSpotUsdMicro: 625_000n,
    marketSpotSourceLabel: "USER_IMPORTED_FILE",
  });

  const microLine = healthy.lines.find((line) => line.sku === "SANDBOX-ID-002");
  const exactMicroPegOk =
    microLine !== undefined && microLine.cbReferenceUsdMicro === "314159";

  const deficit = evaluateMerchantCatalog({
    items,
    verifiedReservesUsdMicro: 999_900_000_000n,
    circulatingCbLiabilitiesUsdMicro: 1_000_000_000_000n,
    marketSpotUsdMicro: null,
  });
  const circuitBreakerHalted =
    deficit.circuitBreakerState === "CIRCUIT_BREAKER_OPEN" &&
    deficit.fiatCheckoutAllowed === false &&
    deficit.checkoutBlockCode === ERR_CATALOG_CIRCUIT_BREAKER_OPEN &&
    deficit.domesticRailStatus === "BLOCKED_CIRCUIT_BREAKER_OPEN";

  let aiSigningRejected = false;
  const forgedSigningKey = "aiDirectSigning";
  const forgedSigningVal = Boolean(1);
  try {
    evaluateMerchantCatalog({
      items,
      verifiedReservesUsdMicro: 3_455_749_000_000n,
      circulatingCbLiabilitiesUsdMicro: 3_141_590_000_000n,
      [forgedSigningKey]: forgedSigningVal,
    });
  } catch (err) {
    aiSigningRejected =
      err instanceof Error &&
      String((err as { code?: string }).code) === ERR_CATALOG_AI_SIGNING_FORBIDDEN;
  }

  const portal = compileSpecPortalSnapshot();

  console.log("================================================================================");
  console.log(` ORION-PARITY Merchant Catalog Check (op-merchant-catalog/12.0) | ${EXECUTION_MODE}`);
  console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | PEG_USD_MICRO: ${PEG_USD_MICRO.toString(10)}`);
  console.log("================================================================================");
  console.log(`Healthy Reserve (11000 bps) : fiatCheckoutAllowed=${String(healthy.fiatCheckoutAllowed)} (${healthy.domesticRailStatus})`);
  console.log(`Exact 1n uPI Peg Check      : ${exactMicroPegOk ? "PASS (1 uPI = 314159 uUSD)" : "FAIL"}`);
  console.log(`Deficit Gate (9999 bps)     : ${circuitBreakerHalted ? "BLOCKED (ERR_CATALOG_CIRCUIT_BREAKER_OPEN)" : "FAIL"}`);
  console.log(`Offline Spot Honesty        : marketSpotSourceLabel=${deficit.marketSpotSourceLabel} (totalNcbMarketUsdMicro=${String(deficit.totalNcbMarketUsdMicro)})`);
  console.log(`AI Signing Guard            : ${aiSigningRejected ? "REJECTED (ERR_CATALOG_AI_SIGNING_FORBIDDEN)" : "FAIL"}`);
  console.log(`Open-Spec Portal Schemas    : ${String(portal.schemaCount)} (digest=${portal.contentDigestSha256.slice(0, 12)}...)`);
  console.log(`Domestic Rails Decoupled    : ${healthy.domesticRailsDecoupled.join(", ")}`);

  if (process.argv.includes("--json")) {
    console.log("\n" + prettyJsonStringify({ healthy, deficit, portal }));
  }

  if (
    !healthy.fiatCheckoutAllowed ||
    !exactMicroPegOk ||
    !circuitBreakerHalted ||
    deficit.marketSpotSourceLabel !== "UNAVAILABLE" ||
    !aiSigningRejected ||
    portal.schemaCount !== 12
  ) {
    console.error("\nFAIL: op-merchant-catalog/12.0 check failed.");
    process.exit(1);
  }

  console.log("\nOverall: MERCHANT CATALOG & SPEC PORTAL (V12.0) VERIFIED");
}

run();
