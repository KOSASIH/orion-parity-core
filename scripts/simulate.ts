/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Sandbox Simulator for ORION-PARITY / SDCS-Ω.
 * Usage:
 *   pnpm run sandbox:simulate -- --amount-micro-pi=1000000 --transition=CB_TO_NCB --currency=IDR
 */

import {
  AI_DIRECT_SIGNING,
  computeIdrMicroFromUsdMicro,
  computeUsdMicroFromMicroPi,
  type CurrencyDisplay,
  DEFAULT_USD_IDR_RATE,
  EXECUTION_MODE,
  formatBpsPercent,
  formatMicroIdr,
  formatMicroPi,
  formatMicroUsd,
  MAINTAINER_ATTRIBUTION,
  MICRO_SCALE,
  MIN_RESERVE_BPS,
  parseUnsignedBigInt,
  PEG_USD_MICRO,
  type RailFormat,
  SYSTEM_DISCLAIMER,
} from "../packages/shared/src/index.ts";
import {
  buildLineageMerkleTree,
  generateLineageProof,
  verifyLineageProof,
} from "../packages/zk-lineage/src/index.ts";
import {
  createDiodeToken,
  evaluateDiodeHop,
} from "../packages/parity-diode/src/index.ts";
import {
  computeBookTrialBalance,
  postJournalEntry,
  seedDefaultDualLedger,
  verifyDualLedgerIntegrity,
} from "../packages/dual-ledger/src/index.ts";
import {
  evaluateReserveVault,
  guardFiatPayoutEnvelope,
} from "../packages/reserve-vault/src/index.ts";
import { serializeOmniRail } from "../packages/omni-rail/src/index.ts";
import {
  buildOpEnvelopeV1,
  verifyOpEnvelopeReadOnly,
} from "../packages/pq-attest/src/index.ts";

function parseArgs(argv: ReadonlyArray<string>): Map<string, string> {
  const map = new Map<string, string>();
  for (const arg of argv) {
    if (!arg.startsWith("--")) continue;
    const eqIdx = arg.indexOf("=");
    if (eqIdx === -1) {
      map.set(arg.slice(2), "true");
    } else {
      map.set(arg.slice(2, eqIdx), arg.slice(eqIdx + 1));
    }
  }
  return map;
}

const args = parseArgs(process.argv.slice(2));
const amountMicroPi = parseUnsignedBigInt(
  args.get("amount-micro-pi") ?? "1000000",
  "amount-micro-pi"
);
const transition = (args.get("transition") ?? "CB_TO_NCB").toUpperCase();
const currencyRaw = (args.get("currency") ?? "IDR").toUpperCase();
const currency: CurrencyDisplay = currencyRaw === "USD" ? "USD" : "IDR";
const reserveRatioBpsInput = parseUnsignedBigInt(
  args.get("reserve-bps") ?? "10450",
  "reserve-bps"
);

const banner = [
  "================================================================================",
  ` ORION-PARITY / SDCS-Ω  |  EXECUTION_MODE: ${EXECUTION_MODE}`,
  ` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)}  |  MICRO_SCALE: ${MICRO_SCALE.toString(10)}  |  MIN_RESERVE_BPS: ${MIN_RESERVE_BPS.toString(10)}`,
  ` Maintainer: ${MAINTAINER_ATTRIBUTION}`,
  "--------------------------------------------------------------------------------",
  ` ${SYSTEM_DISCLAIMER}`,
  "================================================================================",
].join("\n");

console.log(banner);

const usdMicro = computeUsdMicroFromMicroPi(amountMicroPi, PEG_USD_MICRO);
const idrMicro = computeIdrMicroFromUsdMicro(usdMicro, DEFAULT_USD_IDR_RATE);

// 1. ZK-MLN Provenance
const tree = buildLineageMerkleTree([
  {
    eventId: "EVT-SIM-001",
    rawSubjectId: "pii-opaque-user-001",
    originClass: transition === "NCB_TO_CB" ? "NCB" : "CB",
    amountMicroPi,
    epoch: 3,
    channelTag: transition === "NCB_TO_CB" ? "EXTERNAL_CEX_DEPOSIT" : "INTERNAL_MERCHANT",
  },
  {
    eventId: "EVT-SIM-002",
    rawSubjectId: "pii-opaque-user-002",
    originClass: "CB",
    amountMicroPi: 250_000n,
    epoch: 3,
    channelTag: "INTERNAL_MERCHANT",
  },
]);
const proof = generateLineageProof(tree, 0);
const lineageCheck = verifyLineageProof(proof, tree.root);

// 2. Parity Diode
const initialClass = transition === "NCB_TO_CB" ? "NCB" : "CB";
const diodeToken = createDiodeToken("SIM-TOK-001", initialClass, amountMicroPi);
const diodeOutcome =
  transition === "CB_TO_CB"
    ? evaluateDiodeHop(diodeToken, "INTERNAL_MERCHANT", "CB")
    : transition === "NCB_TO_CB"
      ? evaluateDiodeHop(diodeToken, "ATTEMPT_PROMOTION_CB", "CB")
      : evaluateDiodeHop(diodeToken, "EXTERNAL_EXCHANGE", "NCB");

// 3. Dual Ledger
let ledger = seedDefaultDualLedger();
if (diodeOutcome.allowed && amountMicroPi > 0n) {
  const book = diodeOutcome.token.provenanceClass;
  ledger = postJournalEntry(ledger, {
    book,
    epoch: 3,
    memo: `CLI simulation (${transition})`,
    lines: [
      {
        accountCode: book === "CB" ? "CB:MERCHANT_CLEARING" : "NCB:EXCHANGE_ESCROW",
        book,
        side: "DEBIT",
        amountMicroPi,
      },
      {
        accountCode: book === "CB" ? "CB:SETTLED_COMMERCE" : "NCB:QUARANTINE_OUT",
        book,
        side: "CREDIT",
        amountMicroPi,
      },
    ],
  });
}
const ledgerIntegrity = verifyDualLedgerIntegrity(ledger);
const cbBal = computeBookTrialBalance(ledger, "CB");
const ncbBal = computeBookTrialBalance(ledger, "NCB");

// 4. Reserve Vault
const liabilitiesUsdMicro = usdMicro > 0n ? usdMicro : 1_000_000n;
const verifiedReservesUsdMicro =
  (liabilitiesUsdMicro * reserveRatioBpsInput) / 10_000n;
const reserveEval = evaluateReserveVault({
  verifiedReservesUsdMicro,
  circulatingCbLiabilitiesUsdMicro: liabilitiesUsdMicro,
});
const payoutGate = guardFiatPayoutEnvelope(
  reserveEval,
  currency,
  currency === "IDR" ? idrMicro : usdMicro
);

// 5. Omni-Rail Serialization
const targetRail: RailFormat =
  transition === "CB_TO_NCB"
    ? "EXCHANGE_PROVENANCE_TAG"
    : currency === "IDR"
      ? "BI_FAST_SANDBOX"
      : "ISO20022_PACS_008";

const railPayload = serializeOmniRail(
  targetRail,
  {
    messageId: "ORION-CLI-003",
    epoch: 3,
    timestampIso: "2026-12-31T02:23:06.000Z",
    provenanceClass: diodeOutcome.token.provenanceClass,
    diodeState: diodeOutcome.token.diodeState,
    amountMicroPi,
    pegUsdMicro: PEG_USD_MICRO,
    fxUsdIdr: DEFAULT_USD_IDR_RATE,
    reserveCoverageBps: reserveEval.reserveCoverageBps,
    circuitBreakerState: reserveEval.circuitBreakerState,
    zkLineageRoot: tree.root,
    debtorRef: "SANDBOX-DEBTOR-01",
    creditorRef: "SANDBOX-CREDITOR-01",
  },
  { enforceReserveGate: false }
);

// 6. Hybrid Attestation Envelope (op-envelope/1.0)
const envelope = buildOpEnvelopeV1({
  epoch: 3,
  timestampIso: "2026-12-31T02:23:06.000Z",
  provenanceClass: diodeOutcome.token.provenanceClass,
  diodeState: diodeOutcome.token.diodeState,
  amountMicroPi,
  pegUsdMicro: PEG_USD_IDR_FIX(),
  fxUsdIdr: DEFAULT_USD_IDR_RATE,
  zkLineageRoot: tree.root,
  reserveCoverageBps: reserveEval.reserveCoverageBps,
  circuitBreakerState: reserveEval.circuitBreakerState,
  railFormat: targetRail,
  payloadDigestSha256: railPayload.payloadDigestSha256,
  approvedSignerIds: [
    "HSM-01-TREASURY",
    "HSM-02-CLEARING",
    "HSM-03-COMPLIANCE",
  ],
});

function PEG_USD_IDR_FIX(): bigint {
  return PEG_USD_MICRO;
}

const auditorCheck = verifyOpEnvelopeReadOnly(envelope);

console.log(`\n[1] Valuation & FX (Pure BigInt)`);
console.log(`    Input Amount     : ${amountMicroPi.toString(10)} micro-PI (${formatMicroPi(amountMicroPi)})`);
console.log(`    Simulated Peg    : ${PEG_USD_MICRO.toString(10)} micro-USD/PI (${formatMicroUsd(PEG_USD_MICRO, 2)})`);
console.log(`    USD Valuation    : ${usdMicro.toString(10)} micro-USD (${formatMicroUsd(usdMicro)})`);
console.log(`    IDR Valuation    : ${idrMicro.toString(10)} micro-IDR (${formatMicroIdr(idrMicro)}) [1 USD = Rp${DEFAULT_USD_IDR_RATE.toString(10)}]`);

console.log(`\n[2] ZK-MLN Lineage`);
console.log(`    Merkle Root      : ${tree.root}`);
console.log(`    Proof Valid      : ${String(lineageCheck.valid)}`);

console.log(`\n[3] One-Way Parity Diode (${transition})`);
console.log(`    Allowed          : ${String(diodeOutcome.allowed)}`);
console.log(`    Result State     : ${diodeOutcome.token.provenanceClass} / ${diodeOutcome.token.diodeState}`);
if (diodeOutcome.error) {
  console.log(`    Error Code       : ${diodeOutcome.error.code}`);
}

console.log(`\n[4] Dual-Book Ledger`);
console.log(`    CB Balanced      : ${String(cbBal.balanced)} (Dr=${cbBal.totalDebitsMicroPi.toString(10)}, Cr=${cbBal.totalCreditsMicroPi.toString(10)})`);
console.log(`    NCB Balanced     : ${String(ncbBal.balanced)} (Dr=${ncbBal.totalDebitsMicroPi.toString(10)}, Cr=${ncbBal.totalCreditsMicroPi.toString(10)})`);
console.log(`    Hash Chain Valid : ${String(ledgerIntegrity.chainValid)}`);

console.log(`\n[5] Reserve Vault & Circuit Breaker`);
console.log(`    Coverage         : ${reserveEval.reserveCoverageBps.toString(10)} bps (${formatBpsPercent(reserveEval.reserveCoverageBps)})`);
console.log(`    Breaker State    : ${reserveEval.circuitBreakerState}`);
console.log(`    ${currency} Payout Gate  : ${payoutGate.allowed ? "PERMITTED" : `BLOCKED (${payoutGate.error?.code ?? "ERR"})`}`);

console.log(`\n[6] Omni-Rail Payload (${targetRail})`);
console.log(railPayload.payload);

console.log(`\n[7] op-envelope/1.0 Attestation (aiDirectSigning=${String(envelope.quorum.aiDirectSigning)})`);
console.log(`    Quorum           : ${envelope.quorum.approvedCount}/${envelope.quorum.totalSigners} (satisfied=${String(envelope.quorum.quorumSatisfied)})`);
console.log(`    Auditor Valid    : ${String(auditorCheck.valid)}`);
console.log(`    Canonical Digest : ${envelope.canonicalDigestSha256}`);
