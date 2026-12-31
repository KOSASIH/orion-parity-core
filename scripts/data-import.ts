/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V10.0 CLI Real Dataset Importer (`pnpm run data:import -- <file>`).
 * Validates CSV/JSON transaction logs into isolated CB/NCB double-entry books,
 * enforces parity-diode irreversible taint, computes ZK-MLN Merkle root and
 * arbitrage-guard cycle report, and exits 1 on invalid format, floating-point
 * contamination, or invariant failure.
 */

import { existsSync, readFileSync } from "node:fs";
import { basename, resolve, sep } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  createSampleDatasetCsv,
  parseAndValidateDataset,
} from "../packages/dataset-importer/src/index.ts";
import { computeBookTrialBalance } from "../packages/dual-ledger/src/index.ts";

function resolveSafeInputPath(arg: string): string {
  const baseDir = resolve(process.cwd());
  const resolved = resolve(baseDir, arg);
  if (!resolved.startsWith(baseDir + sep) && resolved !== baseDir) {
    throw new Error(`Input path escapes repository root and is rejected: "${arg}".`);
  }
  if (!existsSync(resolved)) {
    throw new Error(`Input dataset file not found: "${arg}".`);
  }
  return resolved;
}

function run(): void {
  const rawArgs = process.argv.slice(2).filter((a) => a !== "--");
  const emitJson = rawArgs.includes("--json");
  const fileArg = rawArgs.find((a) => !a.startsWith("--"));

  let rawContent: string;
  let sourceName: string;
  if (fileArg) {
    const fullPath = resolveSafeInputPath(fileArg);
    rawContent = readFileSync(fullPath, "utf8");
    sourceName = basename(fullPath);
  } else {
    rawContent = createSampleDatasetCsv();
    sourceName = "built-in-sample.csv";
  }

  // Guard against floating-point contamination flags or invalid JSON parse
  const report = parseAndValidateDataset(rawContent, "AUTO", {
    epoch: 10,
    fileName: sourceName,
  });

  const cbBalance = computeBookTrialBalance(report.ledger, "CB");
  const ncbBalance = computeBookTrialBalance(report.ledger, "NCB");

  console.log("================================================================================");
  console.log(` ORION-PARITY Dataset Importer (op-dataset-import/10.0) | ${EXECUTION_MODE}`);
  console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Provenance: ${report.provenanceLabel}`);
  console.log("================================================================================");
  console.log(`Source File          : ${report.sourceFileName} (${report.format})`);
  console.log(`Raw Input SHA-256    : ${report.rawInputSha256}`);
  console.log(`Rows Total / OK / Err: ${report.totalRows} / ${report.acceptedCount} / ${report.rejectedCount}`);
  console.log(`CB / NCB Classified  : ${report.cbCount} (${report.cbTotalMicroPi} μPI) / ${report.ncbCount} (${report.ncbTotalMicroPi} μPI)`);
  console.log(`Diode Taint Enforced : ${report.taintedDowngradeCount}`);
  console.log(`Dual-Book Balanced   : CB=${String(cbBalance.balanced)}, NCB=${String(ncbBalance.balanced)}`);
  console.log(`Arbitrage Verdict    : ${report.arbitrageReport.verdict}`);
  console.log(`ZK-MLN Merkle Root   : ${report.zkLineageRootSha256}`);
  console.log(`Report Digest SHA256 : ${report.reportDigestSha256}`);

  if (report.errors.length > 0) {
    console.error("\nRow Validation Errors:");
    for (const e of report.errors) {
      console.error(`  Row ${e.rowIndex} [${e.code}]: ${e.message}`);
    }
  }

  if (emitJson) {
    console.log("\n" + prettyJsonStringify(report));
  }

  if (
    report.aiDirectSigning !== false ||
    !cbBalance.balanced ||
    !ncbBalance.balanced ||
    report.rejectedCount > 0 ||
    report.acceptedCount === 0
  ) {
    console.error("\nFAIL: Dataset import rejected due to validation or invariant errors.");
    process.exit(1);
  }

  console.log("\nOverall: DATASET IMPORT VERIFIED (op-dataset-import/10.0)");
}

try {
  run();
} catch (err) {
  console.error("FAIL:", err instanceof Error ? err.message : String(err));
  process.exit(1);
}
