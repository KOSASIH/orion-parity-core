/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Verifier SDK runner (`pnpm run sdk:verify`).
 * Accepts one or more JSON fixture paths and emits deterministic SDK verdicts.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  type DepositTagInput,
  reconcileDualBooks,
  verifyDepositTag,
  verifyEnvelopeDigest,
} from "../packages/verifier-sdk/src/index.ts";
import type { DualLedgerState } from "../packages/dual-ledger/src/index.ts";
import type { OpEnvelopeV1 } from "../packages/pq-attest/src/index.ts";

const defaultFixtures = [
  "fixtures/deposit-tag-cb.json",
  "fixtures/deposit-tag-mixed-ncb.json",
  "fixtures/deposit-tag-reserve-deficit.json",
];

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const targets = args.length > 0 ? args : defaultFixtures;

console.log(
  `ORION-PARITY Verifier SDK CLI | EXECUTION_MODE=${EXECUTION_MODE} | AI_DIRECT_SIGNING=${String(AI_DIRECT_SIGNING)}`
);

let hasFailure = false;

for (const relPath of targets) {
  const fullPath = resolve(process.cwd(), relPath);
  const raw = readFileSync(fullPath, "utf8");
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    console.error(`FAIL ${relPath}: Invalid JSON fixture`);
    hasFailure = true;
    continue;
  }

  let result;
  if (
    parsed.fixtureType !== "depositTag" &&
    parsed.schema === "op-envelope/1.0" &&
    Boolean(parsed.quorum)
  ) {
    result = verifyEnvelopeDigest(parsed as unknown as OpEnvelopeV1);
  } else if (Array.isArray(parsed.entries)) {
    result = reconcileDualBooks(parsed as unknown as DualLedgerState);
  } else {
    result = verifyDepositTag(parsed as unknown as DepositTagInput);
  }

  console.log(`\n--- Fixture: ${relPath} ---`);
  console.log(prettyJsonStringify(result));

  if (result.verdict === "REJECT_TAMPERED_LINEAGE") {
    hasFailure = true;
  }
}

if (hasFailure) {
  process.exit(1);
}
