/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V15.0 Bounded-Memory Streaming Large-Archive Verifier (op-stream-audit/15.0).
 * Processes NDJSON transaction logs, op-capsule/14.0-shaped record exports, and
 * multi-epoch WAL archives chunk by chunk via AsyncIterable or Web ReadableStream
 * without buffering full archives in RAM.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  MIN_RESERVE_BPS,
  parseUnsignedBigInt,
  sha256Hex,
} from "../../shared/src/index.ts";

export const STREAM_GENESIS_DIGEST =
  "0000000000000000000000000000000000000000000000000000000000000000" as const;

export interface StreamFaultDetail {
  readonly code: "ERR_STREAM_INVARIANT_VIOLATION";
  readonly lineNumber: number;
  readonly chunkIndex: number;
  readonly reason: string;
}

export interface StreamAuditReceiptV15 {
  readonly schema: "op-stream-audit/15.0";
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: typeof AI_DIRECT_SIGNING;
  readonly sourceKind: "NDJSON_LOG" | "CAPSULE_ARCHIVE" | "WAL_ARCHIVE";
  readonly passed: boolean;
  readonly abortedEarly: boolean;
  readonly linesProcessed: number;
  readonly chunksProcessed: number;
  readonly bytesProcessed: string;
  readonly maxCarryBufferBytes: number;
  readonly cbNetMicroPi: string;
  readonly ncbNetMicroPi: string;
  readonly taintedCount: number;
  readonly reserveBreachCount: number;
  readonly finalChainDigestSha256: string;
  readonly domesticRailsDecoupled: ReadonlyArray<"BI-FAST" | "QRIS">;
  readonly fault: StreamFaultDetail | null;
  readonly contentDigestSha256: string;
}

export interface StreamVerifyOptions {
  readonly sourceKind?: "NDJSON_LOG" | "CAPSULE_ARCHIVE" | "WAL_ARCHIVE";
  readonly maxLineBytes?: number;
  readonly onProgress?: (progress: {
    readonly linesProcessed: number;
    readonly chunksProcessed: number;
    readonly cbNetMicroPi: bigint;
    readonly ncbNetMicroPi: bigint;
    readonly taintedCount: number;
  }) => void;
}

const RAW_MONETARY_FLOAT_RE =
  /"(?:amountMicroPi|ncbMixedDustMicroPi|debitMicroPi|creditMicroPi|reserveCoverageBps|pegUsdMicro)"\s*:\s*-?\d+\.\d+/;

const RAW_MONETARY_NUMBER_RE =
  /"(?:amountMicroPi|ncbMixedDustMicroPi|debitMicroPi|creditMicroPi|reserveCoverageBps|pegUsdMicro)"\s*:\s*-?\d+(?:[eE][+-]?\d+)?(?=[,\s}])/;

function containsForbiddenAiSigningFlag(node: unknown): boolean {
  if (node === null || typeof node !== "object") return false;
  if (Array.isArray(node)) {
    for (const item of node) {
      if (containsForbiddenAiSigningFlag(item)) return true;
    }
    return false;
  }
  const rec = node as Record<string, unknown>;
  for (const key of Object.keys(rec)) {
    if ((key === "aiDirectSigning" || key === "ai_direct_signing") && rec[key] === true) {
      return true;
    }
    if (containsForbiddenAiSigningFlag(rec[key])) return true;
  }
  return false;
}

function finalizeReceipt(payload: {
  sourceKind: "NDJSON_LOG" | "CAPSULE_ARCHIVE" | "WAL_ARCHIVE";
  passed: boolean;
  abortedEarly: boolean;
  linesProcessed: number;
  chunksProcessed: number;
  bytesProcessed: bigint;
  maxCarryBufferBytes: number;
  cbNetMicroPi: bigint;
  ncbNetMicroPi: bigint;
  taintedCount: number;
  reserveBreachCount: number;
  finalChainDigestSha256: string;
  fault: StreamFaultDetail | null;
}): StreamAuditReceiptV15 {
  const base = {
    schema: "op-stream-audit/15.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    sourceKind: payload.sourceKind,
    passed: payload.passed,
    abortedEarly: payload.abortedEarly,
    linesProcessed: payload.linesProcessed,
    chunksProcessed: payload.chunksProcessed,
    bytesProcessed: payload.bytesProcessed.toString(10),
    maxCarryBufferBytes: payload.maxCarryBufferBytes,
    cbNetMicroPi: payload.cbNetMicroPi.toString(10),
    ncbNetMicroPi: payload.ncbNetMicroPi.toString(10),
    taintedCount: payload.taintedCount,
    reserveBreachCount: payload.reserveBreachCount,
    finalChainDigestSha256: payload.finalChainDigestSha256,
    domesticRailsDecoupled: ["BI-FAST", "QRIS"] as const,
    fault: payload.fault,
  };
  return {
    ...base,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(base)),
  };
}

/**
 * Incrementally verifies a stream of NDJSON records with bounded memory.
 * Only the current incomplete line carry buffer is held between chunks.
 */
export async function verifyArchiveStream(
  chunks: AsyncIterable<Uint8Array | string>,
  options?: StreamVerifyOptions
): Promise<StreamAuditReceiptV15> {
  const sourceKind = options?.sourceKind ?? "NDJSON_LOG";
  const maxLineBytes = options?.maxLineBytes ?? 262_144;
  const decoder = new TextDecoder("utf-8", { fatal: false });
  const encoder = new TextEncoder();

  let carry = "";
  let maxCarryBufferBytes = 0;
  let bytesProcessed = 0n;
  let chunksProcessed = 0;
  let linesProcessed = 0;
  let cbNetMicroPi = 0n;
  let ncbNetMicroPi = 0n;
  let taintedCount = 0;
  let reserveBreachCount = 0;
  let chainDigest = STREAM_GENESIS_DIGEST as string;
  let lastSeq: number | null = null;

  const failAt = (
    lineNumber: number,
    chunkIndex: number,
    reason: string
  ): StreamAuditReceiptV15 =>
    finalizeReceipt({
      sourceKind,
      passed: false,
      abortedEarly: true,
      linesProcessed,
      chunksProcessed,
      bytesProcessed,
      maxCarryBufferBytes,
      cbNetMicroPi,
      ncbNetMicroPi,
      taintedCount,
      reserveBreachCount,
      finalChainDigestSha256: chainDigest,
      fault: {
        code: "ERR_STREAM_INVARIANT_VIOLATION",
        lineNumber,
        chunkIndex,
        reason,
      },
    });

  const processLine = (
    rawLine: string,
    lineNumber: number,
    chunkIndex: number
  ): StreamAuditReceiptV15 | null => {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0) return null;

    if (RAW_MONETARY_FLOAT_RE.test(trimmed)) {
      return failAt(
        lineNumber,
        chunkIndex,
        "Floating-point literal detected in monetary field; decimal strings required."
      );
    }
    if (RAW_MONETARY_NUMBER_RE.test(trimmed)) {
      return failAt(
        lineNumber,
        chunkIndex,
        "Raw JSON number detected in monetary field; base-10 string required."
      );
    }

    let parsed: Record<string, unknown>;
    try {
      const value: unknown = JSON.parse(trimmed);
      if (value === null || typeof value !== "object" || Array.isArray(value)) {
        return failAt(lineNumber, chunkIndex, "Record line must be a JSON object.");
      }
      parsed = value as Record<string, unknown>;
    } catch {
      return failAt(lineNumber, chunkIndex, "Malformed JSON line in stream archive.");
    }

    if (containsForbiddenAiSigningFlag(parsed)) {
      return failAt(
        lineNumber,
        chunkIndex,
        "Forbidden automated AI signing flag (true) detected."
      );
    }

    if (typeof parsed.seq === "number") {
      if (lastSeq !== null && parsed.seq !== lastSeq + 1) {
        return failAt(
          lineNumber,
          chunkIndex,
          `Out-of-order sequence: expected ${String(lastSeq + 1)}, received ${String(parsed.seq)}.`
        );
      }
      lastSeq = parsed.seq;
    }

    if (
      typeof parsed.prevDigestSha256 === "string" &&
      parsed.prevDigestSha256 !== chainDigest
    ) {
      return failAt(
        lineNumber,
        chunkIndex,
        `Chain digest mismatch: expected ${chainDigest}, received ${parsed.prevDigestSha256}.`
      );
    }

    const fromClass =
      parsed.provenanceClass === "NCB" || parsed.originClass === "NCB"
        ? "NCB"
        : "CB";
    const hopType = typeof parsed.hopType === "string" ? parsed.hopType : "";
    const targetClass =
      parsed.targetClass === "CB" || parsed.targetClass === "NCB"
        ? parsed.targetClass
        : undefined;

    if (fromClass === "NCB" && (targetClass === "CB" || hopType === "ATTEMPT_PROMOTION_CB")) {
      return failAt(
        lineNumber,
        chunkIndex,
        "Irreversible parity diode violation: NCB -> CB promotion is forbidden."
      );
    }

    let amountMicroPi = 0n;
    if (typeof parsed.amountMicroPi === "string") {
      try {
        amountMicroPi = parseUnsignedBigInt(parsed.amountMicroPi, "amountMicroPi");
      } catch {
        return failAt(lineNumber, chunkIndex, "Invalid unsigned BigInt string for amountMicroPi.");
      }
    }

    let ncbDustMicroPi = 0n;
    if (typeof parsed.ncbMixedDustMicroPi === "string") {
      try {
        ncbDustMicroPi = parseUnsignedBigInt(
          parsed.ncbMixedDustMicroPi,
          "ncbMixedDustMicroPi"
        );
      } catch {
        return failAt(
          lineNumber,
          chunkIndex,
          "Invalid unsigned BigInt string for ncbMixedDustMicroPi."
        );
      }
    }

    if (
      typeof parsed.debitMicroPi === "string" &&
      typeof parsed.creditMicroPi === "string"
    ) {
      let debit = 0n;
      let credit = 0n;
      try {
        debit = parseUnsignedBigInt(parsed.debitMicroPi, "debitMicroPi");
        credit = parseUnsignedBigInt(parsed.creditMicroPi, "creditMicroPi");
      } catch {
        return failAt(
          lineNumber,
          chunkIndex,
          "Invalid debitMicroPi or creditMicroPi BigInt string."
        );
      }
      if (debit !== credit) {
        return failAt(
          lineNumber,
          chunkIndex,
          `Unbalanced double-entry line: debit=${debit.toString(10)} != credit=${credit.toString(10)}.`
        );
      }
    }

    if (typeof parsed.reserveCoverageBps === "string") {
      let bps = 0n;
      try {
        bps = parseUnsignedBigInt(parsed.reserveCoverageBps, "reserveCoverageBps");
      } catch {
        return failAt(lineNumber, chunkIndex, "Invalid reserveCoverageBps BigInt string.");
      }
      if (bps < MIN_RESERVE_BPS) {
        reserveBreachCount += 1;
        if (parsed.fiatPayoutAllowed === true) {
          return failAt(
            lineNumber,
            chunkIndex,
            `Reserve breach (${bps.toString(10)} bps < 10000 bps) with fiatPayoutAllowed=true.`
          );
        }
      }
    }

    const effectiveTainted =
      fromClass === "NCB" ||
      hopType === "EXTERNAL_EXCHANGE" ||
      parsed.diodeState === "TAINTED_EXCHANGE" ||
      ncbDustMicroPi >= 1n;

    if (effectiveTainted) {
      taintedCount += 1;
      ncbNetMicroPi += amountMicroPi;
    } else {
      cbNetMicroPi += amountMicroPi;
    }

    const recordDigest = sha256Hex(
      `${chainDigest}|${String(lineNumber)}|${effectiveTainted ? "NCB" : "CB"}|${amountMicroPi.toString(10)}|${canonicalJsonStringify(parsed)}`
    );
    chainDigest = recordDigest;
    return null;
  };

  for await (const chunk of chunks) {
    chunksProcessed += 1;
    const chunkBytes =
      typeof chunk === "string" ? encoder.encode(chunk) : chunk;
    bytesProcessed += BigInt(chunkBytes.byteLength);

    const decoded =
      typeof chunk === "string"
        ? chunk
        : decoder.decode(chunk, { stream: true });
    carry += decoded;

    let newlineIdx = carry.indexOf("\n");
    while (newlineIdx !== -1) {
      const line = carry.slice(0, newlineIdx);
      carry = carry.slice(newlineIdx + 1);
      linesProcessed += 1;
      const errReceipt = processLine(line, linesProcessed, chunksProcessed);
      if (errReceipt) return errReceipt;
      newlineIdx = carry.indexOf("\n");
    }

    const carryBytes = encoder.encode(carry).byteLength;
    if (carryBytes > maxCarryBufferBytes) {
      maxCarryBufferBytes = carryBytes;
    }
    if (carryBytes > maxLineBytes) {
      return failAt(
        linesProcessed + 1,
        chunksProcessed,
        `Line exceeds bounded buffer cap (${String(carryBytes)} > ${String(maxLineBytes)} bytes).`
      );
    }

    options?.onProgress?.({
      linesProcessed,
      chunksProcessed,
      cbNetMicroPi,
      ncbNetMicroPi,
      taintedCount,
    });
  }

  // Flush final decoder bytes and trailing line without newline
  carry += decoder.decode();
  if (carry.trim().length > 0) {
    linesProcessed += 1;
    const errReceipt = processLine(carry, linesProcessed, chunksProcessed);
    if (errReceipt) return errReceipt;
  }

  return finalizeReceipt({
    sourceKind,
    passed: true,
    abortedEarly: false,
    linesProcessed,
    chunksProcessed,
    bytesProcessed,
    maxCarryBufferBytes,
    cbNetMicroPi,
    ncbNetMicroPi,
    taintedCount,
    reserveBreachCount,
    finalChainDigestSha256: chainDigest,
    fault: null,
  });
}

/**
 * Adapts a browser or Node.js Web ReadableStream<Uint8Array> into an AsyncIterable.
 */
export async function* readableStreamToAsyncIterable(
  stream: ReadableStream<Uint8Array>
): AsyncGenerator<Uint8Array> {
  const reader = stream.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * Splits a string into fixed-size UTF-8 byte chunks as an AsyncIterable
 * to verify chunk-boundary invariance in tests and the interactive workbench.
 */
export async function* stringToChunkedAsyncIterable(
  content: string,
  chunkByteSize: number
): AsyncGenerator<Uint8Array> {
  const safeSize = chunkByteSize < 1 ? 1 : chunkByteSize;
  const bytes = new TextEncoder().encode(content);
  for (let offset = 0; offset < bytes.byteLength; offset += safeSize) {
    yield bytes.slice(offset, offset + safeSize);
  }
}

/**
 * Generates a deterministic clean sample NDJSON transaction archive (with an
 * optional op-capsule-shaped header record and 1n micro-PI dust taint case).
 */
export function buildSampleStreamNdjson(): string {
  const lines = [
    {
      seq: 1,
      epoch: 15,
      recordType: "CAPSULE_HEADER",
      schema: "op-capsule/14.0",
      mode: EXECUTION_MODE,
      aiDirectSigning: false,
      originClass: "CB",
      amountMicroPi: "0",
      reserveCoverageBps: "11000",
      fiatPayoutAllowed: true,
      domesticRailsDecoupled: ["BI-FAST", "QRIS"],
    },
    {
      seq: 2,
      epoch: 15,
      recordType: "CB_CLEAR",
      originClass: "CB",
      diodeState: "LOCKED_INTERNAL",
      amountMicroPi: "2500000",
      debitMicroPi: "2500000",
      creditMicroPi: "2500000",
      reserveCoverageBps: "11000",
      fiatPayoutAllowed: true,
      aiDirectSigning: false,
    },
    {
      seq: 3,
      epoch: 15,
      recordType: "MIXED_DUST_MERGE",
      originClass: "CB",
      amountMicroPi: "1000000",
      ncbMixedDustMicroPi: "1",
      debitMicroPi: "1000000",
      creditMicroPi: "1000000",
      reserveCoverageBps: "10500",
      fiatPayoutAllowed: false,
      aiDirectSigning: false,
    },
    {
      seq: 4,
      epoch: 15,
      recordType: "NCB_EXCHANGE_HOP",
      originClass: "NCB",
      hopType: "EXTERNAL_EXCHANGE",
      diodeState: "TAINTED_EXCHANGE",
      amountMicroPi: "750000",
      debitMicroPi: "750000",
      creditMicroPi: "750000",
      reserveCoverageBps: "9999",
      fiatPayoutAllowed: false,
      aiDirectSigning: false,
    },
  ];
  return lines.map((l) => JSON.stringify(l)).join("\n") + "\n";
}

export function verifyStreamReceiptDigest(receipt: StreamAuditReceiptV15): boolean {
  const { contentDigestSha256, ...rest } = receipt;
  const expected = sha256Hex(canonicalJsonStringify(rest));
  return (
    receipt.schema === "op-stream-audit/15.0" &&
    receipt.mode === EXECUTION_MODE &&
    receipt.aiDirectSigning === false &&
    contentDigestSha256 === expected
  );
}
