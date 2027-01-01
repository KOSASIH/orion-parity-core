/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V11.0 CLI Ecosystem Bridge (`pnpm run ecosystem:bridge -- --profile=<pidualtx|aether-pi|stable-revoluter|custom>`).
 * Validates sample or user-supplied JSON payloads into canonical CB/NCB journals
 * and op-envelope/1.0 records. Exits 1 on promotion bypass, float contamination,
 * reserve shortfall, or forged aiDirectSigning=true.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  type BridgeProfile,
  getSampleBridgePayload,
  isValidBridgeProfile,
  translateEcosystemPayload,
} from "../packages/ecosystem-bridge/src/index.ts";
import { computeBookTrialBalance } from "../packages/dual-ledger/src/index.ts";

function resolveSafeFile(arg: string): string {
  const baseDir = resolve(process.cwd());
  const full = resolve(baseDir, arg);
  if (!full.startsWith(baseDir + sep) && full !== baseDir) {
    throw new Error(`Input path escapes repository root and is rejected: "${arg}".`);
  }
  if (!existsSync(full)) {
    throw new Error(`Input payload file not found: "${arg}".`);
  }
  return full;
}

function run(): void {
  const args = process.argv.slice(2).filter((a) => a !== "--");
  const emitJson = args.includes("--json");
  const profileArg = args.find((a) => a.startsWith("--profile="))?.slice("--profile=".length) ?? "pidualtx";
  const fileArg = args.find((a) => a.startsWith("--file="))?.slice("--file=".length);

  if (!isValidBridgeProfile(profileArg)) {
    console.error(
      `FAIL: Unknown --profile="${profileArg}". Expected pidualtx | aether-pi | stable-revoluter | custom.`
    );
    process.exit(1);
  }
  const profile: BridgeProfile = profileArg;
  const rawPayload = fileArg
    ? readFileSync(resolveSafeFile(fileArg), "utf8")
    : getSampleBridgePayload(profile);

  const result = translateEcosystemPayload(profile, rawPayload, { epoch: 11 });
  const cbBal = computeBookTrialBalance(result.ledger, "CB");
  const ncbBal = computeBookTrialBalance(result.ledger, "NCB");

  console.log("================================================================================");
  console.log(` ORION-PARITY Ecosystem Bridge (V11.0) | ${EXECUTION_MODE}`);
  console.log(` Profile: ${result.profile} | AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)}`);
  console.log("================================================================================");
  console.log(`Batch ID               : ${result.batchId}`);
  console.log(`Legs Translated        : ${result.legCount} (${result.totalAmountMicroPi} μPI)`);
  console.log(`Tainted Input          : ${result.taintedInputMicroPi} μPI`);
  console.log(`Mixed-Batch Taint      : ${String(result.mixedBatchTaintTriggered)}`);
  console.log(`Final Classification   : ${result.finalBatchClass} / ${result.finalDiodeState}`);
  console.log(`Reserve Coverage       : ${result.reserveCoverageBps} bps (${result.circuitBreakerState})`);
  console.log(`Dual-Book Balanced     : CB=${String(cbBal.balanced)}, NCB=${String(ncbBal.balanced)}`);
  console.log(`Content Digest SHA-256 : ${result.contentDigestSha256}`);

  if (emitJson) {
    console.log("\n" + prettyJsonStringify(result));
  }

  if (
    !result.ok ||
    result.aiDirectSigning !== false ||
    !cbBal.balanced ||
    !ncbBal.balanced
  ) {
    console.error(
      `\nFAIL: Bridge rejected payload [${result.errorCode ?? "ERR_INVARIANT"}]: ${result.errorMessage ?? "invariant check failed"}`
    );
    process.exit(1);
  }

  console.log("\nOverall: ECOSYSTEM BRIDGE TRANSLATION VERIFIED");
}

try {
  run();
} catch (err) {
  console.error("FAIL:", err instanceof Error ? err.message : String(err));
  process.exit(1);
}
