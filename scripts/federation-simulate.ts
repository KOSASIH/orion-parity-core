/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Federated Cross-Venue Clearing & Multi-Jurisdiction Router Simulator (`pnpm run federation:simulate`).
 */

import {
  AI_DIRECT_SIGNING,
  DEFAULT_USD_IDR_RATE,
  EXECUTION_MODE,
  formatMicroPi,
  PEG_USD_MICRO,
} from "../packages/shared/src/index.ts";
import {
  computeFederationNetting,
  createSampleFederationLegs,
  DEFAULT_FEDERATION_VENUES,
  verifyRelayPreservesTaint,
} from "../packages/federation-mesh/src/index.ts";
import { routeJurisdictionSettlement } from "../packages/jurisdiction-router/src/index.ts";

console.log("================================================================================");
console.log(` ORION-PARITY Federation Mesh & Router Simulator (V4.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)}`);
console.log("================================================================================");

const legs = createSampleFederationLegs();
const result = computeFederationNetting({
  epoch: 4,
  venues: DEFAULT_FEDERATION_VENUES,
  legs,
});

if (!result.ok || !result.checkpoint) {
  console.error("FAIL: Federation netting failed:", result.error);
  process.exit(1);
}

const cp = result.checkpoint;
console.log(`Epoch ${cp.epoch} State Root: ${cp.stateRootSha256}`);
console.log(
  `Conservation Check: CB sum = ${cp.cbNetSumMicroPi} μPI | NCB sum = ${cp.ncbNetSumMicroPi} μPI | Exact Zero = ${String(cp.conservationExactZero)}`
);

if (!cp.conservationExactZero) {
  console.error("FAIL: Multilateral netting violated 0n conservation.");
  process.exit(1);
}

console.log("\nVenue Net Positions (isolated CB / NCB books):");
for (const pos of cp.venuePositions) {
  console.log(
    `  - ${pos.venueId.padEnd(20)} | CB: ${formatMicroPi(BigInt(pos.cbNetMicroPi)).padStart(14)} | NCB: ${formatMicroPi(BigInt(pos.ncbNetMicroPi)).padStart(14)} | Taint in/out: ${pos.inboundTaintedCount}/${pos.outboundTaintedCount}`
  );
}

console.log("\nBilateral Obligations:");
for (const ob of cp.bilateralObligations) {
  console.log(
    `  - [${ob.book}] ${ob.debtorVenueId} -> ${ob.creditorVenueId}: ${formatMicroPi(BigInt(ob.netAmountMicroPi))}`
  );
}

// Verify taint stripping guard
const taintedLeg = cp.resolvedLegs.find((l) => l.resolvedDiodeState === "TAINTED_EXCHANGE");
if (!taintedLeg) {
  console.error("FAIL: Expected at least one TAINTED_EXCHANGE leg in sample mesh.");
  process.exit(1);
}
const stripAttempt = verifyRelayPreservesTaint(taintedLeg, {
  legId: "STRIP-CHECK-01",
  fromVenueId: "VENUE-CEX-B",
  toVenueId: "VENUE-MERCHANT-HUB",
  originClass: "CB",
  originDiodeState: "LOCKED_INTERNAL",
  amountMicroPi: 1_000n,
});
console.log(
  `\nRelay Taint-Strip Guard: ok=${String(stripAttempt.ok)} (${stripAttempt.error?.code ?? "NONE"})`
);
if (stripAttempt.ok) {
  console.error("FAIL: Relay taint-strip attempt was not blocked.");
  process.exit(1);
}

// Verify fork detection guard
const forkAttempt = computeFederationNetting({
  epoch: 4,
  venues: DEFAULT_FEDERATION_VENUES,
  legs,
  peerCheckpointRoots: {
    "VENUE-MERCHANT-HUB": "a".repeat(64),
    "VENUE-CEX-A": "b".repeat(64),
  },
});
console.log(
  `Fork Detection Guard   : ok=${String(forkAttempt.ok)} (${forkAttempt.error?.code ?? "NONE"})`
);
if (forkAttempt.ok) {
  console.error("FAIL: Federation fork was not detected.");
  process.exit(1);
}

// Route sample legs across GLOBAL_ISO (USD) and ID_DOMESTIC (IDR)
const routes = [
  { jurisdiction: "GLOBAL_ISO" as const, routeFormat: "ISO20022_PACS_008" as const },
  { jurisdiction: "GLOBAL_ISO" as const, routeFormat: "ISO20022_CAMT_053" as const },
  { jurisdiction: "SG_CUSTODY" as const, routeFormat: "ISO20022_CAMT_054" as const },
  { jurisdiction: "GLOBAL_ISO" as const, routeFormat: "EXCHANGE_PROVENANCE_WEBHOOK" as const },
  { jurisdiction: "ID_DOMESTIC" as const, routeFormat: "BI_FAST_SANDBOX" as const },
  { jurisdiction: "ID_DOMESTIC" as const, routeFormat: "QRIS_SANDBOX" as const },
];

console.log("\nJurisdiction Router Dispatch Checks:");
for (const r of routes) {
  const routed = routeJurisdictionSettlement({
    batchId: `FED-ROUTE-${r.routeFormat}`,
    epoch: 4,
    timestampIso: "2026-12-31T02:45:00.000Z",
    jurisdiction: r.jurisdiction,
    routeFormat: r.routeFormat,
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
    amountMicroPi: 1_000_000n,
    pegUsdMicro: PEG_USD_MICRO,
    fxUsdIdr: DEFAULT_USD_IDR_RATE,
    reserveCoverageBps: 10_500n,
    circuitBreakerState: "CLOSED",
    zkLineageRoot: cp.stateRootSha256,
    debtorRef: "VENUE-MERCHANT-HUB",
    creditorRef: "VENUE-CUSTODIAN-01",
    railSeparated: true,
  });
  if (!routed.ok || !routed.envelope) {
    console.error(`FAIL: Route ${r.routeFormat} failed:`, routed.error);
    process.exit(1);
  }
  console.log(
    `  - [OK] ${r.jurisdiction.padEnd(11)} / ${r.routeFormat.padEnd(28)} digest=${routed.envelope.payloadDigestSha256.slice(0, 16)}...`
  );
}

// Verify ERR_JURISDICTION_RAIL_MIX rejection
const mixedRail = routeJurisdictionSettlement({
  batchId: "FED-MIX-TEST",
  epoch: 4,
  timestampIso: "2026-12-31T02:45:00.000Z",
  jurisdiction: "ID_DOMESTIC",
  routeFormat: "BI_FAST_SANDBOX",
  provenanceClass: "CB",
  diodeState: "LOCKED_INTERNAL",
  amountMicroPi: 1_000_000n,
  pegUsdMicro: PEG_USD_MICRO,
  fxUsdIdr: DEFAULT_USD_IDR_RATE,
  reserveCoverageBps: 10_500n,
  circuitBreakerState: "CLOSED",
  zkLineageRoot: cp.stateRootSha256,
  debtorRef: "VENUE-MERCHANT-HUB",
  creditorRef: "VENUE-CUSTODIAN-01",
  railSeparated: false,
  cryptoValuationConflatedWithFiat: true,
});
console.log(
  `Rail-Mix Guard         : ok=${String(mixedRail.ok)} (${mixedRail.error?.code ?? "NONE"})`
);
if (mixedRail.ok) {
  console.error("FAIL: Conflated crypto/fiat payload was not rejected.");
  process.exit(1);
}

console.log("\nOverall: FEDERATION & ROUTER SIMULATION PASSED");
