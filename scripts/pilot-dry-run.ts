/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Pilot Dry-Run (`pnpm run pilot:dry-run`).
 * Simulates a capped merchant pilot epoch including:
 *   - Allowed internal CB barter clearing
 *   - Allowed reserve-backed decoupled QRIS IDR payout
 *   - Blocked cap breach (ERR_PILOT_CAP_EXCEEDED)
 *   - Blocked unseparated rail (ERR_RAIL_SEPARATION_REQUIRED)
 *   - Blocked reserve shortfall (ERR_CIRCUIT_BREAKER_OPEN)
 *   - Air-gapped 3-of-5 ceremony seal
 */

import {
  AI_DIRECT_SIGNING,
  DEFAULT_USD_IDR_RATE,
  EXECUTION_MODE,
  formatMicroIdr,
  formatMicroPi,
  MICRO_SCALE,
  MIN_RESERVE_BPS,
  PEG_USD_MICRO,
} from "../packages/shared/src/index.ts";
import {
  createDefaultMerchantCapConfig,
  createInitialMerchantPilotState,
  processPilotSettlement,
} from "../packages/pilot-cap/src/index.ts";
import {
  advanceToCollectStage,
  buildSimulatedOfflineAttestation,
  prepareCeremonySession,
  sealPilotBatch,
  submitOfflineAttestation,
  verifyQuorumAndEpoch,
} from "../packages/cold-ceremony/src/index.ts";

console.log("================================================================================");
console.log(` ORION-PARITY Pilot Dry-Run (V3.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | MIN_RESERVE_BPS: ${MIN_RESERVE_BPS.toString(10)}`);
console.log("================================================================================");

const config = createDefaultMerchantCapConfig();
let state = createInitialMerchantPilotState(config.merchantId, 10);

const healthyReserves = 10_500n * MICRO_SCALE;
const liabilities = 10_000n * MICRO_SCALE;

// 1. Allowed internal CB barter
const tx1 = processPilotSettlement(config, state, {
  requestId: "DRY-001",
  epoch: 10,
  amountMicroPi: 1_000_000n,
  provenanceClass: "CB",
  settlementMode: "INTERNAL_CB_BARTER",
  railFormat: "ISO20022_CAMT_053",
  railSeparated: true,
  verifiedReservesUsdMicro: healthyReserves,
  circulatingCbLiabilitiesUsdMicro: liabilities,
  fxUsdIdr: DEFAULT_USD_IDR_RATE,
  nowUnixSec: 1_700_000_000n,
});
state = tx1.state;
console.log(`[1] CB Barter 1.000000 PI        : ${tx1.allowed ? "ALLOWED" : "BLOCKED"} (${tx1.receipt?.receiptId ?? tx1.error?.code})`);

// 2. Allowed decoupled QRIS IDR payout after cooldown
const tx2 = processPilotSettlement(config, state, {
  requestId: "DRY-002",
  epoch: 10,
  amountMicroPi: 500_000n,
  provenanceClass: "CB",
  settlementMode: "FIAT_PAYOUT_IDR",
  railFormat: "QRIS_SANDBOX",
  railSeparated: true,
  verifiedReservesUsdMicro: healthyReserves,
  circulatingCbLiabilitiesUsdMicro: liabilities,
  fxUsdIdr: DEFAULT_USD_IDR_RATE,
  nowUnixSec: 1_700_000_120n,
});
state = tx2.state;
console.log(`[2] Decoupled QRIS IDR Payout    : ${tx2.allowed ? "ALLOWED" : "BLOCKED"} (${tx2.receipt ? formatMicroIdr(BigInt(tx2.receipt.valuationIdrMicro)) : tx2.error?.code})`);

// 3. Blocked unseparated rail payload
const tx3 = processPilotSettlement(config, state, {
  requestId: "DRY-003",
  epoch: 10,
  amountMicroPi: 100_000n,
  provenanceClass: "CB",
  settlementMode: "FIAT_PAYOUT_IDR",
  railFormat: "BI_FAST_SANDBOX",
  railSeparated: false,
  verifiedReservesUsdMicro: healthyReserves,
  circulatingCbLiabilitiesUsdMicro: liabilities,
  nowUnixSec: 1_700_000_240n,
});
console.log(`[3] Unseparated BI-FAST Payload  : ${tx3.allowed ? "ALLOWED" : "BLOCKED"} (${tx3.error?.code})`);

// 4. Blocked per-tx cap overflow
const tx4 = processPilotSettlement(config, state, {
  requestId: "DRY-004",
  epoch: 10,
  amountMicroPi: 1_500_000n,
  provenanceClass: "CB",
  settlementMode: "INTERNAL_CB_BARTER",
  railFormat: "ISO20022_CAMT_053",
  railSeparated: true,
  verifiedReservesUsdMicro: healthyReserves,
  circulatingCbLiabilitiesUsdMicro: liabilities,
  nowUnixSec: 1_700_000_360n,
});
console.log(`[4] Over-Cap 1.500000 PI Tx      : ${tx4.allowed ? "ALLOWED" : "BLOCKED"} (${tx4.error?.code})`);

// 5. Blocked reserve cliff (9_999n bps)
const tx5 = processPilotSettlement(config, state, {
  requestId: "DRY-005",
  epoch: 10,
  amountMicroPi: 250_000n,
  provenanceClass: "CB",
  settlementMode: "FIAT_PAYOUT_USD",
  railFormat: "ISO20022_PACS_008",
  railSeparated: true,
  verifiedReservesUsdMicro: 9_999n * MICRO_SCALE,
  circulatingCbLiabilitiesUsdMicro: liabilities,
  nowUnixSec: 1_700_000_480n,
});
console.log(`[5] 9,999 bps USD Payout         : ${tx5.allowed ? "ALLOWED" : "BLOCKED"} (${tx5.error?.code})`);

// 6. Air-gapped 3-of-5 batch ceremony
let session = prepareCeremonySession({
  batchId: "PILOT-BATCH-010",
  epoch: 10,
  currentEpochFloor: 10,
  canonicalBatchPayload: state.receipts.map((r) => r.receiptDigestSha256).join("|"),
});
session = advanceToCollectStage(session).state;
for (const signerId of ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"]) {
  const att = buildSimulatedOfflineAttestation(session, signerId);
  session = submitOfflineAttestation(session, att).state;
}
const ver = verifyQuorumAndEpoch(session);
const sealed = sealPilotBatch(ver.state);

console.log(
  `\nSummary: Settled=${formatMicroPi(state.merchantDailyUsedMicroPi)} / DailyCap=${formatMicroPi(config.dailyCapMicroPi)} | Peg=${PEG_USD_MICRO.toString(10)} μUSD/PI`
);
console.log(
  `Ceremony: ${sealed.state.stage} | Seal=${sealed.state.seal?.sealDigestSha256.slice(0, 20) ?? "NONE"}...`
);

if (!tx1.allowed || !tx2.allowed || tx3.allowed || tx4.allowed || tx5.allowed || !sealed.ok) {
  process.exit(1);
}
