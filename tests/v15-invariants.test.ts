/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V15.0 Invariant & Property Tests:
 * - Deterministic WASM kernel adapter (zero float opcodes, SHA-256 pinning, bit-exact BigInt parity)
 * - Bounded-memory chunked stream verifier (op-stream-audit/15.0 schema & chunk-boundary invariance)
 * - Immutable policy-lock guard (blocks MIN_RESERVE_BPS, PEG_USD_MICRO, AI signing, promotion, rail mix)
 * - Lossless v1-v14 -> v15 localStorage state migrations and v13 rollback export
 */

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  PEG_USD_MICRO,
} from "../packages/shared/src/index.ts";
import {
  buildFloatTaintedTestWasm,
  instantiatePinnedWasmKernel,
  PINNED_WASM_KERNEL_BYTES,
  PINNED_WASM_KERNEL_SHA256,
  runKernelParitySuite,
  scanWasmBinaryForFloatOpcodes,
  sha256HexBytes,
} from "../packages/wasm-kernel-adapter/src/index.ts";
import {
  buildSampleStreamNdjson,
  stringToChunkedAsyncIterable,
  verifyArchiveStream,
  verifyStreamReceiptDigest,
} from "../packages/stream-verifier/src/index.ts";
import {
  evaluatePolicyDiff,
  inspectRepositoryPolicyArtifacts,
} from "../packages/policy-lock/src/index.ts";
import {
  createDefaultPersistedStateV1,
  createDefaultPersistedStateV2,
  createDefaultPersistedStateV3,
  createDefaultPersistedStateV4,
  createDefaultPersistedStateV5,
  createDefaultPersistedStateV6,
  createDefaultPersistedStateV7,
  createDefaultPersistedStateV8,
  createDefaultPersistedStateV9,
  createDefaultPersistedStateV10,
  createDefaultPersistedStateV11,
  createDefaultPersistedStateV12,
  createDefaultPersistedStateV13,
  createDefaultPersistedStateV14,
  exportV13RollbackSnapshot,
  migrateV1ToV15,
  migrateV2ToV15,
  migrateV3ToV15,
  migrateV4ToV15,
  migrateV5ToV15,
  migrateV6ToV15,
  migrateV7ToV15,
  migrateV8ToV15,
  migrateV9ToV15,
  migrateV10ToV15,
  migrateV11ToV15,
  migrateV12ToV15,
  migrateV13ToV15,
  migrateV14ToV15,
} from "../src/state.ts";
import { validateAgainstSchema } from "../scripts/validate-schema.ts";

test("V15.0 WASM Kernel: zero float opcodes, pinned SHA-256, bit-exact parity vs TS BigInt", () => {
  const scan = scanWasmBinaryForFloatOpcodes(PINNED_WASM_KERNEL_BYTES);
  assert.equal(scan.validWasmBinary, true);
  assert.equal(scan.floatOpcodeCount, 0);
  assert.equal(sha256HexBytes(PINNED_WASM_KERNEL_BYTES), PINNED_WASM_KERNEL_SHA256);

  const report = runKernelParitySuite({ throwOnDivergence: true });
  assert.equal(report.mode, EXECUTION_MODE);
  assert.equal(report.aiDirectSigning, AI_DIRECT_SIGNING);
  assert.equal(report.parityVerified, true);
  assert.equal(report.matchedVectors, report.totalVectors);
  assert.ok(report.totalVectors >= 14);

  // Unpinned bytes rejected
  const modified = new Uint8Array(PINNED_WASM_KERNEL_BYTES);
  modified[modified.length - 1] = (modified[modified.length - 1] ?? 0) ^ 0x01;
  assert.throws(
    () => instantiatePinnedWasmKernel(modified),
    (err: unknown) =>
      err instanceof Error &&
      "code" in err &&
      (err as { code?: string }).code === "ERR_WASM_DIGEST_MISMATCH"
  );

  // Float opcode injection rejected
  assert.throws(
    () => instantiatePinnedWasmKernel(buildFloatTaintedTestWasm()),
    (err: unknown) =>
      err instanceof Error &&
      "code" in err &&
      (err as { code?: string }).code === "ERR_WASM_FLOAT_OPCODE_FORBIDDEN"
  );

  // Single-unit output divergence rejected
  assert.throws(
    () =>
      runKernelParitySuite({
        throwOnDivergence: true,
        simulateTamperedWasmOutputForVectorId: "PEG-01-DUST",
      }),
    (err: unknown) =>
      err instanceof Error &&
      "code" in err &&
      (err as { code?: string }).code === "ERR_KERNEL_PARITY_DIVERGENCE"
  );
});

test("V15.0 Stream Verifier: chunk-boundary invariance, schema validity, and exact-line abort", async () => {
  const schema = JSON.parse(
    readFileSync(resolve(process.cwd(), "schemas/op-stream-audit-15.0.schema.json"), "utf8")
  ) as Parameters<typeof validateAgainstSchema>[1];

  const clean = buildSampleStreamNdjson();
  const r1 = await verifyArchiveStream(stringToChunkedAsyncIterable(clean, 7), {
    sourceKind: "CAPSULE_ARCHIVE",
  });
  const r2 = await verifyArchiveStream(stringToChunkedAsyncIterable(clean, 53), {
    sourceKind: "CAPSULE_ARCHIVE",
  });
  const r3 = await verifyArchiveStream(stringToChunkedAsyncIterable(clean, 8192), {
    sourceKind: "CAPSULE_ARCHIVE",
  });

  assert.equal(r1.passed, true);
  assert.equal(validateAgainstSchema(r1, schema).length, 0);
  assert.equal(verifyStreamReceiptDigest(r1), true);
  assert.equal(r1.finalChainDigestSha256, r2.finalChainDigestSha256);
  assert.equal(r2.finalChainDigestSha256, r3.finalChainDigestSha256);
  assert.equal(r1.cbNetMicroPi, "2500000");
  assert.equal(r1.ncbNetMicroPi, "1750000");
  assert.equal(r1.taintedCount, 2);

  // Tampered line caught regardless of chunk boundary split
  const tampered =
    clean +
    JSON.stringify({
      seq: 5,
      originClass: "NCB",
      targetClass: "CB",
      amountMicroPi: "50",
      aiDirectSigning: false,
    }) +
    "\n";
  for (const splitSize of [3, 19, 1024]) {
    const fail = await verifyArchiveStream(stringToChunkedAsyncIterable(tampered, splitSize), {
      sourceKind: "NDJSON_LOG",
    });
    assert.equal(fail.passed, false);
    assert.equal(fail.abortedEarly, true);
    assert.equal(fail.fault?.code, "ERR_STREAM_INVARIANT_VIOLATION");
    assert.equal(fail.fault?.lineNumber, 5);
    assert.equal(validateAgainstSchema(fail, schema).length, 0);
  }

  // Float literal rejected
  const floatBad =
    clean +
    '{"seq":5,"originClass":"CB","amountMicroPi":1.5,"aiDirectSigning":false}\n';
  const floatRes = await verifyArchiveStream(stringToChunkedAsyncIterable(floatBad, 17));
  assert.equal(floatRes.passed, false);
  assert.equal(floatRes.fault?.lineNumber, 5);
});

test("V15.0 Policy Lock: blocks constant tampering, AI signing, promotion, and domestic rail mix", () => {
  const cwd = process.cwd();
  const constantsSource = readFileSync(
    resolve(cwd, "packages/shared/src/constants.ts"),
    "utf8"
  );
  const schemas = readdirSync(resolve(cwd, "schemas"))
    .filter((f) => f.endsWith(".schema.json"))
    .sort()
    .map((name) => ({
      name,
      content: readFileSync(resolve(cwd, "schemas", name), "utf8"),
    }));

  const repoReport = inspectRepositoryPolicyArtifacts({ constantsSource, schemas });
  assert.equal(repoReport.locked, true);
  assert.equal(repoReport.violations.length, 0);
  assert.ok(repoReport.schemasInspected >= 14);

  assert.equal(evaluatePolicyDiff({ minReserveBps: "9999" }).locked, false);
  assert.equal(evaluatePolicyDiff({ pegUsdMicro: (PEG_USD_MICRO - 1n).toString(10) }).locked, false);
  assert.equal(evaluatePolicyDiff({ aiDirectSigning: true }).locked, false);
  assert.equal(evaluatePolicyDiff({ allowNcbToCbPromotion: true }).locked, false);
  assert.equal(evaluatePolicyDiff({ mergeCryptoIntoDomesticRails: true }).locked, false);
  assert.equal(evaluatePolicyDiff({ domesticRailsDecoupled: ["BI-FAST"] }).locked, false);
  assert.equal(evaluatePolicyDiff({ executionMode: "MAINNET" }).locked, false);

  const clean = evaluatePolicyDiff({
    minReserveBps: "10000",
    pegUsdMicro: PEG_USD_MICRO.toString(10),
    aiDirectSigning: false,
    allowNcbToCbPromotion: false,
    mergeCryptoIntoDomesticRails: false,
    domesticRailsDecoupled: ["BI-FAST", "QRIS"],
  });
  assert.equal(clean.locked, true);
});

test("V15.0 State Migrations: v1-v14 migrate losslessly to v15 and rollback to v13", () => {
  const migrations = [
    { from: 1, out: migrateV1ToV15({ ...createDefaultPersistedStateV1(), activeAmountMicroPi: "4200001" }) },
    { from: 2, out: migrateV2ToV15({ ...createDefaultPersistedStateV2(), activeAmountMicroPi: "4200002" }) },
    { from: 3, out: migrateV3ToV15({ ...createDefaultPersistedStateV3(), activeAmountMicroPi: "4200003" }) },
    { from: 4, out: migrateV4ToV15({ ...createDefaultPersistedStateV4(), activeAmountMicroPi: "4200004" }) },
    { from: 5, out: migrateV5ToV15({ ...createDefaultPersistedStateV5(), activeAmountMicroPi: "4200005" }) },
    { from: 6, out: migrateV6ToV15({ ...createDefaultPersistedStateV6(), activeAmountMicroPi: "4200006" }) },
    { from: 7, out: migrateV7ToV15({ ...createDefaultPersistedStateV7(), activeAmountMicroPi: "4200007" }) },
    { from: 8, out: migrateV8ToV15({ ...createDefaultPersistedStateV8(), activeAmountMicroPi: "4200008" }) },
    { from: 9, out: migrateV9ToV15({ ...createDefaultPersistedStateV9(), activeAmountMicroPi: "4200009" }) },
    { from: 10, out: migrateV10ToV15({ ...createDefaultPersistedStateV10(), activeAmountMicroPi: "4200010" }) },
    { from: 11, out: migrateV11ToV15({ ...createDefaultPersistedStateV11(), activeAmountMicroPi: "4200011" }) },
    { from: 12, out: migrateV12ToV15({ ...createDefaultPersistedStateV12(), activeAmountMicroPi: "4200012" }) },
    { from: 13, out: migrateV13ToV15({ ...createDefaultPersistedStateV13(), activeAmountMicroPi: "4200013" }) },
    { from: 14, out: migrateV14ToV15({ ...createDefaultPersistedStateV14(), activeAmountMicroPi: "4200014" }) },
  ];

  for (const m of migrations) {
    assert.equal(m.out.version, 15);
    assert.equal(m.out.migratedFromVersion, m.from);
    assert.equal(m.out.activeAmountMicroPi, String(4200000 + m.from));
    assert.equal(m.out.pegUsdMicro, PEG_USD_MICRO.toString(10));
    assert.ok(m.out.priorSnapshotJson !== null);
  }

  const v15 = migrations[13]!.out;
  const v13Rollback = exportV13RollbackSnapshot(v15);
  assert.equal(v13Rollback.version, 13);
  assert.equal(v13Rollback.activeAmountMicroPi, "4200014");
});
