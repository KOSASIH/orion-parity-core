/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V20.0 CLI Post-Build Client Bundle Hygiene Auditor (`pnpm run bundle:audit`).
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
} from "../packages/shared/src/index.ts";
import {
  auditClientBundle,
  type BundleAssetInput,
  ERR_BUNDLE_SECRET_LEAK,
  formatBytesBigInt,
} from "../packages/bundle-auditor/src/index.ts";

function collectBuiltAssets(rootDir: string, currentDir = rootDir): BundleAssetInput[] {
  const out: BundleAssetInput[] = [];
  for (const name of readdirSync(currentDir).sort()) {
    const full = join(currentDir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...collectBuiltAssets(rootDir, full));
      continue;
    }
    const relPath = full.slice(rootDir.length + 1).replace(/\\/g, "/");
    const isText =
      /\.(html|js|mjs|cjs|css|json|txt|svg|map)$/i.test(name) ||
      /(^|\/)\.env(\..+)?$/i.test(relPath);
    out.push({
      path: relPath,
      content: isText && st.size <= 10_000_000 ? readFileSync(full, "utf8") : "",
      byteLength: BigInt(st.size),
    });
  }
  return out;
}

function run(): void {
  const cwd = process.cwd();
  const dirArg = process.argv.find((a) => a.startsWith("--dir="));
  const targetDir = resolve(cwd, dirArg ? dirArg.slice("--dir=".length) : "web/dist");

  if (!existsSync(targetDir)) {
    console.error(`Missing compiled web output directory: ${targetDir}. Run web:build first.`);
    process.exit(1);
  }

  const assets = collectBuiltAssets(targetDir);
  const report = auditClientBundle(assets);

  // Dynamic negative self-check proving leaked key patterns are caught
  const syntheticToken = ["gh", "p_", "A".repeat(24)].join("");
  const neg = auditClientBundle([
    { path: "assets/leaky.js", content: `const t="${syntheticToken}";` },
  ]);
  const leakBlocked = neg.findings.some((f) => f.code === ERR_BUNDLE_SECRET_LEAK);

  console.log("================================================================================");
  console.log(` ORION-PARITY Client Bundle Hygiene Auditor (op-bundle-audit/20.0) | ${EXECUTION_MODE}`);
  console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Digest: ${report.contentDigestSha256}`);
  console.log("================================================================================");
  console.log(`Target Directory                 : ${dirArg ? dirArg.slice("--dir=".length) : "web/dist"}`);
  console.log(`Assets Scanned                   : ${String(report.assetsScanned)}`);
  console.log(`Total Output Bytes (BigInt)      : ${report.totalBytes} B (${formatBytesBigInt(BigInt(report.totalBytes))})`);
  console.log(`Largest Asset                    : ${report.largestAssetPath} (${formatBytesBigInt(BigInt(report.largestAssetBytes))})`);
  console.log(`Chunk Threshold (BigInt)         : ${report.chunkWarningThresholdBytes} B`);
  console.log(`Errors / Warnings                : ${String(report.errorCount)} / ${String(report.warningCount)}`);
  console.log(`Guard: leaked secret token       : ${leakBlocked ? "BLOCKED (ERR_BUNDLE_SECRET_LEAK)" : "FAILED"}`);

  for (const f of report.findings) {
    console.log(`  - [${f.severity}] ${f.code} (${f.assetPath}): ${f.message}`);
  }

  if (!report.passed || !leakBlocked) {
    console.error("Overall: CLIENT BUNDLE HYGIENE AUDIT FAILED");
    process.exit(1);
  }
  console.log("Overall: CLIENT BUNDLE HYGIENE AUDIT (V20.0) VERIFIED");
}

run();
