import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Cpu, Download, ShieldAlert } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  buildFloatTaintedTestWasm,
  instantiatePinnedWasmKernel,
  PINNED_WASM_KERNEL_BYTES,
  runKernelParitySuite,
} from "../../packages/wasm-kernel-adapter/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface Props {
  readonly language: LanguageCode;
  readonly downloadLabel: string;
}

type GuardMode = "CLEAN_PINNED" | "TAMPER_DIGEST" | "INJECT_FLOAT_OPCODE" | "FORCE_DIVERGENCE";

export function WasmKernelParityWorkbench({ language, downloadLabel }: Props) {
  const t = language === "EN";
  const [guardMode, setGuardMode] = useState<GuardMode>("CLEAN_PINNED");

  const outcome = useMemo(() => {
    try {
      if (guardMode === "TAMPER_DIGEST") {
        const copy = new Uint8Array(PINNED_WASM_KERNEL_BYTES);
        copy[copy.length - 1] = (copy[copy.length - 1] ?? 0) ^ 0x01;
        instantiatePinnedWasmKernel(copy);
      }
      if (guardMode === "INJECT_FLOAT_OPCODE") {
        instantiatePinnedWasmKernel(buildFloatTaintedTestWasm());
      }
      const report = runKernelParitySuite({
        throwOnDivergence: guardMode === "FORCE_DIVERGENCE",
        simulateTamperedWasmOutputForVectorId:
          guardMode === "FORCE_DIVERGENCE" ? "PEG-01-DUST" : undefined,
      });
      return { ok: true as const, report };
    } catch (err) {
      return {
        ok: false as const,
        errorCode:
          err instanceof Error && "code" in err
            ? String((err as { code?: string }).code)
            : "ERR_WASM_KERNEL",
        message: err instanceof Error ? err.message : "Kernel parity rejected",
      };
    }
  }, [guardMode]);

  const handleDownload = () => {
    if (!outcome.ok) return;
    const blob = new Blob([prettyJsonStringify(outcome.report)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-kernel-parity-15.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Kernel Parity Status" : "Status Paritas Kernel"}
            </span>
            <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 ${
              outcome.ok && outcome.report.parityVerified
                ? "text-emerald-700"
                : "text-red-700"
            }`}
          >
            {outcome.ok && outcome.report.parityVerified ? "VERIFIED" : "BLOCKED"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {outcome.ok
              ? `${String(outcome.report.matchedVectors)} / ${String(outcome.report.totalVectors)} vectors matched`
              : outcome.errorCode}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Float Opcode Scan" : "Pindaian Opcode Float"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {outcome.ok
              ? `${String(outcome.report.opcodeScan.floatOpcodeCount)} float ops`
              : guardMode === "INJECT_FLOAT_OPCODE"
                ? "f64.const detected"
                : "Halted"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {outcome.ok
              ? `${String(outcome.report.opcodeScan.byteLength)} bytes · ${String(outcome.report.opcodeScan.instructionCount)} int ops`
              : "ERR_WASM_FLOAT_OPCODE_FORBIDDEN"}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Pinned Module SHA-256" : "Pin SHA-256 Modul"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {outcome.ok ? outcome.report.moduleSha256 : "MISMATCH / BLOCKED"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            AI_DIRECT_SIGNING: false
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setGuardMode("CLEAN_PINNED")}
            className={`px-3 py-1.5 border text-xs font-medium flex items-center gap-1.5 ${
              guardMode === "CLEAN_PINNED"
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-slate-50 text-slate-800"
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            {t ? "Run Pinned WASM vs TS" : "Jalankan WASM Pin vs TS"}
          </button>
          <button
            type="button"
            onClick={() => setGuardMode("TAMPER_DIGEST")}
            className={`px-3 py-1.5 border text-xs font-medium flex items-center gap-1 ${
              guardMode === "TAMPER_DIGEST"
                ? "border-red-700 bg-red-700 text-white"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            {t ? "Test Unpinned Bytes" : "Uji Byte Tanpa Pin"}
          </button>
          <button
            type="button"
            onClick={() => setGuardMode("INJECT_FLOAT_OPCODE")}
            className={`px-3 py-1.5 border text-xs font-medium flex items-center gap-1 ${
              guardMode === "INJECT_FLOAT_OPCODE"
                ? "border-red-700 bg-red-700 text-white"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            {t ? "Test f64.const Injection" : "Uji Injeksi f64.const"}
          </button>
          <button
            type="button"
            onClick={() => setGuardMode("FORCE_DIVERGENCE")}
            className={`px-3 py-1.5 border text-xs font-medium flex items-center gap-1 ${
              guardMode === "FORCE_DIVERGENCE"
                ? "border-red-700 bg-red-700 text-white"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            {t ? "Test 1n μPI Divergence" : "Uji Divergensi 1n μPI"}
          </button>
          <button
            type="button"
            disabled={!outcome.ok}
            onClick={handleDownload}
            className="ml-auto px-3 py-1.5 border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadLabel}
          </button>
        </div>
      </div>

      {outcome.ok ? (
        <div className="border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-medium">{t ? "Vector" : "Vektor"}</th>
                <th className="px-4 py-2.5 font-medium">{t ? "Operation" : "Operasi"}</th>
                <th className="px-4 py-2.5 font-medium">{t ? "Input Frame" : "Frame Input"}</th>
                <th className="px-4 py-2.5 font-medium">WASM i64/i32</th>
                <th className="px-4 py-2.5 font-medium">TS BigInt Ref</th>
                <th className="px-4 py-2.5 font-medium">{t ? "Match" : "Cocok"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono">
              {outcome.report.comparisons.map((row) => (
                <tr key={row.vectorId}>
                  <td className="px-4 py-2.5 text-slate-900 font-semibold whitespace-nowrap">
                    {row.vectorId}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                    {row.operation}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{row.inputSummary}</td>
                  <td className="px-4 py-2.5 text-slate-900 whitespace-nowrap">
                    {row.wasmOutput}
                  </td>
                  <td className="px-4 py-2.5 text-slate-900 whitespace-nowrap">
                    {row.tsReferenceOutput}
                  </td>
                  <td className="px-4 py-2.5">
                    {row.matched ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> EXACT
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                        <ShieldAlert className="w-3.5 h-3.5" /> DIFF
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="border border-red-200 bg-red-50 p-4 text-xs text-red-900 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-mono font-semibold">{outcome.errorCode}</div>
            <div className="mt-0.5">{outcome.message}</div>
          </div>
        </div>
      )}
    </div>
  );
}
