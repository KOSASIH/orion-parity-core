/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V19.0 CLI Deterministic Release Notes Compiler (`pnpm run release:notes`).
 * Prints deterministic EN / ID Markdown release notes strictly from verified
 * repository facts to stdout without mutating tracked files unless --out=...
 * is explicitly passed.
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  type LanguageCode,
  sha256Hex,
} from "../packages/shared/src/index.ts";
import { compileReleaseNotes } from "../packages/release-notes-compiler/src/index.ts";

function run(): void {
  const cwd = process.cwd();
  const schemasDir = resolve(cwd, "schemas");
  const examplesDir = resolve(cwd, "examples");

  const schemaBlobs = readdirSync(schemasDir)
    .filter((name) => name.endsWith(".json"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((name) => ({
      path: `schemas/${name}`,
      sha256: sha256Hex(readFileSync(resolve(schemasDir, name), "utf8")),
    }));

  const fixtureFiles = readdirSync(examplesDir)
    .filter((name) => name.startsWith("bridge-") && name.endsWith(".json"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const langArg = process.argv.find((a) => a.startsWith("--lang="));
  const outArg = process.argv.find((a) => a.startsWith("--out="));
  const langValue = (langArg?.slice("--lang=".length).toUpperCase() ?? "BOTH");

  const enNotes = compileReleaseNotes(
    { version: "V19.0.0", schemaBlobs, fixtureFiles },
    "EN"
  );
  const idNotes = compileReleaseNotes(
    { version: "V19.0.0", schemaBlobs, fixtureFiles },
    "ID"
  );

  const selected: LanguageCode | "BOTH" =
    langValue === "EN" ? "EN" : langValue === "ID" ? "ID" : "BOTH";

  const output =
    selected === "EN"
      ? enNotes.markdown
      : selected === "ID"
        ? idNotes.markdown
        : `${enNotes.markdown}\n---\n\n${idNotes.markdown}`;

  if (outArg) {
    const outPath = resolve(cwd, outArg.slice("--out=".length).trim());
    writeFileSync(outPath, output, "utf8");
    console.log(
      `Wrote deterministic release notes (${selected}) to ${outPath} | EN digest=${enNotes.contentDigestSha256} | ID digest=${idNotes.contentDigestSha256}`
    );
    return;
  }

  process.stdout.write(output);
  process.stderr.write(
    `[release:notes] ${EXECUTION_MODE} | AI_DIRECT_SIGNING=${String(AI_DIRECT_SIGNING)} | schemas=${String(schemaBlobs.length)} | fixtures=${String(fixtureFiles.length)} | capsule=${enNotes.capsuleDigestSha256.slice(0, 16)}...\n`
  );
}

run();
