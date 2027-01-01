/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Bounded-Memory Streaming Archive Verifier (`pnpm run stream:verify`).
 * Supports optional path-confined `--file=<path>` and `--chunk-bytes=<n>`.
 */

import { createReadStream, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
} from "../packages/shared/src/index.ts";
import {
  buildSampleStreamNdjson,
  stringToChunkedAsyncIterable,
  verifyArchiveStream,
  verifyStreamReceiptDigest,
} from "../packages/stream-verifier/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

async function* fileChunks(filePath: string, highWaterMark: number): AsyncGenerator<Uint8Array> {
  const rs = createReadStream(filePath, { highWaterMark });
  for await (const chunk of rs) {
    yield chunk as Uint8Array;
  }
}

const fileArg = process.argv.find((a) => a.startsWith("--file="));
const chunkArg = process.argv.find((a) => a.startsWith("--chunk-bytes="));
const parsedChunk = chunkArg ? Number.parseInt(chunkArg.slice("--chunk-bytes=".length), 10) : 37;
const chunkSize = Number.isFinite(parsedChunk) && parsedChunk > 0 ? parsedChunk : 37;

const schema = JSON.parse(
  readFileSync(resolve(process.cwd(), "schemas/op-stream-audit-15.0.schema.json"), "utf8")
) as Parameters<typeof validateAgainstSchema>[1];

if (fileArg) {
  const cwd = resolve(process.cwd());
  const requested = resolve(cwd, fileArg.slice("--file=".length));
  if (!requested.startsWith(cwd + sep) && requested !== cwd) {
    console.error("ERR_STREAM_PATH_CONFINEMENT: --file must stay inside repository root.");
    process.exit(1);
  }
  const receipt = await verifyArchiveStream(fileChunks(requested, chunkSize), {
    sourceKind: "NDJSON_LOG",
  });
  const schemaErrors = validateAgainstSchema(receipt, schema);
  console.log("================================================================================");
  console.log(` ORION-PARITY Stream Verifier (op-stream-audit/15.0) | ${EXECUTION_MODE}`);
  console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | File: ${requested.replace(`${cwd}${sep}`, "")}`);
  console.log("================================================================================");
  console.log(`Passed / Schema Valid            : ${String(receipt.passed)} / ${String(schemaErrors.length === 0)}`);
  console.log(`Lines / Chunks / Bytes           : ${String(receipt.linesProcessed)} / ${String(receipt.chunksProcessed)} / ${receipt.bytesProcessed}`);
  console.log(`CB Net / NCB Net (μPI)           : ${receipt.cbNetMicroPi} / ${receipt.ncbNetMicroPi}`);
  console.log(`Tainted / Reserve Breaches       : ${String(receipt.taintedCount)} / ${String(receipt.reserveBreachCount)}`);
  if (receipt.fault) {
    console.error(`FAULT: ${receipt.fault.code} @ line ${String(receipt.fault.lineNumber)}, chunk ${String(receipt.fault.chunkIndex)} — ${receipt.fault.reason}`);
    process.exit(1);
  }
  if (schemaErrors.length > 0 || !verifyStreamReceiptDigest(receipt)) {
    console.error("FAIL: Receipt failed schema or digest verification.");
    process.exit(1);
  }
  process.exit(0);
}

const sample = buildSampleStreamNdjson();
const cleanReceipt = await verifyArchiveStream(stringToChunkedAsyncIterable(sample, chunkSize), {
  sourceKind: "CAPSULE_ARCHIVE",
});
const schemaErrors = validateAgainstSchema(cleanReceipt, schema);

const tamperedSample =
  sample +
  JSON.stringify({
    seq: 5,
    epoch: 15,
    recordType: "ILLEGAL_PROMOTION",
    originClass: "NCB",
    targetClass: "CB",
    amountMicroPi: "100",
    aiDirectSigning: false,
  }) +
  "\n";
const faultReceipt = await verifyArchiveStream(
  stringToChunkedAsyncIterable(tamperedSample, 19),
  { sourceKind: "CAPSULE_ARCHIVE" }
);

console.log("================================================================================");
console.log(` ORION-PARITY Stream Verifier (op-stream-audit/15.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Chunk Size: ${String(chunkSize)} bytes`);
console.log("================================================================================");
console.log(`Clean Stream Verdict             : passed=${String(cleanReceipt.passed)} schema=${String(schemaErrors.length === 0)} digest=${String(verifyStreamReceiptDigest(cleanReceipt))}`);
console.log(`Lines / Chunks / Max Carry       : ${String(cleanReceipt.linesProcessed)} / ${String(cleanReceipt.chunksProcessed)} / ${String(cleanReceipt.maxCarryBufferBytes)} bytes`);
console.log(`CB Net / NCB Net / Tainted       : ${cleanReceipt.cbNetMicroPi} μPI / ${cleanReceipt.ncbNetMicroPi} μPI / ${String(cleanReceipt.taintedCount)}`);
console.log(`Final Chain Digest SHA-256       : ${cleanReceipt.finalChainDigestSha256}`);
console.log(`Tampered Stream Abort Guard      : aborted=${String(faultReceipt.abortedEarly)} code=${faultReceipt.fault?.code ?? "NONE"} line=${String(faultReceipt.fault?.lineNumber ?? 0)}`);

const ok =
  cleanReceipt.passed &&
  schemaErrors.length === 0 &&
  verifyStreamReceiptDigest(cleanReceipt) &&
  !faultReceipt.passed &&
  faultReceipt.abortedEarly &&
  faultReceipt.fault?.code === "ERR_STREAM_INVARIANT_VIOLATION" &&
  faultReceipt.fault.lineNumber === 5;

console.log(`\nOverall: ${ok ? "STREAM VERIFIER (op-stream-audit/15.0) VERIFIED" : "FAILED"}`);
if (!ok) {
  process.exit(1);
}
