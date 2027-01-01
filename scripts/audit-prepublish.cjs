/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * Cross-platform pre-publication audit script (`node scripts/audit-prepublish.cjs`).
 * Zero dependencies; compatible with macOS, Linux, Git Bash, WSL, and Windows PowerShell.
 * Node.js >= 20 required.
 */

"use strict";

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const MAX_SCAN_BYTES = 2_000_000;
const ENV_FILE_RE = /(^|\/)\.env(\..+)?$/;
const CODE_FILE_RE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const TEST_FILE_RE = /\.(test|spec)\.(ts|tsx|js|jsx|mjs|cjs)$/;
const FLOAT_CALL_RE = /\b(parseFloat|Math\.round)\s*\(/;
const DIRECT_SIGNING_TRUE_RE = /aiDirectSigning\s*:\s*true/;

const SECRET_PATTERNS = [
  { name: "PRIVATE_KEY_BLOCK", regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/ },
  { name: "GITHUB_CLASSIC_TOKEN", regex: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/ },
  { name: "GITHUB_FINE_GRAINED_TOKEN", regex: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },
  { name: "AWS_ACCESS_KEY_ID", regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "GOOGLE_API_KEY", regex: /\bAIza[0-9A-Za-z\-_]{35}\b/ },
  { name: "SECRET_KEY_PREFIX", regex: /\bsk-[A-Za-z0-9]{20,}\b/ },
];

const REQUIRED_CONSTANTS = [
  "SIMULATION / SANDBOX",
  "AI_DIRECT_SIGNING = false",
  "1_000_000n",
  "314_159_000_000n",
  "16_000n",
  "10_000n",
];

function listTrackedFiles(cwd) {
  const stdout = execFileSync("git", ["ls-files", "-z"], {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout
    .split("\0")
    .filter((entry) => entry.length > 0)
    .map((entry) => entry.replace(/\\/g, "/"));
}

function main() {
  const cwd = process.cwd();
  let files;

  try {
    files = listTrackedFiles(cwd);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error(`ERROR: Failed to list tracked files via git ls-files: ${detail}`);
    process.exit(1);
  }

  const failures = [];
  const foundConstants = new Set();

  for (const relPath of files) {
    if (ENV_FILE_RE.test(relPath) && !relPath.endsWith(".example")) {
      failures.push(`[TRACKED_ENV] ${relPath}:1 Disallowed tracked .env file`);
    }

    const absPath = path.join(cwd, relPath);
    let stat;
    try {
      stat = fs.statSync(absPath);
    } catch {
      continue;
    }

    if (!stat.isFile() || stat.size > MAX_SCAN_BYTES) {
      continue;
    }

    let rawBuffer;
    try {
      rawBuffer = fs.readFileSync(absPath);
    } catch {
      continue;
    }

    if (rawBuffer.includes(0)) {
      continue;
    }

    const content = rawBuffer.toString("utf8");
    const lines = content.split(/\r?\n/);

    const isCodeFile = CODE_FILE_RE.test(relPath);
    const isTestFile = TEST_FILE_RE.test(relPath);
    const isStrictFloatScope =
      relPath.startsWith("packages/") || relPath.startsWith("web/src/");

    if (isCodeFile) {
      for (const constant of REQUIRED_CONSTANTS) {
        if (!foundConstants.has(constant) && content.includes(constant)) {
          foundConstants.add(constant);
        }
      }
    }

    for (let idx = 0; idx < lines.length; idx += 1) {
      const line = lines[idx];
      const lineNumber = idx + 1;

      for (const pattern of SECRET_PATTERNS) {
        if (pattern.regex.test(line)) {
          failures.push(
            `[SECRET:${pattern.name}] ${relPath}:${String(lineNumber)} Potential secret pattern detected`
          );
        }
      }

      if (isCodeFile && !isTestFile) {
        if (isStrictFloatScope && FLOAT_CALL_RE.test(line)) {
          failures.push(
            `[FLOAT_FORBIDDEN] ${relPath}:${String(lineNumber)} Disallowed floating-point call`
          );
        }
        if (DIRECT_SIGNING_TRUE_RE.test(line)) {
          failures.push(
            `[DIRECT_SIGNING_TRUE] ${relPath}:${String(lineNumber)} Disallowed direct AI signing flag`
          );
        }
      }
    }
  }

  for (const constant of REQUIRED_CONSTANTS) {
    if (!foundConstants.has(constant)) {
      failures.push(
        `[MISSING_CONSTANT] repository:0 Required canonical constant not found: ${constant}`
      );
    }
  }

  if (failures.length > 0) {
    console.error(`AUDIT PRA-PUBLIKASI GAGAL (${String(failures.length)} temuan pada ${String(files.length)} berkas terlacak):`);
    for (const item of failures) {
      console.error(`  - ${item}`);
    }
    process.exit(1);
  }

  console.log(
    `AUDIT PRA-PUBLIKASI LOLOS (${String(files.length)} berkas terlacak diperiksa).`
  );
  process.exit(0);
}

main();
