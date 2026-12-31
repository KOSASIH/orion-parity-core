/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Portable Regulatory Audit Packager (`pnpm run audit:pack`).
 * Assembles op-audit-pack/6.0 linking V1.0-V6.0 artifacts under one canonical
 * SHA-256 manifest root, validates against schemas/op-audit-pack-6.0.schema.json,
 * and proves single-byte tamper detection fails verification.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  DEFAULT_USD_IDR_RATE,
  EXECUTION_MODE,
  MICRO_SCALE,
  PEG_USD_MICRO,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import { buildLineageMerkleTree } from "../packages/zk-lineage/src/index.ts";
import { seedDefaultDualLedger } from "../packages/dual-ledger/src/index.ts";
import { serializeOmniRail } from "../packages/omni-rail/src/index.ts";
import { buildOpEnvelopeV1 } from "../packages/pq-attest/src/index.ts";
import { runChaosSuite } from "../packages/chaos-lab/src/index.ts";
import { evaluateReadinessGate } from "../packages/readiness-gate/src/index.ts";
import {
  advanceToCollectStage,
  buildSimulatedOfflineAttestation,
  prepareCeremonySession,
  sealPilotBatch,
  submitOfflineAttestation,
} from "../packages/cold-ceremony/src/index.ts";
import {
  appendProofArchiveEntry,
  createEmptyProofBundle,
} from "../packages/proof-archive/src/index.ts";
import { runConformanceSuite } from "../packages/conformance-suite/src/index.ts";
import {
  buildZkSolvencyCommitment,
  createSampleSolvencyAccounts,
} from "../packages/zk-solvency/src/index.ts";
import {
  createSampleAtomicInitialBalances,
  createSampleAtomicLegs,
  executeAtomicCrossEpochNetting,
} from "../packages/atomic-netting/src/index.ts";
import {
  createSampleWashLoopTransferGraph,
  evaluateArbitragePolicy,
} from "../packages/arbitrage-guard/src/index.ts";
import {
  buildAuditPackV6,
  verifyAuditPackV6,
} from "../packages/audit-packager/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

// 1. V1.0 op-envelope/1.0
const tree = buildLineageMerkleTree([
  {
    eventId: "PACK-EVT-01",
    rawSubjectId: "opaque-pack-01",
    originClass: "CB",
    amountMicroPi: MICRO_SCALE,
    epoch: 6,
    channelTag: "INTERNAL_MERCHANT",
  },
]);
const rail = serializeOmniRail("ISO20022_PACS_008", {
  messageId: "PACK-MSG-01",
  epoch: 6,
  timestampIso: "2026-12-31T03:45:00.000Z",
  provenanceClass: "CB",
  diodeState: "LOCKED_INTERNAL",
  amountMicroPi: MICRO_SCALE,
  pegUsdMicro: PEG_USD_MICRO,
  fxUsdIdr: DEFAULT_USD_IDR_RATE,
  reserveCoverageBps: 10_500n,
  circuitBreakerState: "CLOSED",
  zkLineageRoot: tree.root,
  debtorRef: "TREASURY",
  creditorRef: "MERCHANT",
});
const envelopeV1 = buildOpEnvelopeV1({
  epoch: 6,
  timestampIso: "2026-12-31T03:45:00.000Z",
  provenanceClass: "CB",
  diodeState: "LOCKED_INTERNAL",
  amountMicroPi: MICRO_SCALE,
  pegUsdMicro: PEG_USD_MICRO,
  fxUsdIdr: DEFAULT_USD_IDR_RATE,
  zkLineageRoot: tree.root,
  reserveCoverageBps: 10_500n,
  circuitBreakerState: "CLOSED",
  railFormat: "ISO20022_PACS_008",
  payloadDigestSha256: rail.payloadDigestSha256,
  approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"],
});

// 2. V2.0 op-readiness/2.0
const ledger = seedDefaultDualLedger();
const readinessV2 = evaluateReadinessGate({
  ledger,
  envelope: envelopeV1,
});

// 3. V3.0 op-proof-bundle/3.0
const chaosReport = runChaosSuite(20261231n);
let cer = prepareCeremonySession({
  batchId: "PACK-CER-01",
  epoch: 6,
  currentEpochFloor: 6,
  canonicalBatchPayload: envelopeV1.canonicalDigestSha256,
});
cer = advanceToCollectStage(cer).state;
for (const s of ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"]) {
  cer = submitOfflineAttestation(
    cer,
    buildSimulatedOfflineAttestation(cer, s)
  ).state;
}
const sealed = sealPilotBatch(cer);
if (!sealed.ok || !sealed.state.seal) {
  console.error("FAIL: Ceremony seal failed for audit pack.");
  process.exit(1);
}
const proofBundleV3 = appendProofArchiveEntry(createEmptyProofBundle(), {
  envelope: envelopeV1,
  chaosReport,
  readinessBundle: readinessV2,
  ceremonySeal: sealed.state.seal,
  recordedAtIso: "2026-12-31T03:45:00.000Z",
});

// 4. V4.0 op-conformance/4.0
const conformanceV4 = runConformanceSuite("EXCHANGE_DEPOSIT_GATEWAY");

// 5. V5.0 op-solvency/5.0
const solvencyRes = buildZkSolvencyCommitment({
  epoch: 6,
  timestampIso: "2026-12-31T03:45:00.000Z",
  accounts: createSampleSolvencyAccounts(),
  verifiedReservesUsdMicro: 1_320_000_000_000n,
});
if (!solvencyRes.ok || !solvencyRes.commitment) {
  console.error("FAIL: Solvency commitment failed for audit pack.");
  process.exit(1);
}

// 6. V6.0 Atomic netting & arbitrage report
const nettingRes = executeAtomicCrossEpochNetting({
  batchId: "PACK-ATM-01",
  initialBalances: createSampleAtomicInitialBalances(),
  legs: createSampleAtomicLegs(),
});
if (!nettingRes.ok) {
  console.error("FAIL: Expected sample atomic netting batch to COMMIT.");
  process.exit(1);
}
const arbReport = evaluateArbitragePolicy({
  edges: createSampleWashLoopTransferGraph(),
});

const pack = buildAuditPackV6({
  packId: "ORION-AUDIT-PACK-EPOCH-006",
  epoch: 6,
  generatedAtIso: "2026-12-31T03:45:00.000Z",
  opEnvelopeV1Sha256: envelopeV1.canonicalDigestSha256,
  opReadinessV2Sha256: readinessV2.contentDigestSha256,
  opProofBundleV3Sha256: proofBundleV3.bundleDigestSha256,
  opConformanceV4Sha256: conformanceV4.contentDigestSha256,
  opSolvencyV5Sha256: solvencyRes.commitment.contentDigestSha256,
  atomicNettingTranscript: nettingRes.transcript,
  arbitragePolicyReport: arbReport,
});

const schema = JSON.parse(
  readFileSync(
    resolve(process.cwd(), "schemas/op-audit-pack-6.0.schema.json"),
    "utf8"
  )
) as Parameters<typeof validateAgainstSchema>[1];
const schemaErrors = validateAgainstSchema(pack, schema);
if (schemaErrors.length > 0) {
  console.error("FAIL: op-audit-pack/6.0 schema validation failed:", schemaErrors);
  process.exit(1);
}

const verification = verifyAuditPackV6(pack);
if (!verification.valid) {
  console.error("FAIL: Audit pack verification failed:", verification.errors);
  process.exit(1);
}

// Tamper check: flip one character inside packId
const tampered = { ...pack, packId: "ORION-AUDIT-PACK-EPOCH-007" };
const tamperedCheck = verifyAuditPackV6(tampered);
if (tamperedCheck.valid) {
  console.error("FAIL: Tampered audit pack unexpectedly passed verification.");
  process.exit(1);
}

console.log("================================================================================");
console.log(` ORION-PARITY Portable Regulatory Audit Pack (op-audit-pack/6.0) | ${EXECUTION_MODE}`);
console.log(` Pack ID          : ${pack.packId} | AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)}`);
console.log(` Manifest Root    : ${pack.manifestRootSha256}`);
console.log("================================================================================");
console.log(`Schema Valid             : true`);
console.log(`Manifest Digest Match    : ${String(verification.manifestDigestMatches)}`);
console.log(`Jurisdiction Separated   : ${String(verification.jurisdictionSeparated)} (${pack.jurisdictionSeparation.domesticRails.join(", ")})`);
console.log(`Single-Char Tamper Guard : DETECTED (valid=${String(tamperedCheck.valid)})`);
console.log(`Linked Artifacts         : V1, V2, V3, V4, V5, V6 Atomic Netting, V6 Arbitrage Policy`);

if (process.argv.includes("--json")) {
  console.log("\n" + prettyJsonStringify(pack));
}

console.log("\nOverall: AUDIT PACK (op-audit-pack/6.0) VERIFIED");
