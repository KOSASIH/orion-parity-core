/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Universal Conformance Suite Runner (`pnpm run conformance:run`).
 * Validates output against schemas/op-conformance-4.0.schema.json (Draft 2020-12).
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  runConformanceSuite,
  type VenueConformanceProfile,
} from "../packages/conformance-suite/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

const VALID_PROFILES: ReadonlyArray<VenueConformanceProfile> = [
  "EXCHANGE_DEPOSIT_GATEWAY",
  "CUSTODIAN_VAULT_ADAPTER",
  "WALLET_PROVIDER_SDK",
  "DOMESTIC_RAIL_SIMULATOR",
];

const profileArg = process.argv.find((arg) => arg.startsWith("--profile="));
const rawProfile = profileArg?.slice("--profile=".length) as
  | VenueConformanceProfile
  | undefined;
const venueProfile: VenueConformanceProfile =
  rawProfile && VALID_PROFILES.includes(rawProfile)
    ? rawProfile
    : "EXCHANGE_DEPOSIT_GATEWAY";

const report = runConformanceSuite(venueProfile);
const schema = JSON.parse(
  readFileSync(
    resolve(process.cwd(), "schemas/op-conformance-4.0.schema.json"),
    "utf8"
  )
) as Parameters<typeof validateAgainstSchema>[1];
const schemaErrors = validateAgainstSchema(report, schema);

console.log("================================================================================");
console.log(` ORION-PARITY Universal Conformance Suite (op-conformance/4.0) | ${EXECUTION_MODE}`);
console.log(` Profile: ${venueProfile} | AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)}`);
console.log(` Digest : ${report.contentDigestSha256}`);
console.log("================================================================================");

for (const vec of report.vectors) {
  console.log(
    `[${vec.passed ? "PASS" : "FAIL"}] ${vec.vectorId} — ${vec.title}`
  );
  console.log(`       Expected: ${vec.expected}`);
  console.log(`       Observed: ${vec.observed}`);
}

if (schemaErrors.length > 0) {
  console.error("\nFAIL: op-conformance/4.0 failed Draft 2020-12 schema validation:");
  for (const err of schemaErrors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(
  `\nOverall: ${report.overallStatus} (${report.passedVectors}/${report.totalVectors} vectors passed)`
);

if (process.argv.includes("--json")) {
  console.log("\n" + prettyJsonStringify(report));
}

if (report.overallStatus !== "CONFORMANT") {
  process.exit(1);
}
