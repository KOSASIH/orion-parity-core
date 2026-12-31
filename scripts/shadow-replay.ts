/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Zero-Downtime Shadow Replay Runner (`pnpm run shadow:replay`).
 * Mirrors legacy traffic in read-only shadow mode and verifies immutability,
 * aiDirectSigning: false, and deterministic parity diff verdicts.
 */

import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  createSampleLegacyShadowEvents,
  replayShadowTraffic,
} from "../packages/shadow-gateway/src/index.ts";

const events = createSampleLegacyShadowEvents();
const report = replayShadowTraffic(events);

console.log("================================================================================");
console.log(` ORION-PARITY Shadow Migration Gateway (V5.0) | ${EXECUTION_MODE}`);
console.log(` shadowReadOnly: ${String(report.shadowReadOnly)} | AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)}`);
console.log(` Digest: ${report.contentDigestSha256}`);
console.log("================================================================================");

if (report.aiDirectSigning !== false) {
  console.error("FAIL: aiDirectSigning violation detected in shadow report.");
  process.exit(1);
}
if (!report.inputImmutabilityVerified || report.upstreamMutated !== false) {
  console.error("FAIL: Source shadow fixture was mutated during replay.");
  process.exit(1);
}

for (const rec of report.records) {
  console.log(
    `[${rec.diffCode.padEnd(28)}] ${rec.eventId} (${rec.jurisdiction} / ${rec.targetRail})`
  );
  console.log(
    `       Legacy=${rec.legacyClass} -> Orion=${rec.orionClass} (${rec.orionDiodeState}) | FiatAllowed: ${String(rec.legacyAllowsFiatPayout)} -> ${String(rec.orionAllowsFiatPayout)}`
  );
  console.log(`       Reason: ${rec.reason}`);
}

console.log(
  `\nSummary: Total=${report.totalEvents} | Match=${report.exactMatches} | TaintDowngrade=${report.taintDowngrades} | ReserveHold=${report.reserveHolds} | RailAlert=${report.railSeparationAlerts}`
);
console.log(`Input Immutability Verified: ${String(report.inputImmutabilityVerified)}`);

if (process.argv.includes("--json")) {
  console.log("\n" + prettyJsonStringify(report));
}

console.log("\nOverall: SHADOW REPLAY PASSED (READ-ONLY, ZERO UPSTREAM MUTATION)");
