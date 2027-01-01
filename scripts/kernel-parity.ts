/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI WASM Kernel Parity Verifier (`pnpm run kernel:parity`).
 * Verifies SHA-256 module pinning, zero float opcodes, and bit-exact parity
 * between the embedded integer-only WebAssembly module and TypeScript BigInt.
 */

import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
} from "../packages/shared/src/index.ts";
import {
  buildFloatTaintedTestWasm,
  instantiatePinnedWasmKernel,
  PINNED_WASM_KERNEL_BYTES,
  runKernelParitySuite,
} from "../packages/wasm-kernel-adapter/src/index.ts";

function captureCode(fn: () => void): string {
  try {
    fn();
    return "NONE";
  } catch (err) {
    if (err instanceof Error && "code" in err) {
      return String((err as { code?: string }).code);
    }
    return "ERR_UNKNOWN";
  }
}

const report = runKernelParitySuite();

const tamperedWasm = new Uint8Array(PINNED_WASM_KERNEL_BYTES);
tamperedWasm[tamperedWasm.length - 1] = (tamperedWasm[tamperedWasm.length - 1] ?? 0) ^ 0x01;
const unpinnedCode = captureCode(() => instantiatePinnedWasmKernel(tamperedWasm));
const floatOpcodeCode = captureCode(() => instantiatePinnedWasmKernel(buildFloatTaintedTestWasm()));
const divergenceCode = captureCode(() =>
  runKernelParitySuite({
    throwOnDivergence: true,
    simulateTamperedWasmOutputForVectorId: "PEG-01-DUST",
  })
);

console.log("================================================================================");
console.log(` ORION-PARITY Deterministic WASM Kernel Parity (V15.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Pinned SHA-256: ${report.moduleSha256}`);
console.log("================================================================================");
console.log(`WASM Binary Size / Instructions  : ${String(report.opcodeScan.byteLength)} bytes / ${String(report.opcodeScan.instructionCount)} ops`);
console.log(`Float Opcode Scan Count          : ${String(report.opcodeScan.floatOpcodeCount)} (clean=${String(report.opcodeScan.floatOpcodeCount === 0)})`);
console.log(`Parity Vectors Matched           : ${String(report.matchedVectors)} / ${String(report.totalVectors)}`);
console.log(`Unpinned Bytes Guard             : BLOCKED (${unpinnedCode})`);
console.log(`Float Opcode Guard (f64.const)   : BLOCKED (${floatOpcodeCode})`);
console.log(`Parity Divergence Guard          : BLOCKED (${divergenceCode})`);

const ok =
  report.parityVerified &&
  unpinnedCode === "ERR_WASM_DIGEST_MISMATCH" &&
  floatOpcodeCode === "ERR_WASM_FLOAT_OPCODE_FORBIDDEN" &&
  divergenceCode === "ERR_KERNEL_PARITY_DIVERGENCE";

console.log(`\nOverall: ${ok ? "WASM KERNEL PARITY (V15.0) VERIFIED" : "FAILED"}`);
if (!ok) {
  process.exit(1);
}
