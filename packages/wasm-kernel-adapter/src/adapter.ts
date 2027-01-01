/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V15.0 Deterministic Portable Kernel Adapter (WebAssembly i64/i32 vs. TypeScript BigInt).
 * Enforces zero floating-point opcodes, SHA-256 module digest pinning, and bit-exact
 * output parity across parity-diode transitions, PEG_USD_MICRO conversion, and
 * MIN_RESERVE_BPS gate checks.
 */

import {
  AI_DIRECT_SIGNING,
  BPS_DENOMINATOR,
  computeUsdMicroFromMicroPi,
  EXECUTION_MODE,
  MICRO_SCALE,
  MIN_RESERVE_BPS,
  OrionParityError,
  PEG_USD_MICRO,
  type ProvenanceClass,
  sha256Bytes,
  sha256Hex,
  canonicalJsonStringify,
} from "../../shared/src/index.ts";

export type KernelHopKind =
  | "INTERNAL"
  | "EXTERNAL_EXCHANGE"
  | "MIXED_NCB_DUST"
  | "ATTEMPT_PROMOTION";

export interface KernelDiodeVector {
  readonly id: string;
  readonly currentClass: ProvenanceClass;
  readonly hopKind: KernelHopKind;
}

export interface KernelPegVector {
  readonly id: string;
  readonly amountMicroPi: bigint;
  readonly pegUsdMicro?: bigint;
}

export interface KernelReserveVector {
  readonly id: string;
  readonly reservesUsdMicro: bigint;
  readonly liabilitiesUsdMicro: bigint;
  readonly minReserveBps?: bigint;
}

export interface KernelOpcodeScanResult {
  readonly validWasmBinary: boolean;
  readonly byteLength: number;
  readonly codeSectionBytes: number;
  readonly instructionCount: number;
  readonly floatOpcodeCount: number;
  readonly floatOpcodesFound: ReadonlyArray<string>;
}

export interface KernelVectorComparison {
  readonly vectorId: string;
  readonly operation: "PARITY_DIODE" | "PEG_USD_MICRO" | "RESERVE_GATE";
  readonly inputSummary: string;
  readonly wasmOutput: string;
  readonly tsReferenceOutput: string;
  readonly matched: boolean;
}

export interface KernelParityReport {
  readonly schema: "op-kernel-parity/15.0";
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: typeof AI_DIRECT_SIGNING;
  readonly moduleSha256: string;
  readonly pinnedSha256: string;
  readonly digestPinned: boolean;
  readonly opcodeScan: KernelOpcodeScanResult;
  readonly comparisons: ReadonlyArray<KernelVectorComparison>;
  readonly totalVectors: number;
  readonly matchedVectors: number;
  readonly parityVerified: boolean;
  readonly reportDigestSha256: string;
}

export interface WasmKernelExports {
  readonly parity_diode: (currentClass: number, hopKind: number) => number;
  readonly peg_usd_micro: (amountMicroPi: bigint, pegUsdMicro: bigint) => bigint;
  readonly reserve_gate_bps: (reservesUsdMicro: bigint, liabilitiesUsdMicro: bigint) => bigint;
  readonly reserve_gate_allowed: (coverageBps: bigint, minReserveBps: bigint) => number;
}

// WASM value type encodings
const WASM_I32 = 0x7f;
const WASM_I64 = 0x7e;
const WASM_FUNC = 0x60;

// WASM instruction encodings (strictly integer i32/i64 & control flow)
const OP_IF = 0x04;
const OP_ELSE = 0x05;
const OP_END = 0x0b;
const OP_RETURN = 0x0f;
const OP_LOCAL_GET = 0x20;
const OP_LOCAL_SET = 0x21;
const OP_I32_CONST = 0x41;
const OP_I64_CONST = 0x42;
const OP_I32_EQ = 0x46;
const OP_I32_OR = 0x72;
const OP_I64_EQZ = 0x50;
const OP_I64_GE_U = 0x59;
const OP_I64_ADD = 0x7c;
const OP_I64_MUL = 0x7e;
const OP_I64_DIV_U = 0x80;
const OP_I64_REM_U = 0x82;

function encodeUleb128(value: number | bigint): number[] {
  let v = typeof value === "bigint" ? value : BigInt(value);
  const out: number[] = [];
  do {
    let byte = Number.parseInt((v & 0x7fn).toString(10), 10);
    v >>= 7n;
    if (v !== 0n) byte |= 0x80;
    out.push(byte);
  } while (v !== 0n);
  return out;
}

function encodeSleb128(value: number | bigint): number[] {
  let v = typeof value === "bigint" ? value : BigInt(value);
  const out: number[] = [];
  let more = true;
  while (more) {
    let byte = Number.parseInt((v & 0x7fn).toString(10), 10);
    v >>= 7n;
    const signBitSet = (byte & 0x40) !== 0;
    if ((v === 0n && !signBitSet) || (v === -1n && signBitSet)) {
      more = false;
    } else {
      byte |= 0x80;
    }
    out.push(byte);
  }
  return out;
}

function encodeString(str: string): number[] {
  const bytes = Array.from(new TextEncoder().encode(str));
  return [...encodeUleb128(bytes.length), ...bytes];
}

function encodeSection(id: number, payload: number[]): number[] {
  return [id, ...encodeUleb128(payload.length), ...payload];
}

function encodeVec(items: ReadonlyArray<ReadonlyArray<number>>): number[] {
  const out = [...encodeUleb128(items.length)];
  for (const item of items) {
    for (const b of item) out.push(b);
  }
  return out;
}

function encodeFuncBody(
  localGroups: ReadonlyArray<readonly [number, number]>,
  bodyBytes: ReadonlyArray<number>
): number[] {
  const locals = encodeVec(
    localGroups.map(([count, typeByte]) => [...encodeUleb128(count), typeByte])
  );
  const full = [...locals, ...bodyBytes, OP_END];
  return [...encodeUleb128(full.length), ...full];
}

/**
 * Deterministic assembler for the embedded minimal integer-only WebAssembly kernel.
 *
 * Exports:
 *  0: parity_diode(currentClass: i32, hopKind: i32) -> i32
 *     -1 => forbidden NCB->CB promotion, 0 => CB, 1 => NCB
 *  1: peg_usd_micro(amountMicroPi: i64, pegUsdMicro: i64) -> i64
 *     Overflow-safe exact (amount * peg) / 1_000_000n via quotient/remainder split
 *  2: reserve_gate_bps(reservesUsdMicro: i64, liabilitiesUsdMicro: i64) -> i64
 *     Overflow-safe exact (reserves * 10_000n) / liabilities; returns 99999 if liabilities == 0
 *  3: reserve_gate_allowed(coverageBps: i64, minReserveBps: i64) -> i32
 *     1 if coverageBps >= minReserveBps else 0
 */
function buildPinnedWasmKernelBytes(): Uint8Array {
  const header = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];

  const types = encodeSection(
    1,
    encodeVec([
      // type 0: (i32, i32) -> i32
      [WASM_FUNC, 2, WASM_I32, WASM_I32, 1, WASM_I32],
      // type 1: (i64, i64) -> i64
      [WASM_FUNC, 2, WASM_I64, WASM_I64, 1, WASM_I64],
      // type 2: (i64, i64) -> i32
      [WASM_FUNC, 2, WASM_I64, WASM_I64, 1, WASM_I32],
    ])
  );

  // Functions: [parity_diode: 0, peg_usd_micro: 1, reserve_gate_bps: 1, reserve_gate_allowed: 2]
  const funcs = encodeSection(3, encodeVec([[0], [1], [1], [2]]));

  const exportsSec = encodeSection(
    7,
    encodeVec([
      [...encodeString("parity_diode"), 0x00, 0],
      [...encodeString("peg_usd_micro"), 0x00, 1],
      [...encodeString("reserve_gate_bps"), 0x00, 2],
      [...encodeString("reserve_gate_allowed"), 0x00, 3],
    ])
  );

  // Body 0: parity_diode(current=0, hop=1) -> i32
  // if (hop == 3) { if (current == 1) return -1; }
  // if (current == 1 || hop == 1 || hop == 2) return 1;
  // return 0;
  const bodyDiode = encodeFuncBody([], [
    OP_LOCAL_GET, 1,
    OP_I32_CONST, ...encodeSleb128(3),
    OP_I32_EQ,
    OP_IF, 0x40,
      OP_LOCAL_GET, 0,
      OP_I32_CONST, ...encodeSleb128(1),
      OP_I32_EQ,
      OP_IF, 0x40,
        OP_I32_CONST, ...encodeSleb128(-1),
        OP_RETURN,
      OP_END,
    OP_END,
    OP_LOCAL_GET, 0,
    OP_I32_CONST, ...encodeSleb128(1),
    OP_I32_EQ,
    OP_LOCAL_GET, 1,
    OP_I32_CONST, ...encodeSleb128(1),
    OP_I32_EQ,
    OP_I32_OR,
    OP_LOCAL_GET, 1,
    OP_I32_CONST, ...encodeSleb128(2),
    OP_I32_EQ,
    OP_I32_OR,
    OP_IF, 0x40,
      OP_I32_CONST, ...encodeSleb128(1),
      OP_RETURN,
    OP_END,
    OP_I32_CONST, ...encodeSleb128(0),
  ]);

  // Body 1: peg_usd_micro(amount=0, peg=1) -> i64
  // locals: 2=aq, 3=ar, 4=pq, 5=pr (all i64)
  // result = aq * pq * 1_000_000 + aq * pr + ar * pq + (ar * pr) / 1_000_000
  const mBytes = encodeSleb128(MICRO_SCALE);
  const bodyPeg = encodeFuncBody(
    [[4, WASM_I64]],
    [
      OP_LOCAL_GET, 0, OP_I64_CONST, ...mBytes, OP_I64_DIV_U, OP_LOCAL_SET, 2,
      OP_LOCAL_GET, 0, OP_I64_CONST, ...mBytes, OP_I64_REM_U, OP_LOCAL_SET, 3,
      OP_LOCAL_GET, 1, OP_I64_CONST, ...mBytes, OP_I64_DIV_U, OP_LOCAL_SET, 4,
      OP_LOCAL_GET, 1, OP_I64_CONST, ...mBytes, OP_I64_REM_U, OP_LOCAL_SET, 5,
      // aq * pq * M
      OP_LOCAL_GET, 2, OP_LOCAL_GET, 4, OP_I64_MUL, OP_I64_CONST, ...mBytes, OP_I64_MUL,
      // + aq * pr
      OP_LOCAL_GET, 2, OP_LOCAL_GET, 5, OP_I64_MUL, OP_I64_ADD,
      // + ar * pq
      OP_LOCAL_GET, 3, OP_LOCAL_GET, 4, OP_I64_MUL, OP_I64_ADD,
      // + (ar * pr) / M
      OP_LOCAL_GET, 3, OP_LOCAL_GET, 5, OP_I64_MUL, OP_I64_CONST, ...mBytes, OP_I64_DIV_U, OP_I64_ADD,
    ]
  );

  // Body 2: reserve_gate_bps(reserves=0, liabilities=1) -> i64
  // if (liabilities == 0) return 99999
  // q = reserves / liabilities; r = reserves % liabilities
  // return q * 10000 + (r * 10000) / liabilities
  const bpsBytes = encodeSleb128(BPS_DENOMINATOR);
  const bodyReserveBps = encodeFuncBody(
    [[2, WASM_I64]],
    [
      OP_LOCAL_GET, 1,
      OP_I64_EQZ,
      OP_IF, 0x40,
        OP_I64_CONST, ...encodeSleb128(99_999n),
        OP_RETURN,
      OP_END,
      OP_LOCAL_GET, 0, OP_LOCAL_GET, 1, OP_I64_DIV_U, OP_LOCAL_SET, 2,
      OP_LOCAL_GET, 0, OP_LOCAL_GET, 1, OP_I64_REM_U, OP_LOCAL_SET, 3,
      OP_LOCAL_GET, 2, OP_I64_CONST, ...bpsBytes, OP_I64_MUL,
      OP_LOCAL_GET, 3, OP_I64_CONST, ...bpsBytes, OP_I64_MUL, OP_LOCAL_GET, 1, OP_I64_DIV_U,
      OP_I64_ADD,
    ]
  );

  // Body 3: reserve_gate_allowed(coverageBps=0, minReserveBps=1) -> i32
  const bodyReserveAllowed = encodeFuncBody([], [
    OP_LOCAL_GET, 0,
    OP_LOCAL_GET, 1,
    OP_I64_GE_U,
  ]);

  const codeSec = encodeSection(
    10,
    encodeVec([bodyDiode, bodyPeg, bodyReserveBps, bodyReserveAllowed])
  );

  return new Uint8Array([...header, ...types, ...funcs, ...exportsSec, ...codeSec]);
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += (bytes[i] ?? 0).toString(16).padStart(2, "0");
  }
  return out;
}

export function sha256HexBytes(bytes: Uint8Array): string {
  return bytesToHex(sha256Bytes(bytes));
}

export const PINNED_WASM_KERNEL_BYTES: Uint8Array = buildPinnedWasmKernelBytes();

/**
 * Cryptographic SHA-256 pin of the embedded integer-only WebAssembly kernel.
 * Verified before every instantiation; mismatched bytes fail with ERR_WASM_DIGEST_MISMATCH.
 */
export const PINNED_WASM_KERNEL_SHA256 =
  "130c6f78ffa2e388ef589b0a8ff62ec6ba0aa13bc544f2c7f29a42aec181241e" as const;

function readUleb128(
  bytes: Uint8Array,
  start: number
): { value: number; next: number } {
  let result = 0;
  let shift = 0;
  let pos = start;
  while (pos < bytes.length) {
    const byte = bytes[pos] ?? 0;
    pos += 1;
    result |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return { value: result >>> 0, next: pos };
    shift += 7;
    if (shift > 35) break;
  }
  throw new OrionParityError("ERR_WASM_MALFORMED", "Invalid ULEB128 sequence in WASM binary.");
}

function skipLeb128(bytes: Uint8Array, start: number): number {
  let pos = start;
  while (pos < bytes.length) {
    const byte = bytes[pos] ?? 0;
    pos += 1;
    if ((byte & 0x80) === 0) return pos;
  }
  throw new OrionParityError("ERR_WASM_MALFORMED", "Truncated LEB128 sequence in WASM binary.");
}

function isFloatOpcode(op: number): boolean {
  // f32/f64 loads & stores (0x2A-0x2B, 0x38-0x39), consts (0x43-0x44),
  // comparisons (0x5B-0x66), unary/binary arithmetic (0x8B-0xA6),
  // float<->int conversions/truncations/reinterpretations (0xA8-0xBF)
  return (
    op === 0x2a ||
    op === 0x2b ||
    op === 0x38 ||
    op === 0x39 ||
    op === 0x43 ||
    op === 0x44 ||
    (op >= 0x5b && op <= 0x66) ||
    (op >= 0x8b && op <= 0xa6) ||
    (op >= 0xa8 && op <= 0xbf)
  );
}

/**
 * Parses WASM binary sections and walks actual instruction opcodes in the Code section,
 * skipping locals declarations and immediate operands accurately so integer constants
 * containing bytes like 0x43 do not trigger false positives.
 */
export function scanWasmBinaryForFloatOpcodes(
  bytes: Uint8Array
): KernelOpcodeScanResult {
  const validHeader =
    bytes.length >= 8 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x61 &&
    bytes[2] === 0x73 &&
    bytes[3] === 0x6d &&
    bytes[4] === 0x01 &&
    bytes[5] === 0x00 &&
    bytes[6] === 0x00 &&
    bytes[7] === 0x00;

  if (!validHeader) {
    return {
      validWasmBinary: false,
      byteLength: bytes.length,
      codeSectionBytes: 0,
      instructionCount: 0,
      floatOpcodeCount: 0,
      floatOpcodesFound: [],
    };
  }

  let offset = 8;
  let codeSectionBytes = 0;
  let instructionCount = 0;
  const floatOpcodesFound: string[] = [];

  while (offset < bytes.length) {
    const sectionId = bytes[offset] ?? 0;
    offset += 1;
    const sizeInfo = readUleb128(bytes, offset);
    offset = sizeInfo.next;
    const sectionEnd = offset + sizeInfo.value;
    if (sectionEnd > bytes.length) {
      return {
        validWasmBinary: false,
        byteLength: bytes.length,
        codeSectionBytes,
        instructionCount,
        floatOpcodeCount: floatOpcodesFound.length,
        floatOpcodesFound,
      };
    }

    if (sectionId === 10) {
      codeSectionBytes = sizeInfo.value;
      const bodyCountInfo = readUleb128(bytes, offset);
      let cursor = bodyCountInfo.next;

      for (let b = 0; b < bodyCountInfo.value; b += 1) {
        const bodySizeInfo = readUleb128(bytes, cursor);
        cursor = bodySizeInfo.next;
        const bodyEnd = cursor + bodySizeInfo.value;
        const localDeclCountInfo = readUleb128(bytes, cursor);
        cursor = localDeclCountInfo.next;

        for (let l = 0; l < localDeclCountInfo.value; l += 1) {
          const countInfo = readUleb128(bytes, cursor);
          cursor = countInfo.next + 1; // skip value type byte
        }

        while (cursor < bodyEnd) {
          const op = bytes[cursor] ?? 0;
          cursor += 1;
          instructionCount += 1;

          if (isFloatOpcode(op)) {
            floatOpcodesFound.push(`0x${op.toString(16).padStart(2, "0")}`);
            if (op === 0x43) cursor += 4;
            else if (op === 0x44) cursor += 8;
            else if (op === 0x2a || op === 0x2b || op === 0x38 || op === 0x39) {
              cursor = skipLeb128(bytes, cursor);
              cursor = skipLeb128(bytes, cursor);
            }
            continue;
          }

          // Skip immediates for integer/control instructions
          if (op === 0x02 || op === 0x03 || op === 0x04) {
            cursor = skipLeb128(bytes, cursor);
          } else if (op === 0x0c || op === 0x0d || op === 0x10 || op === 0x20 || op === 0x21 || op === 0x22 || op === 0x23 || op === 0x24 || op === 0x41 || op === 0x42) {
            cursor = skipLeb128(bytes, cursor);
          } else if (op === 0x11) {
            cursor = skipLeb128(bytes, cursor);
            cursor = skipLeb128(bytes, cursor);
          } else if (op >= 0x28 && op <= 0x3e) {
            cursor = skipLeb128(bytes, cursor);
            cursor = skipLeb128(bytes, cursor);
          } else if (op === 0x3f || op === 0x40) {
            cursor = skipLeb128(bytes, cursor);
          } else if (op === 0x0e) {
            const tableLen = readUleb128(bytes, cursor);
            cursor = tableLen.next;
            for (let t = 0; t <= tableLen.value; t += 1) {
              cursor = skipLeb128(bytes, cursor);
            }
          } else if (op === 0xfc || op === 0xfd) {
            const sub = readUleb128(bytes, cursor);
            cursor = sub.next;
            if (op === 0xfd) {
              floatOpcodesFound.push(`0xfd:${sub.value.toString(16)}`);
            }
          }
        }
        cursor = bodyEnd;
      }
    }

    offset = sectionEnd;
  }

  return {
    validWasmBinary: true,
    byteLength: bytes.length,
    codeSectionBytes,
    instructionCount,
    floatOpcodeCount: floatOpcodesFound.length,
    floatOpcodesFound,
  };
}

/**
 * Builds a minimal valid WASM binary containing an f64.const opcode strictly
 * for testing ERR_WASM_FLOAT_OPCODE_FORBIDDEN detection.
 */
export function buildFloatTaintedTestWasm(): Uint8Array {
  const header = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];
  const types = encodeSection(1, encodeVec([[WASM_FUNC, 0, 1, 0x7c]]));
  const funcs = encodeSection(3, encodeVec([[0]]));
  const exportsSec = encodeSection(7, encodeVec([[...encodeString("bad"), 0x00, 0]]));
  const code = encodeSection(
    10,
    encodeVec([encodeFuncBody([], [0x44, 0, 0, 0, 0, 0, 0, 0xf0, 0x3f])])
  );
  return new Uint8Array([...header, ...types, ...funcs, ...exportsSec, ...code]);
}

export function instantiatePinnedWasmKernel(
  bytes: Uint8Array = PINNED_WASM_KERNEL_BYTES,
  expectedSha256: string = PINNED_WASM_KERNEL_SHA256
): { exports: WasmKernelExports; moduleSha256: string; opcodeScan: KernelOpcodeScanResult } {
  const opcodeScan = scanWasmBinaryForFloatOpcodes(bytes);
  if (!opcodeScan.validWasmBinary) {
    throw new OrionParityError(
      "ERR_WASM_MALFORMED",
      "Supplied bytes are not a valid WebAssembly v1 binary module."
    );
  }
  if (opcodeScan.floatOpcodeCount > 0) {
    throw new OrionParityError(
      "ERR_WASM_FLOAT_OPCODE_FORBIDDEN",
      `Floating-point opcodes detected in WASM binary: ${opcodeScan.floatOpcodesFound.join(", ")}`,
      { opcodes: opcodeScan.floatOpcodesFound.join(",") }
    );
  }

  const moduleSha256 = sha256HexBytes(bytes);
  if (moduleSha256 !== expectedSha256) {
    throw new OrionParityError(
      "ERR_WASM_DIGEST_MISMATCH",
      `WASM binary SHA-256 (${moduleSha256}) does not match pinned digest (${expectedSha256}).`,
      { actualSha256: moduleSha256, pinnedSha256: expectedSha256 }
    );
  }

  const exactCopy = new Uint8Array(bytes.byteLength);
  exactCopy.set(bytes);
  const wasmModule = new WebAssembly.Module(exactCopy);
  const instance = new WebAssembly.Instance(wasmModule, {});
  const raw = instance.exports as unknown as WasmKernelExports;
  return { exports: raw, moduleSha256, opcodeScan };
}

function encodeClass(cls: ProvenanceClass): number {
  return cls === "CB" ? 0 : 1;
}

function encodeHopKind(hop: KernelHopKind): number {
  switch (hop) {
    case "INTERNAL":
      return 0;
    case "EXTERNAL_EXCHANGE":
      return 1;
    case "MIXED_NCB_DUST":
      return 2;
    case "ATTEMPT_PROMOTION":
      return 3;
  }
}

function decodeDiodeResult(code: number): "CB" | "NCB" | "ERR_DIODE_IRREVERSIBLE_PROMOTION" {
  if (code === -1) return "ERR_DIODE_IRREVERSIBLE_PROMOTION";
  return code === 0 ? "CB" : "NCB";
}

function referenceParityDiode(
  currentClass: ProvenanceClass,
  hopKind: KernelHopKind
): "CB" | "NCB" | "ERR_DIODE_IRREVERSIBLE_PROMOTION" {
  if (hopKind === "ATTEMPT_PROMOTION" && currentClass === "NCB") {
    return "ERR_DIODE_IRREVERSIBLE_PROMOTION";
  }
  if (currentClass === "NCB" || hopKind === "EXTERNAL_EXCHANGE" || hopKind === "MIXED_NCB_DUST") {
    return "NCB";
  }
  return "CB";
}

function referenceReserveBps(reservesUsdMicro: bigint, liabilitiesUsdMicro: bigint): bigint {
  if (liabilitiesUsdMicro === 0n) return 99_999n;
  return (reservesUsdMicro * BPS_DENOMINATOR) / liabilitiesUsdMicro;
}

export function createDefaultKernelParityVectors(): {
  diode: ReadonlyArray<KernelDiodeVector>;
  peg: ReadonlyArray<KernelPegVector>;
  reserve: ReadonlyArray<KernelReserveVector>;
} {
  return {
    diode: [
      { id: "DIODE-01", currentClass: "CB", hopKind: "INTERNAL" },
      { id: "DIODE-02", currentClass: "CB", hopKind: "EXTERNAL_EXCHANGE" },
      { id: "DIODE-03", currentClass: "CB", hopKind: "MIXED_NCB_DUST" },
      { id: "DIODE-04", currentClass: "NCB", hopKind: "INTERNAL" },
      { id: "DIODE-05", currentClass: "NCB", hopKind: "ATTEMPT_PROMOTION" },
    ],
    peg: [
      { id: "PEG-01-DUST", amountMicroPi: 1n },
      { id: "PEG-02-ONE-PI", amountMicroPi: 1_000_000n },
      { id: "PEG-03-TEN-PI", amountMicroPi: 10_000_000n },
      { id: "PEG-04-FRAC", amountMicroPi: 1_234_567n, pegUsdMicro: 314_159_000_001n },
      { id: "PEG-05-LARGE", amountMicroPi: 500_000_000n },
    ],
    reserve: [
      {
        id: "RSV-01-HEALTHY",
        reservesUsdMicro: 3_455_749_000_000n,
        liabilitiesUsdMicro: 3_141_590_000_000n,
      },
      {
        id: "RSV-02-EXACT-10K",
        reservesUsdMicro: 3_141_590_000_000n,
        liabilitiesUsdMicro: 3_141_590_000_000n,
      },
      {
        id: "RSV-03-CLIFF-9999",
        reservesUsdMicro: 3_141_275_841_000n,
        liabilitiesUsdMicro: 3_141_590_000_000n,
      },
      {
        id: "RSV-04-ZERO-LIAB",
        reservesUsdMicro: 1_000_000n,
        liabilitiesUsdMicro: 0n,
      },
    ],
  };
}

export function assertKernelParityMatch(
  vectorId: string,
  wasmOutput: string,
  tsReferenceOutput: string
): void {
  if (wasmOutput !== tsReferenceOutput) {
    throw new OrionParityError(
      "ERR_KERNEL_PARITY_DIVERGENCE",
      `WASM output (${wasmOutput}) diverged from TypeScript BigInt reference (${tsReferenceOutput}) on ${vectorId}.`,
      { vectorId, wasmOutput, tsReferenceOutput }
    );
  }
}

export function runKernelParitySuite(options?: {
  readonly wasmBytes?: Uint8Array;
  readonly expectedSha256?: string;
  readonly throwOnDivergence?: boolean;
  readonly customVectors?: {
    readonly diode?: ReadonlyArray<KernelDiodeVector>;
    readonly peg?: ReadonlyArray<KernelPegVector>;
    readonly reserve?: ReadonlyArray<KernelReserveVector>;
  };
  readonly simulateTamperedWasmOutputForVectorId?: string;
}): KernelParityReport {
  const bytes = options?.wasmBytes ?? PINNED_WASM_KERNEL_BYTES;
  const pinnedSha256 = options?.expectedSha256 ?? PINNED_WASM_KERNEL_SHA256;
  const { exports: wasm, moduleSha256, opcodeScan } = instantiatePinnedWasmKernel(
    bytes,
    pinnedSha256
  );

  const defaults = createDefaultKernelParityVectors();
  const diodeVectors = options?.customVectors?.diode ?? defaults.diode;
  const pegVectors = options?.customVectors?.peg ?? defaults.peg;
  const reserveVectors = options?.customVectors?.reserve ?? defaults.reserve;

  const comparisons: KernelVectorComparison[] = [];

  for (const vec of diodeVectors) {
    const wasmRaw = wasm.parity_diode(encodeClass(vec.currentClass), encodeHopKind(vec.hopKind));
    const wasmOutput =
      options?.simulateTamperedWasmOutputForVectorId === vec.id
        ? "CB"
        : decodeDiodeResult(wasmRaw);
    const tsReferenceOutput = referenceParityDiode(vec.currentClass, vec.hopKind);
    const matched = wasmOutput === tsReferenceOutput;
    if (!matched && options?.throwOnDivergence) {
      assertKernelParityMatch(vec.id, wasmOutput, tsReferenceOutput);
    }
    comparisons.push({
      vectorId: vec.id,
      operation: "PARITY_DIODE",
      inputSummary: `${vec.currentClass} + ${vec.hopKind}`,
      wasmOutput,
      tsReferenceOutput,
      matched,
    });
  }

  for (const vec of pegVectors) {
    const peg = vec.pegUsdMicro ?? PEG_USD_MICRO;
    const wasmVal = wasm.peg_usd_micro(vec.amountMicroPi, peg);
    const wasmOutput =
      options?.simulateTamperedWasmOutputForVectorId === vec.id
        ? (wasmVal + 1n).toString(10)
        : wasmVal.toString(10);
    const tsReferenceOutput = computeUsdMicroFromMicroPi(vec.amountMicroPi, peg).toString(10);
    const matched = wasmOutput === tsReferenceOutput;
    if (!matched && options?.throwOnDivergence) {
      assertKernelParityMatch(vec.id, wasmOutput, tsReferenceOutput);
    }
    comparisons.push({
      vectorId: vec.id,
      operation: "PEG_USD_MICRO",
      inputSummary: `${vec.amountMicroPi.toString(10)} μPI @ ${peg.toString(10)}`,
      wasmOutput,
      tsReferenceOutput,
      matched,
    });
  }

  for (const vec of reserveVectors) {
    const minBps = vec.minReserveBps ?? MIN_RESERVE_BPS;
    const wasmBps = wasm.reserve_gate_bps(vec.reservesUsdMicro, vec.liabilitiesUsdMicro);
    const wasmAllowed = wasm.reserve_gate_allowed(wasmBps, minBps) === 1;
    const tsBps = referenceReserveBps(vec.reservesUsdMicro, vec.liabilitiesUsdMicro);
    const tsAllowed = tsBps >= minBps;
    const wasmOutput =
      options?.simulateTamperedWasmOutputForVectorId === vec.id
        ? `${wasmBps.toString(10)}bps|allowed=${String(!wasmAllowed)}`
        : `${wasmBps.toString(10)}bps|allowed=${String(wasmAllowed)}`;
    const tsReferenceOutput = `${tsBps.toString(10)}bps|allowed=${String(tsAllowed)}`;
    const matched = wasmOutput === tsReferenceOutput;
    if (!matched && options?.throwOnDivergence) {
      assertKernelParityMatch(vec.id, wasmOutput, tsReferenceOutput);
    }
    comparisons.push({
      vectorId: vec.id,
      operation: "RESERVE_GATE",
      inputSummary: `${vec.reservesUsdMicro.toString(10)} / ${vec.liabilitiesUsdMicro.toString(10)} (min ${minBps.toString(10)} bps)`,
      wasmOutput,
      tsReferenceOutput,
      matched,
    });
  }

  const matchedVectors = comparisons.filter((c) => c.matched).length;
  const parityVerified =
    moduleSha256 === pinnedSha256 &&
    opcodeScan.floatOpcodeCount === 0 &&
    matchedVectors === comparisons.length;

  const base = {
    schema: "op-kernel-parity/15.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    moduleSha256,
    pinnedSha256,
    digestPinned: moduleSha256 === pinnedSha256,
    opcodeScan,
    comparisons,
    totalVectors: comparisons.length,
    matchedVectors,
    parityVerified,
  };

  return {
    ...base,
    reportDigestSha256: sha256Hex(canonicalJsonStringify(base)),
  };
}
