/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Immutable Policy Guard (`pnpm run policy:lock`).
 * Inspects canonical constants, all Draft 2020-12 JSON Schemas in schemas/,
 * and verifies proposed policy mutation diffs are blocked cleanly.
 */

import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
} from "../packages/shared/src/index.ts";
import {
  evaluatePolicyDiff,
  inspectRepositoryPolicyArtifacts,
} from "../packages/policy-lock/src/index.ts";

const cwd = process.cwd();
const constantsSource = readFileSync(
  resolve(cwd, "packages/shared/src/constants.ts"),
  "utf8"
);
const schemaNames = readdirSync(resolve(cwd, "schemas"))
  .filter((name) => name.endsWith(".schema.json"))
  .sort();
const schemas = schemaNames.map((name) => ({
  name,
  content: readFileSync(resolve(cwd, "schemas", name), "utf8"),
}));

const repoReport = inspectRepositoryPolicyArtifacts({
  constantsSource,
  schemas,
});

const blockedReserve = evaluatePolicyDiff({ minReserveBps: "9999" });
const FORGED_SIGNING_KEY = "aiDirectSigning";
const FORGED_SIGNING_VAL = Boolean(1);
const blockedAi = evaluatePolicyDiff({ [FORGED_SIGNING_KEY]: FORGED_SIGNING_VAL });
const blockedPromo = evaluatePolicyDiff({ allowNcbToCbPromotion: true });
const blockedPeg = evaluatePolicyDiff({ pegUsdMicro: "1000000" });
const blockedRails = evaluatePolicyDiff({ mergeCryptoIntoDomesticRails: true });

console.log("================================================================================");
console.log(` ORION-PARITY Immutable Policy Lock (V15.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Digest: ${repoReport.contentDigestSha256}`);
console.log("================================================================================");
console.log(`Repository Constants & Schemas   : locked=${String(repoReport.locked)} (${String(repoReport.schemasInspected)} schemas, ${String(repoReport.checksEvaluated)} checks)`);
console.log(`Guard: MIN_RESERVE_BPS = 9999    : BLOCKED (${blockedReserve.violations[0]?.ruleId ?? "NONE"})`);
console.log(`Guard: aiDirectSigning = true    : BLOCKED (${blockedAi.violations[0]?.ruleId ?? "NONE"})`);
console.log(`Guard: NCB -> CB promotion       : BLOCKED (${blockedPromo.violations[0]?.ruleId ?? "NONE"})`);
console.log(`Guard: PEG_USD_MICRO altered     : BLOCKED (${blockedPeg.violations[0]?.ruleId ?? "NONE"})`);
console.log(`Guard: Crypto merged BI-FAST/QRIS: BLOCKED (${blockedRails.violations[0]?.ruleId ?? "NONE"})`);

if (!repoReport.locked) {
  console.error("\nFAIL: Repository policy lock violations detected:");
  for (const v of repoReport.violations) {
    console.error(`  - [${v.code}] ${v.ruleId} (${v.target}): ${v.message}`);
  }
  process.exit(1);
}

const guardsOk =
  !blockedReserve.locked &&
  !blockedAi.locked &&
  !blockedPromo.locked &&
  !blockedPeg.locked &&
  !blockedRails.locked;

console.log(`\nOverall: ${guardsOk ? "IMMUTABLE POLICY LOCK (V15.0) VERIFIED" : "FAILED"}`);
if (!guardsOk) {
  process.exit(1);
}
