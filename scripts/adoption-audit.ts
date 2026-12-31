/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V11.0 CLI Adoption Registry Auditor (`pnpm run adoption:audit`).
 * Verifies every registered community Dual Value System profile against
 * packages/conformance-suite (op-conformance/4.0), validates op-ecosystem/11.0
 * against schemas/op-ecosystem-11.0.schema.json, checks hash-chain integrity,
 * and tests single-character tamper rejection.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  buildEcosystemBundleV11,
  createDefaultAdoptionRegistry,
  verifyEcosystemBundleV11,
} from "../packages/adoption-registry/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

function run(): void {
  const registry = createDefaultAdoptionRegistry();
  const bundle = buildEcosystemBundleV11(registry);

  const schema = JSON.parse(
    readFileSync(resolve(process.cwd(), "schemas/op-ecosystem-11.0.schema.json"), "utf8")
  ) as Parameters<typeof validateAgainstSchema>[1];
  const schemaErrors = validateAgainstSchema(bundle, schema);
  const verified = verifyEcosystemBundleV11(bundle);

  // Tamper check
  const tampered = {
    ...bundle,
    compatibilityScorePercent: "99",
  };
  const tamperDetected = !verifyEcosystemBundleV11(tampered);

  console.log("================================================================================");
  console.log(` ORION-PARITY Adoption Registry Audit (op-ecosystem/11.0) | ${EXECUTION_MODE}`);
  console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Digest: ${bundle.contentDigestSha256}`);
  console.log("================================================================================");
  console.log(`Profiles Registered      : ${bundle.profileCount} (SANDBOX_VERIFIED: ${bundle.sandboxVerifiedCount})`);
  console.log(`Avg Compatibility Score  : ${bundle.compatibilityScorePercent}% (BigInt integer)`);
  console.log(`Chain Integrity Valid    : ${String(bundle.chainIntegrityValid)}`);
  console.log(`Schema Valid             : ${String(schemaErrors.length === 0)}`);
  console.log(`Bundle Digest Verified   : ${String(verified)}`);
  console.log(`Single-Char Tamper Guard : ${tamperDetected ? "DETECTED (valid=false)" : "FAILED"}`);
  console.log(`Domestic Rails Decoupled : ${bundle.domesticRailsDecoupled.join(", ")}`);

  for (const p of bundle.profiles) {
    console.log(`  - [${p.status}] ${p.slug} (${p.adapterProfile}) score=${p.compatibilityScorePercent}% digest=${p.conformanceDigestSha256.slice(0, 12)}...`);
  }

  if (process.argv.includes("--json")) {
    console.log("\n" + prettyJsonStringify(bundle));
  }

  if (
    schemaErrors.length > 0 ||
    !verified ||
    !bundle.chainIntegrityValid ||
    !tamperDetected ||
    bundle.aiDirectSigning !== false
  ) {
    console.error("\nFAIL: op-ecosystem/11.0 audit failed:");
    for (const err of schemaErrors) console.error(`  - ${err}`);
    process.exit(1);
  }

  console.log("\nOverall: ADOPTION REGISTRY (op-ecosystem/11.0) VERIFIED");
}

run();
