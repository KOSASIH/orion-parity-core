/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Audit Readiness Gate (`pnpm run gate:check`).
 * Runs all 6 op-readiness/2.0 checks, validates both Draft 2020-12 JSON Schemas,
 * scans for secrets and floating-point tokens, and exits 1 on any FAIL.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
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
import { evaluateReadinessGate } from "../packages/readiness-gate/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

function collectTsFiles(dirPath: string): string[] {
  if (!existsSync(dirPath)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dirPath)) {
    const full = join(dirPath, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      if (entry === "node_modules" || entry === "dist") continue;
      results.push(...collectTsFiles(full));
    } else if (entry.endsWith(".ts")) {
      results.push(full);
    }
  }
  return results;
}

const cwd = process.cwd();
const mathPackageDirs = [
  "packages/dual-ledger/src",
  "packages/reserve-vault/src",
  "packages/verifier-sdk/src",
  "packages/chaos-lab/src",
  "packages/pilot-cap/src",
  "packages/cold-ceremony/src",
  "packages/proof-archive/src",
  "packages/federation-mesh/src",
  "packages/conformance-suite/src",
  "packages/jurisdiction-router/src",
  "packages/bft-finality/src",
  "packages/zk-solvency/src",
  "packages/shadow-gateway/src",
  "packages/atomic-netting/src",
  "packages/arbitrage-guard/src",
  "packages/audit-packager/src",
  "packages/property-fuzzer/src",
  "packages/fx-stress/src",
  "packages/polyglot-vectors/src",
  "packages/wal-recovery/src",
  "packages/epoch-compactor/src",
  "packages/repro-attest/src",
  "packages/quarantine-registry/src",
  "packages/self-healer/src",
  "packages/remediation-playbook/src",
  "packages/live-feed-adapter/src",
  "packages/dataset-importer/src",
  "packages/app-runtime/src",
  "packages/ecosystem-bridge/src",
  "packages/adoption-kit/src",
  "packages/adoption-registry/src",
  "packages/conformance-passport/src",
  "packages/merchant-catalog/src",
  "packages/spec-portal/src",
  "packages/pq-migrator/src",
  "packages/transcript-replay/src",
  "packages/zerotrust-verifier/src",
  "packages/wasm-kernel-adapter/src",
  "packages/stream-verifier/src",
  "packages/policy-lock/src",
  "packages/dtn-sync-relay/src",
  "packages/epoch-clock-guard/src",
  "packages/replica-merge/src",
  "packages/proof-bridge/src",
  "packages/freeze-governor/src",
  "packages/cold-archive-scrub/src",
];

const mathPackageSources = [
  ...mathPackageDirs.flatMap((relDir) =>
    collectTsFiles(resolve(cwd, relDir)).map((fullPath) => ({
      path: fullPath.replace(`${cwd}/`, ""),
      content: readFileSync(fullPath, "utf8"),
    }))
  ),
  {
    path: "packages/shared/src/math.ts",
    content: readFileSync(resolve(cwd, "packages/shared/src/math.ts"), "utf8"),
  },
];

// Verify AI_DIRECT_SIGNING is never set to true in any package source
const allPackageFiles = collectTsFiles(resolve(cwd, "packages"));
let aiSigningSourceClean = true;
for (const fullPath of allPackageFiles) {
  const txt = readFileSync(fullPath, "utf8");
  if (/AI_DIRECT_SIGNING\s*=\s*true/.test(txt)) {
    aiSigningSourceClean = false;
  }
}

// Secret scan: forbid committed .env (other than .env.example) or PEM private key blocks
const secretFindings: string[] = [];
const rootFiles = readdirSync(cwd);
for (const name of rootFiles) {
  if (name === ".env" || (name.startsWith(".env.") && name !== ".env.example")) {
    secretFindings.push(`Disallowed environment file present: ${name}`);
  }
}
const privateKeyRe = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/;
for (const fullPath of [...allPackageFiles, ...collectTsFiles(resolve(cwd, "scripts"))]) {
  const txt = readFileSync(fullPath, "utf8");
  if (privateKeyRe.test(txt)) {
    secretFindings.push(`Private key marker detected in ${fullPath.replace(`${cwd}/`, "")}`);
  }
}

// Build canonical op-envelope/1.0 sample and validate against untouched V1.0 schema
const ledger = seedDefaultDualLedger();
const tree = buildLineageMerkleTree([
  {
    eventId: "GATE-EVT-01",
    rawSubjectId: "opaque-gate-01",
    originClass: "CB",
    amountMicroPi: MICRO_SCALE,
    epoch: 1,
    channelTag: "INTERNAL_MERCHANT",
  },
]);
const rail = serializeOmniRail("ISO20022_PACS_008", {
  messageId: "GATE-MSG-01",
  epoch: 1,
  timestampIso: "2026-12-31T02:32:00.000Z",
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
const envelope = buildOpEnvelopeV1({
  epoch: 1,
  timestampIso: "2026-12-31T02:32:00.000Z",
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

const envSchema = JSON.parse(
  readFileSync(resolve(cwd, "schemas/op-envelope-1.0.schema.json"), "utf8")
) as Parameters<typeof validateAgainstSchema>[1];
const schemaErrors = validateAgainstSchema(envelope, envSchema);

const bundle = evaluateReadinessGate({
  ledger,
  envelope,
  sourceAudit: {
    mathPackageSources,
    aiSigningSourceClean,
    secretFindings,
    schemaErrors,
  },
});

const readinessSchema = JSON.parse(
  readFileSync(resolve(cwd, "schemas/op-readiness-2.0.schema.json"), "utf8")
) as Parameters<typeof validateAgainstSchema>[1];
const readinessSchemaErrors = validateAgainstSchema(bundle, readinessSchema);

console.log("================================================================================");
console.log(` ORION-PARITY Readiness Gate (op-readiness/2.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Digest: ${bundle.contentDigestSha256}`);
console.log("================================================================================");

for (const check of bundle.checks) {
  console.log(`[${check.status}] #${check.index} ${check.title}`);
  console.log(`       Evidence   : ${check.evidence}`);
  if (check.status === "FAIL") {
    console.log(`       Remediation: ${check.remediation}`);
  }
}

if (readinessSchemaErrors.length > 0) {
  console.error("\nFAIL: op-readiness/2.0 bundle failed Draft 2020-12 schema validation:");
  for (const err of readinessSchemaErrors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(`\nOverall: ${bundle.overallStatus} (${bundle.passedCount}/${bundle.totalChecks} checks passed)`);
if (process.argv.includes("--json")) {
  console.log("\n" + prettyJsonStringify(bundle));
}

if (bundle.overallStatus !== "PASS") {
  process.exit(1);
}
