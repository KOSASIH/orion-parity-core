/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V12.0 CLI Conformance Passport Verifier (`pnpm run passport:verify`).
 * Validates all 4 default op-passport/12.0 passports against
 * schemas/op-passport-12.0.schema.json and verifies rejection of:
 *   - expired epoch windows (ERR_PASSPORT_EXPIRED)
 *   - < 3 reviewer quorum (ERR_PASSPORT_QUORUM_SHORTFALL)
 *   - tampered digests (ERR_PASSPORT_DIGEST_INVALID)
 *   - forged aiDirectSigning=true (ERR_PASSPORT_AI_SIGNING_FORBIDDEN)
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  createDefaultPassports,
  ERR_PASSPORT_AI_SIGNING_FORBIDDEN,
  ERR_PASSPORT_DIGEST_INVALID,
  ERR_PASSPORT_EXPIRED,
  ERR_PASSPORT_QUORUM_SHORTFALL,
  issueConformancePassport,
  verifyConformancePassport,
} from "../packages/conformance-passport/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

function run(): void {
  const schema = JSON.parse(
    readFileSync(resolve(process.cwd(), "schemas/op-passport-12.0.schema.json"), "utf8")
  ) as Parameters<typeof validateAgainstSchema>[1];

  const passports = createDefaultPassports(1, 200);
  const currentEpoch = 12;

  let allValid = true;
  const schemaFailures: string[] = [];

  for (const passport of passports) {
    const schemaErrors = validateAgainstSchema(passport, schema);
    if (schemaErrors.length > 0) {
      allValid = false;
      schemaFailures.push(...schemaErrors.map((e) => `${passport.passportId}: ${e}`));
    }
    const check = verifyConformancePassport(passport, { currentEpoch });
    if (!check.valid) {
      allValid = false;
    }
  }

  // Negative checks (all must be rejected deterministically)
  const sample = passports[0]!;
  const expiredCheck = verifyConformancePassport(sample, { currentEpoch: 201 });
  const expiredRejected =
    !expiredCheck.valid && expiredCheck.errorCodes.includes(ERR_PASSPORT_EXPIRED);

  const shortfallPassport = issueConformancePassport({
    projectSlug: "shortfall-test",
    projectName: "Shortfall Check",
    adapterProfile: "custom",
    conformanceVenue: "WALLET_PROVIDER_SDK",
    approvedReviewerIds: ["HW-REV-01", "HW-REV-02"],
    validFromEpoch: 1,
    validUntilEpoch: 50,
  });
  const shortfallCheck = verifyConformancePassport(shortfallPassport, { currentEpoch: 12 });
  const shortfallRejected =
    !shortfallCheck.valid &&
    shortfallCheck.errorCodes.includes(ERR_PASSPORT_QUORUM_SHORTFALL);

  const tampered = { ...sample, projectName: `${sample.projectName}!` };
  const tamperCheck = verifyConformancePassport(tampered, { currentEpoch });
  const tamperRejected =
    !tamperCheck.valid && tamperCheck.errorCodes.includes(ERR_PASSPORT_DIGEST_INVALID);

  let aiSigningRejected = false;
  const forgedSigningKey = "aiDirectSigning";
  const forgedSigningVal = Boolean(1);
  try {
    issueConformancePassport({
      projectSlug: "ai-test",
      projectName: "AI Attack Check",
      adapterProfile: "custom",
      conformanceVenue: "WALLET_PROVIDER_SDK",
      approvedReviewerIds: ["HW-REV-01", "HW-REV-02", "HW-REV-03"],
      validFromEpoch: 1,
      validUntilEpoch: 50,
      [forgedSigningKey]: forgedSigningVal,
    });
  } catch (err) {
    aiSigningRejected =
      err instanceof Error && err.message.length > 0 && String((err as { code?: string }).code) === ERR_PASSPORT_AI_SIGNING_FORBIDDEN;
  }

  console.log("================================================================================");
  console.log(` ORION-PARITY Conformance Passport Verifier (op-passport/12.0) | ${EXECUTION_MODE}`);
  console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Current Epoch: ${String(currentEpoch)}`);
  console.log("================================================================================");
  console.log(`Passports Verified        : ${String(passports.length)}`);
  console.log(`Schema Valid (all 4)      : ${String(schemaFailures.length === 0)}`);
  console.log(`Expired Guard (ep 201)    : ${expiredRejected ? "REJECTED (ERR_PASSPORT_EXPIRED)" : "FAILED"}`);
  console.log(`Quorum Guard (2-of-5)     : ${shortfallRejected ? "REJECTED (ERR_PASSPORT_QUORUM_SHORTFALL)" : "FAILED"}`);
  console.log(`Single-Char Tamper Guard  : ${tamperRejected ? "REJECTED (ERR_PASSPORT_DIGEST_INVALID)" : "FAILED"}`);
  console.log(`AI Signing Guard          : ${aiSigningRejected ? "REJECTED (ERR_PASSPORT_AI_SIGNING_FORBIDDEN)" : "FAILED"}`);
  for (const p of passports) {
    console.log(
      `  - [${p.adapterProfile}] ${p.projectSlug} score=${p.compatibilityScorePercent}% quorum=${String(p.approvedCount)}/5 valid=${String(p.validFromEpoch)}..${String(p.validUntilEpoch)} digest=${p.contentDigestSha256.slice(0, 12)}...`
    );
  }

  if (process.argv.includes("--json")) {
    console.log("\n" + prettyJsonStringify(passports));
  }

  if (
    !allValid ||
    schemaFailures.length > 0 ||
    !expiredRejected ||
    !shortfallRejected ||
    !tamperRejected ||
    !aiSigningRejected
  ) {
    console.error("\nFAIL: op-passport/12.0 verification failed.");
    for (const f of schemaFailures) console.error(`  - ${f}`);
    process.exit(1);
  }

  console.log("\nOverall: CONFORMANCE PASSPORTS (op-passport/12.0) VERIFIED");
}

run();
