/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V13.0 CLI Zero-Trust Offline Auditor (`pnpm run audit:zerotrust`).
 * Verifies:
 *   1. Full-system bit-exact transcript replay + 1n uPI divergence guard
 *   2. Zero-trust offline audit of op-attest-v13/13.0 JSON bytes
 *   3. Rejection of forged aiDirectSigning=true, float literals, and 9,999 bps bypass
 *   4. Optional `--file=<path>` (path-confined inside repo root) for user bundles
 */

import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import { createDefaultPassports } from "../packages/conformance-passport/src/index.ts";
import {
  createDefaultReplayTranscript,
  ERR_REPLAY_ROOT_DIVERGENCE,
  executeTranscriptReplay,
  verifyTranscriptReplay,
} from "../packages/transcript-replay/src/index.ts";
import { migrateEnvelopeToV13 } from "../packages/pq-migrator/src/index.ts";
import { auditBundleZeroTrust } from "../packages/zerotrust-verifier/src/index.ts";

function run(): void {
  const fileArg = process.argv.find((a) => a.startsWith("--file="));
  const cwd = process.cwd();

  if (fileArg) {
    const rawPath = fileArg.slice("--file=".length);
    const resolved = resolve(cwd, rawPath);
    const rel = relative(cwd, resolved);
    if (rel.startsWith("..") || rel === "") {
      console.error("FAIL: --file path must remain confined inside repository root.");
      process.exit(1);
    }
    const content = readFileSync(resolved, "utf8");
    const report = auditBundleZeroTrust(content);
    console.log(prettyJsonStringify(report));
    if (!report.overallPassed) process.exit(1);
    return;
  }

  // 1. Replay verification + 1n uPI divergence guard
  const steps = createDefaultReplayTranscript();
  const baseline = executeTranscriptReplay(steps);
  const cleanReplay = verifyTranscriptReplay(steps, baseline);

  const alteredSteps = steps.map((s, idx) =>
    idx === 0 ? { ...s, amountMicroPi: "2500001" } : s
  );
  const divergedReplay = verifyTranscriptReplay(alteredSteps, baseline);
  const divergenceDetected =
    !divergedReplay.ok &&
    divergedReplay.errorCode === ERR_REPLAY_ROOT_DIVERGENCE &&
    divergedReplay.divergedStepIndex === 0;

  // 2. Clean op-attest-v13/13.0 bundle zero-trust audit
  const passport = createDefaultPassports(1, 200)[0]!;
  const attest = migrateEnvelopeToV13({
    legacySchema: passport.schema,
    legacyDigestSha256: passport.contentDigestSha256,
    sourceSuite: "ED25519_SIM",
    targetSuite: "ML_DSA_65_SIM",
    approvedReviewerIds: ["PQ-HW-01", "PQ-HW-02", "PQ-HW-03"],
    epoch: 13,
    replayRootSha256: baseline.headRootSha256,
  });
  const cleanAudit = auditBundleZeroTrust(JSON.stringify(attest));

  // 3. Adversarial payloads (must all fail)
  const forgedSigningKey = "aiDirectSigning";
  const forgedSigningVal = Boolean(1);
  const aiPoison = auditBundleZeroTrust(
    JSON.stringify({ ...attest, [forgedSigningKey]: forgedSigningVal })
  );
  const floatPoison = auditBundleZeroTrust(
    JSON.stringify({
      schema: "op-merchant-catalog/12.0",
      mode: EXECUTION_MODE,
      aiDirectSigning: false,
      amountMicroPi: 1.5,
    })
  );
  const reserveBypassPoison = auditBundleZeroTrust(
    JSON.stringify({
      schema: "op-merchant-catalog/12.0",
      mode: EXECUTION_MODE,
      aiDirectSigning: false,
      reserveCoverageBps: "9999",
      fiatCheckoutAllowed: true,
    })
  );

  console.log("================================================================================");
  console.log(` ORION-PARITY Zero-Trust Offline Auditor (V13.0) | ${EXECUTION_MODE}`);
  console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Network Requests: 0`);
  console.log("================================================================================");
  console.log(`Replay Genesis->Head (6 steps)   : ok=${String(cleanReplay.ok)} root=${baseline.headRootSha256.slice(0, 12)}...`);
  console.log(`1n uPI Divergence Guard (step 0) : ${divergenceDetected ? "DETECTED (ERR_REPLAY_ROOT_DIVERGENCE)" : "FAIL"}`);
  console.log(`Clean op-attest-v13/13.0 Audit   : ${cleanAudit.overallPassed ? `PASS (${String(cleanAudit.passedCount)}/${String(cleanAudit.totalChecks)})` : "FAIL"}`);
  console.log(`AI Signing Poison Guard          : ${!aiPoison.overallPassed ? "REJECTED" : "FAIL"}`);
  console.log(`Float Literal Poison Guard       : ${!floatPoison.overallPassed ? "REJECTED" : "FAIL"}`);
  console.log(`9,999 bps Reserve Bypass Guard   : ${!reserveBypassPoison.overallPassed ? "REJECTED" : "FAIL"}`);

  if (process.argv.includes("--json")) {
    console.log("\n" + prettyJsonStringify({ cleanAudit, replayHead: baseline.headRootSha256 }));
  }

  if (
    !cleanReplay.ok ||
    !divergenceDetected ||
    !cleanAudit.overallPassed ||
    aiPoison.overallPassed ||
    floatPoison.overallPassed ||
    reserveBypassPoison.overallPassed
  ) {
    console.error("\nFAIL: Zero-trust offline audit failed.");
    process.exit(1);
  }

  console.log("\nOverall: ZERO-TRUST OFFLINE AUDIT (V13.0) VERIFIED");
}

run();
