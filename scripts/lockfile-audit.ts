/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V20.0 CLI Lockfile & Manifest Supply-Chain Auditor (`pnpm run lockfile:audit`).
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
} from "../packages/shared/src/index.ts";
import {
  auditLockfileSupplyChain,
  ERR_LOCKFILE_INSECURE_SOURCE,
  ERR_LOCKFILE_WILDCARD_RANGE,
  type WorkspaceManifestInput,
} from "../packages/lockfile-auditor/src/index.ts";

function collectWorkspaceManifests(cwd: string): WorkspaceManifestInput[] {
  const manifests: WorkspaceManifestInput[] = [];
  const rootPkg = resolve(cwd, "package.json");
  if (existsSync(rootPkg)) {
    manifests.push({ path: "package.json", rawJson: readFileSync(rootPkg, "utf8") });
  }
  const webPkg = resolve(cwd, "web/package.json");
  if (existsSync(webPkg)) {
    manifests.push({ path: "web/package.json", rawJson: readFileSync(webPkg, "utf8") });
  }
  const packagesDir = resolve(cwd, "packages");
  if (existsSync(packagesDir)) {
    for (const entry of readdirSync(packagesDir).sort()) {
      const pkgPath = resolve(packagesDir, entry, "package.json");
      if (existsSync(pkgPath)) {
        manifests.push({
          path: `packages/${entry}/package.json`,
          rawJson: readFileSync(pkgPath, "utf8"),
        });
      }
    }
  }
  return manifests;
}

function run(): void {
  const cwd = process.cwd();
  const lockfilePath = resolve(cwd, "pnpm-lock.yaml");
  const lockfileText = existsSync(lockfilePath)
    ? readFileSync(lockfilePath, "utf8")
    : null;
  const manifests = collectWorkspaceManifests(cwd);

  const report = auditLockfileSupplyChain({
    lockfileText,
    lockfileName: "pnpm-lock.yaml",
    manifests,
  });

  // Negative self-checks proving supply-chain guards reject insecure inputs
  const negHttp = auditLockfileSupplyChain({
    lockfileText: "tarball: http://insecure.example/pkg-1.0.0.tgz\n",
    manifests: [],
  });
  const negWildcard = auditLockfileSupplyChain({
    lockfileText: "specifier: '*'\n",
    manifests: [],
  });
  const httpBlocked = negHttp.findings.some((f) => f.code === ERR_LOCKFILE_INSECURE_SOURCE);
  const wildcardBlocked = negWildcard.findings.some((f) => f.code === ERR_LOCKFILE_WILDCARD_RANGE);

  console.log("================================================================================");
  console.log(` ORION-PARITY Lockfile Supply-Chain Auditor (op-lockfile-audit/20.0) | ${EXECUTION_MODE}`);
  console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Digest: ${report.contentDigestSha256}`);
  console.log("================================================================================");
  console.log(`Lockfile Present                 : ${String(report.lockfilePresent)} (lines=${String(report.linesScanned)})`);
  console.log(`Workspace Manifests Checked      : ${String(report.manifestsChecked)}`);
  console.log(`Errors / Info Findings           : ${String(report.errorCount)} / ${String(report.infoCount)}`);
  console.log(`Guard: http:// tarball source    : ${httpBlocked ? "BLOCKED (ERR_LOCKFILE_INSECURE_SOURCE)" : "FAILED"}`);
  console.log(`Guard: wildcard '*' range        : ${wildcardBlocked ? "BLOCKED (ERR_LOCKFILE_WILDCARD_RANGE)" : "FAILED"}`);

  for (const f of report.findings) {
    console.log(`  - [${f.severity}] ${f.code} (${f.source}:${String(f.line)}): ${f.message}`);
  }

  if (!report.passed || !httpBlocked || !wildcardBlocked) {
    console.error("Overall: LOCKFILE SUPPLY-CHAIN AUDIT FAILED");
    process.exit(1);
  }
  console.log("Overall: LOCKFILE SUPPLY-CHAIN AUDIT (V20.0) VERIFIED");
}

run();
