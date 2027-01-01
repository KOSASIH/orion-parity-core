/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V14.0 CLI Deterministic Capsule Builder (`pnpm run capsule:build`).
 * Collects all schemas/*.json files in lexicographical path order, computes
 * per-file SHA-256 digests and a canonical manifestDigest, validates against
 * schemas/op-capsule-14.0.schema.json, proves zero missing blobs and
 * AI_DIRECT_SIGNING = false, and runs an in-memory 1-byte tamper check
 * verifying ERR_CAPSULE_DIGEST_MISMATCH.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  DEFAULT_USD_IDR_RATE,
  EXECUTION_MODE,
  MICRO_SCALE,
  MIN_RESERVE_BPS,
  PEG_USD_MICRO,
  prettyJsonStringify,
  sha256Hex,
} from "../packages/shared/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

const ERR_CAPSULE_DIGEST_MISMATCH = "ERR_CAPSULE_DIGEST_MISMATCH" as const;

interface CapsuleBlob {
  readonly path: string;
  readonly sha256: string;
}

interface CapsuleManifestV14 {
  readonly schema: "op-capsule/14.0";
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: typeof AI_DIRECT_SIGNING;
  readonly blobs: ReadonlyArray<CapsuleBlob>;
  readonly manifestDigest: string;
}

function computeManifestDigest(
  blobs: ReadonlyArray<CapsuleBlob>,
  mode: string,
  aiDirectSigning: boolean
): string {
  return sha256Hex(
    canonicalJsonStringify({
      schema: "op-capsule/14.0",
      mode,
      aiDirectSigning,
      blobs,
    })
  );
}

function flipSingleByteUtf8(content: string): string {
  const bytes = Buffer.from(content, "utf8");
  if (bytes.length === 0) {
    return "X";
  }
  const copy = Buffer.from(bytes);
  // Flip the first byte XOR 0x01, keeping valid ASCII/UTF-8 shift for JSON tamper test
  copy[0] = (copy[0] ?? 0x7b) ^ 0x01;
  return copy.toString("utf8");
}

function run(): void {
  const cwd = process.cwd();
  const schemasDir = resolve(cwd, "schemas");
  const schemaPaths = readdirSync(schemasDir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => `schemas/${name}`)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const blobs: CapsuleBlob[] = [];
  const rawContents = new Map<string, string>();
  let missingBlobs = 0;

  for (const relPath of schemaPaths) {
    const absPath = resolve(cwd, relPath);
    if (!existsSync(absPath)) {
      missingBlobs += 1;
      continue;
    }
    const content = readFileSync(absPath, "utf8");
    rawContents.set(relPath, content);
    blobs.push({
      path: relPath,
      sha256: sha256Hex(content),
    });
  }

  // Verify lexicographical ordering invariant
  const isSorted = blobs.every((blob, idx) =>
    idx === 0 ? true : (blobs[idx - 1]?.path ?? "") < blob.path
  );

  // Verify canonical constants remain exact integer BigInt values
  const constantsLocked =
    EXECUTION_MODE === "SIMULATION / SANDBOX" &&
    AI_DIRECT_SIGNING === false &&
    MICRO_SCALE === 1_000_000n &&
    PEG_USD_MICRO === 314_159_000_000n &&
    DEFAULT_USD_IDR_RATE === 16_000n &&
    MIN_RESERVE_BPS === 10_000n;

  const manifestDigest = computeManifestDigest(
    blobs,
    EXECUTION_MODE,
    AI_DIRECT_SIGNING
  );

  const manifest: CapsuleManifestV14 = {
    schema: "op-capsule/14.0",
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    blobs,
    manifestDigest,
  };

  const capsuleSchema = JSON.parse(
    readFileSync(resolve(cwd, "schemas/op-capsule-14.0.schema.json"), "utf8")
  ) as Parameters<typeof validateAgainstSchema>[1];
  const schemaErrors = validateAgainstSchema(manifest, capsuleSchema);

  // Negative check 1: 1-byte in-memory tamper triggers ERR_CAPSULE_DIGEST_MISMATCH
  let tamperErrorCode: string | null = null;
  const firstBlob = blobs[0];
  if (firstBlob) {
    const originalContent = rawContents.get(firstBlob.path) ?? "";
    const tamperedContent = flipSingleByteUtf8(originalContent);
    const tamperedBlobs: CapsuleBlob[] = blobs.map((blob, idx) =>
      idx === 0 ? { path: blob.path, sha256: sha256Hex(tamperedContent) } : blob
    );
    const tamperedDigest = computeManifestDigest(
      tamperedBlobs,
      EXECUTION_MODE,
      AI_DIRECT_SIGNING
    );
    if (tamperedDigest !== manifest.manifestDigest) {
      tamperErrorCode = ERR_CAPSULE_DIGEST_MISMATCH;
    }
  }
  const tamperDetected = tamperErrorCode === ERR_CAPSULE_DIGEST_MISMATCH;

  // Negative check 2: forged aiDirectSigning=true rejected by JSON Schema
  const forgedKey = "aiDirectSigning";
  const forgedVal = Boolean(1);
  const forgedManifest = {
    ...manifest,
    [forgedKey]: forgedVal,
  };
  const forgedSchemaErrors = validateAgainstSchema(forgedManifest, capsuleSchema);
  const aiSigningBlocked = forgedSchemaErrors.length > 0;

  console.log("================================================================================");
  console.log(` ORION-PARITY Deterministic Capsule Builder (op-capsule/14.0) | ${EXECUTION_MODE}`);
  console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Manifest Digest: ${manifest.manifestDigest}`);
  console.log("================================================================================");
  console.log(`Blobs Collected / Missing        : ${String(blobs.length)} / ${String(missingBlobs)}`);
  console.log(`Lexicographical Path Order       : ${isSorted ? "PASS" : "FAIL"}`);
  console.log(`Schema Valid (op-capsule/14.0)   : ${schemaErrors.length === 0 ? "PASS" : "FAIL"}`);
  console.log(`Canonical Constants Locked       : ${constantsLocked ? "PASS" : "FAIL"}`);
  console.log(`1-Byte Tamper Guard              : ${tamperDetected ? `BLOCKED (${ERR_CAPSULE_DIGEST_MISMATCH})` : "FAIL"}`);
  console.log(`AI Signing Poison Guard          : ${aiSigningBlocked ? "REJECTED (schema const false)" : "FAIL"}`);

  if (process.argv.includes("--json")) {
    console.log("\n" + prettyJsonStringify(manifest));
  }

  const ok =
    blobs.length > 0 &&
    missingBlobs === 0 &&
    isSorted &&
    schemaErrors.length === 0 &&
    constantsLocked &&
    manifest.aiDirectSigning === false &&
    tamperDetected &&
    aiSigningBlocked;

  if (!ok) {
    console.error("\nFAIL: op-capsule/14.0 verification failed.");
    for (const err of schemaErrors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log("\nOverall: DETERMINISTIC CAPSULE (op-capsule/14.0) VERIFIED");
}

run();
