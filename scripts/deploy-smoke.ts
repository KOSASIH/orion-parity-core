/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V18.0 CLI Public Deployment Smoke Verifier (`pnpm run deploy:smoke`).
 * Offline-safe by default (`--local-dist`, scanning `web/dist` or `dist`).
 * Optional live HTTP check via `--url=https://orion-parity-core.vercel.app`.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  DEFAULT_DEPLOY_TARGET_URL,
  type DeployAssetInput,
  evaluateDeploySmoke,
  runLiveUrlDeploySmoke,
} from "../packages/deploy-smoke/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

const TEXT_EXTENSIONS = [
  ".html",
  ".js",
  ".mjs",
  ".cjs",
  ".css",
  ".json",
  ".txt",
  ".webmanifest",
  ".svg",
];

function collectBuiltAssets(rootDir: string, baseDir = rootDir): DeployAssetInput[] {
  const assets: DeployAssetInput[] = [];
  for (const entry of readdirSync(rootDir)) {
    const fullPath = join(rootDir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      assets.push(...collectBuiltAssets(fullPath, baseDir));
      continue;
    }
    const lower = entry.toLowerCase();
    const isEnvFile = lower === ".env" || (lower.startsWith(".env.") && !lower.endsWith(".example"));
    const isTextAsset = TEXT_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!isEnvFile && !isTextAsset) continue;
    if (stat.size > 5_000_000) continue;
    const relPath = fullPath.slice(baseDir.length + 1).replace(/\\/g, "/");
    assets.push({
      path: relPath,
      content: readFileSync(fullPath, "utf8"),
    });
  }
  return assets.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

function readVercelSecurityHeaders(cwd: string): Record<string, string> | undefined {
  const vercelPath = resolve(cwd, "vercel.json");
  if (!existsSync(vercelPath)) return undefined;
  try {
    const parsed = JSON.parse(readFileSync(vercelPath, "utf8")) as {
      headers?: ReadonlyArray<{
        source?: string;
        headers?: ReadonlyArray<{ key?: string; value?: string }>;
      }>;
    };
    const headerMap: Record<string, string> = {};
    for (const rule of parsed.headers ?? []) {
      for (const pair of rule.headers ?? []) {
        if (typeof pair.key === "string" && typeof pair.value === "string") {
          headerMap[pair.key] = pair.value;
        }
      }
    }
    return Object.keys(headerMap).length > 0 ? headerMap : undefined;
  } catch {
    return undefined;
  }
}

async function run(): Promise<void> {
  const cwd = process.cwd();
  const urlArg = process.argv.find((arg) => arg.startsWith("--url="));
  const distArg = process.argv.find((arg) => arg.startsWith("--dist-dir="));
  const jsonOutput = process.argv.includes("--json");

  const schema = JSON.parse(
    readFileSync(resolve(cwd, "schemas/op-deploy-smoke-18.0.schema.json"), "utf8")
  ) as Parameters<typeof validateAgainstSchema>[1];

  let report;
  if (urlArg) {
    const targetUrl = urlArg.slice("--url=".length).trim() || DEFAULT_DEPLOY_TARGET_URL;
    report = await runLiveUrlDeploySmoke(targetUrl);
  } else {
    const preferredDist = distArg
      ? resolve(cwd, distArg.slice("--dist-dir=".length).trim())
      : existsSync(resolve(cwd, "web/dist"))
        ? resolve(cwd, "web/dist")
        : resolve(cwd, "dist");

    if (!existsSync(preferredDist)) {
      console.error(`FAIL: Built bundle directory not found: ${preferredDist}`);
      console.error("Run `pnpm run web:build` before `pnpm run deploy:smoke --local-dist`.");
      process.exit(1);
    }

    const assets = collectBuiltAssets(preferredDist);
    const headers = readVercelSecurityHeaders(cwd);
    const displayTarget = preferredDist.startsWith(cwd)
      ? preferredDist.slice(cwd.length + 1).replace(/\\/g, "/")
      : preferredDist;

    report = evaluateDeploySmoke({
      target: displayTarget,
      targetKind: "LOCAL_DIST",
      sourceLabel: "SANDBOX_DETERMINISTIC",
      assets,
      headers,
      strictHeaders: Boolean(headers),
    });
  }

  const schemaErrors = validateAgainstSchema(report, schema);

  console.log("================================================================================");
  console.log(` ORION-PARITY Deployment Smoke Verifier (op-deploy-smoke/18.0) | ${EXECUTION_MODE}`);
  console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Target: ${report.target}`);
  console.log("================================================================================");
  console.log(`Source Label / Kind              : ${report.sourceLabel} / ${report.targetKind}`);
  console.log(`Assets Scanned                   : ${String(report.assetsScanned)}`);
  console.log(`Boundary Markers                 : ${report.markersChecked.map((m) => `${m.marker}=${String(m.present)}`).join(" | ")}`);
  console.log(`Security Headers                 : ${report.securityHeaders.map((h) => `${h.header}:${h.status}`).join(" | ")}`);
  console.log(`Secret / Float Findings          : ${String(report.secretScanFindings.length)} / ${String(report.floatScanFindings.length)}`);
  console.log(`Schema Valid (op-deploy-smoke)   : ${schemaErrors.length === 0 ? "PASS" : "FAIL"}`);
  console.log(`Digest SHA-256                   : ${report.contentDigestSha256}`);

  if (report.findings.length > 0) {
    console.log("Findings:");
    for (const f of report.findings) {
      console.log(`  - [${f.code}] ${f.target}: ${f.detail}`);
    }
  }

  if (jsonOutput) {
    console.log("\n" + prettyJsonStringify(report));
  }

  if (schemaErrors.length > 0) {
    console.error("\nFAIL: op-deploy-smoke/18.0 schema validation failed:");
    for (const err of schemaErrors) console.error(`  - ${err}`);
    process.exit(1);
  }

  console.log(`\nOverall: DEPLOY SMOKE ${report.overallStatus}`);
  if (report.overallStatus === "FAIL") {
    process.exit(1);
  }
}

run().catch((err: unknown) => {
  console.error("FAIL: deploy:smoke threw an unexpected error:", err);
  process.exit(1);
});
