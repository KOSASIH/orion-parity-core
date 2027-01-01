/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V13.0 CLI Crypto-Agile PQ Envelope Migrator (`pnpm run pq:migrate`).
 * Upgrades an op-passport/12.0 digest through ED25519_SIM ->
 * HYBRID_ED25519_ML_DSA_65_SIM -> ML_DSA_65_SIM bound to a bit-exact replay root,
 * validates against schemas/op-attest-v13-13.0.schema.json, and asserts rejection
 * of downgrades, < 3 quorum, and forged aiDirectSigning=true.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import { createDefaultPassports } from "../packages/conformance-passport/src/index.ts";
import {
  createDefaultReplayTranscript,
  executeTranscriptReplay,
} from "../packages/transcript-replay/src/index.ts";
import {
  ERR_PQ_AI_SIGNING_FORBIDDEN,
  ERR_PQ_DOWNGRADE_FORBIDDEN,
  ERR_PQ_QUORUM_SHORTFALL,
  migrateEnvelopeToV13,
  verifyAttestV13,
} from "../packages/pq-migrator/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

function run(): void {
  const schema = JSON.parse(
    readFileSync(resolve(process.cwd(), "schemas/op-attest-v13-13.0.schema.json"), "utf8")
  ) as Parameters<typeof validateAgainstSchema>[1];

  const legacyPassport = createDefaultPassports(1, 200)[0]!;
  const replay = executeTranscriptReplay(createDefaultReplayTranscript());
  const reviewers = ["PQ-HW-01", "PQ-HW-02", "PQ-HW-03"];

  const hybrid = migrateEnvelopeToV13({
    legacySchema: legacyPassport.schema,
    legacyDigestSha256: legacyPassport.contentDigestSha256,
    sourceSuite: "ED25519_SIM",
    targetSuite: "HYBRID_ED25519_ML_DSA_65_SIM",
    approvedReviewerIds: reviewers,
    epoch: 13,
    replayRootSha256: replay.headRootSha256,
  });

  const pqFull = migrateEnvelopeToV13({
    legacySchema: hybrid.schema,
    legacyDigestSha256: hybrid.contentDigestSha256,
    sourceSuite: "HYBRID_ED25519_ML_DSA_65_SIM",
    targetSuite: "ML_DSA_65_SIM",
    approvedReviewerIds: reviewers,
    epoch: 13,
    replayRootSha256: replay.headRootSha256,
  });

  const hybridSchemaErrors = validateAgainstSchema(hybrid, schema);
  const pqSchemaErrors = validateAgainstSchema(pqFull, schema);
  const hybridCheck = verifyAttestV13(hybrid);
  const pqCheck = verifyAttestV13(pqFull);

  // Negative checks (all must throw exact error codes)
  let downgradeBlocked = false;
  try {
    migrateEnvelopeToV13({
      legacySchema: pqFull.schema,
      legacyDigestSha256: pqFull.contentDigestSha256,
      sourceSuite: "ML_DSA_65_SIM",
      targetSuite: "ED25519_SIM",
      approvedReviewerIds: reviewers,
      epoch: 13,
      replayRootSha256: replay.headRootSha256,
    });
  } catch (err) {
    downgradeBlocked =
      err instanceof Error &&
      String((err as { code?: string }).code) === ERR_PQ_DOWNGRADE_FORBIDDEN;
  }

  let quorumBlocked = false;
  try {
    migrateEnvelopeToV13({
      legacySchema: legacyPassport.schema,
      legacyDigestSha256: legacyPassport.contentDigestSha256,
      sourceSuite: "ED25519_SIM",
      targetSuite: "ML_DSA_65_SIM",
      approvedReviewerIds: ["PQ-HW-01", "PQ-HW-02"],
      epoch: 13,
      replayRootSha256: replay.headRootSha256,
    });
  } catch (err) {
    quorumBlocked =
      err instanceof Error &&
      String((err as { code?: string }).code) === ERR_PQ_QUORUM_SHORTFALL;
  }

  let aiBlocked = false;
  const forgedSigningKey = "aiDirectSigning";
  const forgedSigningVal = Boolean(1);
  try {
    migrateEnvelopeToV13({
      legacySchema: legacyPassport.schema,
      legacyDigestSha256: legacyPassport.contentDigestSha256,
      sourceSuite: "ED25519_SIM",
      targetSuite: "ML_DSA_65_SIM",
      approvedReviewerIds: reviewers,
      epoch: 13,
      replayRootSha256: replay.headRootSha256,
      [forgedSigningKey]: forgedSigningVal,
    });
  } catch (err) {
    aiBlocked =
      err instanceof Error &&
      String((err as { code?: string }).code) === ERR_PQ_AI_SIGNING_FORBIDDEN;
  }

  console.log("================================================================================");
  console.log(` ORION-PARITY Crypto-Agile PQ Migrator (op-attest-v13/13.0) | ${EXECUTION_MODE}`);
  console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Simulation Only: true | HSM in Browser: false`);
  console.log("================================================================================");
  console.log(`Hybrid Upgrade (ED25519->HYBRID) : valid=${String(hybridCheck.valid)} schema=${String(hybridSchemaErrors.length === 0)} digest=${hybrid.contentDigestSha256.slice(0, 12)}...`);
  console.log(`Full PQ Upgrade (HYBRID->ML_DSA) : valid=${String(pqCheck.valid)} schema=${String(pqSchemaErrors.length === 0)} digest=${pqFull.contentDigestSha256.slice(0, 12)}...`);
  console.log(`Bound Replay Head Root           : ${replay.headRootSha256}`);
  console.log(`Downgrade Guard (ML_DSA->ED25519): ${downgradeBlocked ? "BLOCKED (ERR_PQ_DOWNGRADE_FORBIDDEN)" : "FAIL"}`);
  console.log(`Quorum Guard (2-of-5)            : ${quorumBlocked ? "BLOCKED (ERR_PQ_QUORUM_SHORTFALL)" : "FAIL"}`);
  console.log(`AI Signing Guard                 : ${aiBlocked ? "BLOCKED (ERR_PQ_AI_SIGNING_FORBIDDEN)" : "FAIL"}`);

  if (process.argv.includes("--json")) {
    console.log("\n" + prettyJsonStringify({ hybrid, pqFull }));
  }

  if (
    !hybridCheck.valid ||
    !pqCheck.valid ||
    hybridSchemaErrors.length > 0 ||
    pqSchemaErrors.length > 0 ||
    !downgradeBlocked ||
    !quorumBlocked ||
    !aiBlocked
  ) {
    console.error("\nFAIL: op-attest-v13/13.0 migration check failed.");
    for (const e of [...hybridSchemaErrors, ...pqSchemaErrors]) {
      console.error(`  - ${e}`);
    }
    process.exit(1);
  }

  console.log("\nOverall: PQ MIGRATION (op-attest-v13/13.0) VERIFIED");
}

run();
