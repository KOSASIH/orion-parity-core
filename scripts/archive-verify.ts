/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Proof Archive Verifier (`pnpm run archive:verify`).
 * Builds or loads an op-proof-bundle/3.0 JSON file, validates it against
 * schemas/op-proof-bundle-3.0.schema.json (Draft 2020-12), and verifies every
 * SHA-256 hash link, BigInt decimal string, and quorum seal offline.
 * Exits with code 1 on any failure.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  DEFAULT_USD_IDR_RATE,
  EXECUTION_MODE,
  MICRO_SCALE,
  PEG_USD_MICRO,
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
  type ProofBundleV3,
  verifyProofBundleOffline,
} from "../packages/proof-archive/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

function buildReferenceBundle(): ProofBundleV3 {
  const ledger = seedDefaultDualLedger();
  const tree = buildLineageMerkleTree([
    {
      eventId: "ARC-EVT-1",
      rawSubjectId: "opaque-arc-1",
      originClass: "CB",
      amountMicroPi: MICRO_SCALE,
      epoch: 10,
      channelTag: "INTERNAL_MERCHANT",
    },
  ]);

  let bundle = createEmptyProofBundle();
  for (const epoch of [10, 11]) {
    const rail = serializeOmniRail("ISO20022_PACS_008", {
      messageId: `ARC-MSG-${epoch}`,
      epoch,
      timestampIso: "2026-12-31T02:39:00.000Z",
      provenanceClass: "CB",
      diodeState: "LOCKED_INTERNAL",
      amountMicroPi: MICRO_SCALE,
      pegUsdMicro: PEG_USD_MICRO,
      fxUsdIdr: DEFAULT_USD_IDR_RATE,
      reserveCoverageBps: 10_500n,
      circuitBreakerState: "CLOSED",
      zkLineageRoot: tree.root,
      debtorRef: "TREASURY",
      creditorRef: "PILOT-MERCHANT",
    });
    const env = buildOpEnvelopeV1({
      epoch,
      timestampIso: "2026-12-31T02:39:00.000Z",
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
    const chaos = runChaosSuite(BigInt(epoch) + 20261231n);
    const readiness = evaluateReadinessGate({ ledger, envelope: env });

    let ceremony = prepareCeremonySession({
      batchId: `ARC-BATCH-${epoch}`,
      epoch,
      currentEpochFloor: 10,
      canonicalBatchPayload: env.canonicalDigestSha256,
    });
    ceremony = advanceToCollectStage(ceremony).state;
    for (const s of ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"]) {
      ceremony = submitOfflineAttestation(
        ceremony,
        buildSimulatedOfflineAttestation(ceremony, s)
      ).state;
    }
    const sealed = sealPilotBatch(ceremony);
    if (!sealed.state.seal) {
      throw new Error("Failed to seal reference ceremony batch");
    }

    bundle = appendProofArchiveEntry(bundle, {
      envelope: env,
      chaosReport: chaos,
      readinessBundle: readiness,
      ceremonySeal: sealed.state.seal,
    });
  }
  return bundle;
}

const fileArg = process.argv.slice(2).find((a) => !a.startsWith("--"));
const bundle: ProofBundleV3 = fileArg
  ? (JSON.parse(readFileSync(resolve(process.cwd(), fileArg), "utf8")) as ProofBundleV3)
  : buildReferenceBundle();

const schemaPath = resolve(process.cwd(), "schemas/op-proof-bundle-3.0.schema.json");
const schema = JSON.parse(readFileSync(schemaPath, "utf8")) as Parameters<
  typeof validateAgainstSchema
>[1];
const schemaErrors = validateAgainstSchema(bundle, schema);
const verifyRes = verifyProofBundleOffline(bundle);

console.log("================================================================================");
console.log(` ORION-PARITY Proof Archive Verifier (op-proof-bundle/3.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Entries: ${verifyRes.entryCount}`);
console.log(` Head Hash: ${bundle.headHashSha256}`);
console.log("================================================================================");
console.log(`Schema Valid           : ${String(schemaErrors.length === 0)}`);
console.log(`Hash Chain Valid       : ${String(verifyRes.hashChainValid)}`);
console.log(`Envelopes Valid        : ${String(verifyRes.envelopesValid)}`);
console.log(`Quorum Seals Valid     : ${String(verifyRes.quorumSealsValid)}`);
console.log(`Bundle Digest Valid    : ${String(verifyRes.bundleDigestValid)}`);
console.log(`AI Signing Locked False: ${String(verifyRes.aiSigningLockedFalse)}`);

if (schemaErrors.length > 0 || !verifyRes.valid) {
  console.error("\nFAIL: Proof archive verification failed:");
  for (const e of [...schemaErrors, ...verifyRes.errors]) console.error(`  - ${e}`);
  process.exit(1);
}

console.log("\nOK: op-proof-bundle/3.0 verified offline with intact SHA-256 hash chain.");
