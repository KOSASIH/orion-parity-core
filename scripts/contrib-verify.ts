/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V18.0 CLI Contributor Fixture Harness (`pnpm run contrib:verify`).
 * Executes every examples/bridge-*.json fixture against @orion-parity/ecosystem-bridge
 * and @orion-parity/conformance-suite, verifies negative attack rejections, and
 * emits a digest-verified summary.
 */

import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  type ContributorFixtureInput,
  runContributorHarness,
  verifyContributorFixture,
} from "../packages/contributor-harness/src/index.ts";

function run(): void {
  const cwd = process.cwd();
  const examplesDir = resolve(cwd, "examples");
  const fixtureFiles = readdirSync(examplesDir)
    .filter((name) => name.startsWith("bridge-") && name.endsWith(".json"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  if (fixtureFiles.length === 0) {
    console.error("FAIL: No examples/bridge-*.json fixtures found.");
    process.exit(1);
  }

  const fixtures: ContributorFixtureInput[] = fixtureFiles.map((fileName) => ({
    fileName,
    rawJson: readFileSync(resolve(examplesDir, fileName), "utf8"),
  }));

  const report = runContributorHarness(fixtures);

  // In-memory negative checks ensuring contributor harness catches violations
  const promoCheck = verifyContributorFixture({
    fileName: "neg-promo-aether-pi.json",
    rawJson: JSON.stringify({
      batchId: "NEG-PROMO-01",
      aiDirectSigning: false,
      legs: [
        {
          legId: "NEG-LEG-PROMO",
          balanceType: "mPI",
          targetBalanceType: "sPI",
          amountPi: "1.000000",
          hopType: "ATTEMPT_PROMOTION_CB",
        },
      ],
    }),
  });
  const negAmountCheck = verifyContributorFixture({
    fileName: "neg-amount-custom.json",
    rawJson: JSON.stringify({
      batchId: "NEG-AMT-01",
      aiDirectSigning: false,
      legs: [
        {
          legId: "NEG-LEG-AMT",
          balanceType: "CB",
          amountPi: "-1.500000",
        },
      ],
    }),
  });
  const railMixCheck = verifyContributorFixture({
    fileName: "neg-railmix-custom.json",
    rawJson: JSON.stringify({
      batchId: "NEG-RAIL-01",
      aiDirectSigning: false,
      railFormat: "BI-FAST",
      legs: [
        {
          legId: "NEG-LEG-RAIL",
          balanceType: "CB",
          amountPi: "1.000000",
        },
      ],
    }),
  });
  const forgedKey = "aiDirectSigning";
  const forgedVal = Boolean(1);
  const aiPoisonCheck = verifyContributorFixture({
    fileName: "neg-ai-custom.json",
    rawJson: JSON.stringify({
      batchId: "NEG-AI-01",
      [forgedKey]: forgedVal,
      legs: [{ legId: "NEG-LEG-AI", balanceType: "CB", amountPi: "1.000000" }],
    }),
  });

  const negativeGuardsPass =
    !promoCheck.passed &&
    promoCheck.errors.some((e) => e.code === "ERR_DIODE_IRREVERSIBLE_PROMOTION") &&
    !negAmountCheck.passed &&
    negAmountCheck.errors.some((e) => e.code === "ERR_CONTRIB_NEGATIVE_AMOUNT") &&
    !railMixCheck.passed &&
    railMixCheck.errors.some((e) => e.code === "ERR_CONTRIB_RAIL_MIX") &&
    !aiPoisonCheck.passed &&
    aiPoisonCheck.errors.some((e) => e.code === "ERR_BRIDGE_AI_SIGNING_FORBIDDEN");

  console.log("================================================================================");
  console.log(` ORION-PARITY Contributor Fixture Harness (V18.0) | ${EXECUTION_MODE}`);
  console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Digest: ${report.contentDigestSha256}`);
  console.log("================================================================================");
  console.log(
    `Fixtures Passed / Checked        : ${String(report.fixturesPassed)} / ${String(report.fixturesChecked)}`
  );
  console.log(
    `Conformance Suite (4.0)          : ${report.conformanceStatus} (${String(report.conformancePassedVectors)}/${String(report.conformanceTotalVectors)})`
  );
  for (const r of report.results) {
    console.log(
      `  - [${r.passed ? "PASS" : "FAIL"}] ${r.fileName} (${r.profile}) -> class=${r.finalBatchClass ?? "ERR"} diode=${r.finalDiodeState ?? "ERR"} total=${r.totalAmountMicroPi} uPI`
    );
    for (const err of r.errors) {
      console.log(`      * [${err.code}] ${err.fileName}#${err.entryId}: ${err.message}`);
    }
  }
  console.log(
    `Negative Guards (promo/neg/rail/ai): ${negativeGuardsPass ? "BLOCKED (4/4)" : "FAIL"}`
  );

  if (process.argv.includes("--json")) {
    console.log("\n" + prettyJsonStringify(report));
  }

  const ok = report.overallStatus === "PASS" && negativeGuardsPass;
  console.log(`\nOverall: ${ok ? "CONTRIBUTOR HARNESS (V18.0) VERIFIED" : "FAILED"}`);
  if (!ok) {
    process.exit(1);
  }
}

run();
