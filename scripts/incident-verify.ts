/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Verifiable Incident Report & Playbook Validator (`pnpm run incident:verify`).
 * Generates op-incident/9.0, validates against schemas/op-incident-9.0.schema.json,
 * confirms digest integrity and single-char tamper rejection, and exits 1 on failure.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import { runSelfHealingSupervisor } from "../packages/self-healer/src/index.ts";
import {
  buildIncidentReportV9,
  verifyIncidentReportV9,
} from "../packages/remediation-playbook/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

const healerResult = runSelfHealingSupervisor({
  epoch: 9,
  injectWalChecksumFault: true,
  reserveCoverageBps: 9_999n,
  injectFederationFork: true,
  injectBftEquivocation: true,
  injectArbitrageCycle: true,
});

const report = buildIncidentReportV9({
  reportId: "ORION-INCIDENT-EPOCH-009",
  healerResult,
});

const schema = JSON.parse(
  readFileSync(
    resolve(process.cwd(), "schemas/op-incident-9.0.schema.json"),
    "utf8"
  )
) as Parameters<typeof validateAgainstSchema>[1];
const schemaErrors = validateAgainstSchema(report, schema);
const verification = verifyIncidentReportV9(report);

const tampered = { ...report, reportId: "ORION-INCIDENT-EPOCH-010" };
const tamperCheck = verifyIncidentReportV9(tampered);

console.log("================================================================================");
console.log(` ORION-PARITY Incident & Playbook Verifier (op-incident/9.0) | ${EXECUTION_MODE}`);
console.log(` Report ID: ${report.reportId} | AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)}`);
console.log(` Digest   : ${report.contentDigestSha256}`);
console.log("================================================================================");
console.log(`Schema Valid             : ${String(schemaErrors.length === 0)}`);
console.log(`Digest & Guard Verified  : ${String(verification.valid)}`);
console.log(`Playbooks Generated      : ${report.playbooks.length}`);
console.log(`Total Quarantined Exp.   : ${report.totalExposureMicroPi} μPI`);
console.log(`Single-Char Tamper Guard : DETECTED (valid=${String(tamperCheck.valid)})`);

if (schemaErrors.length > 0) {
  console.error("\nFAIL: op-incident/9.0 schema validation failed:", schemaErrors);
  process.exit(1);
}
if (!verification.valid) {
  console.error("\nFAIL: Incident report verification failed:", verification.errors);
  process.exit(1);
}
if (tamperCheck.valid) {
  console.error("\nFAIL: Tampered incident report unexpectedly passed verification.");
  process.exit(1);
}

if (process.argv.includes("--json")) {
  console.log("\n" + prettyJsonStringify(report));
}

console.log("\nOverall: INCIDENT REPORT (op-incident/9.0) VERIFIED");
