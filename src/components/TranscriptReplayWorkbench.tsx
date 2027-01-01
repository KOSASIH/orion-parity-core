import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw, ShieldAlert } from "lucide-react";
import {
  formatMicroPi,
  type LanguageCode,
} from "../../packages/shared/src/index.ts";
import {
  executeTranscriptReplay,
  type ReplayStepInput,
  verifyTranscriptReplay,
} from "../../packages/transcript-replay/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface Props {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly baselineSteps: ReadonlyArray<ReplayStepInput>;
}

export function TranscriptReplayWorkbench({
  language,
  auditorMode,
  baselineSteps,
}: Props) {
  const t = language === "EN";
  const [tamperMode, setTamperMode] = useState<"NONE" | "PLUS_1_UPI" | "STRIP_TAINT">("NONE");

  const baseline = useMemo(
    () => executeTranscriptReplay(baselineSteps),
    [baselineSteps]
  );

  const candidateSteps = useMemo<ReadonlyArray<ReplayStepInput>>(() => {
    if (tamperMode === "PLUS_1_UPI") {
      return baselineSteps.map((s, idx) =>
        idx === 0
          ? { ...s, amountMicroPi: (BigInt(s.amountMicroPi) + 1n).toString(10) }
          : s
      );
    }
    if (tamperMode === "STRIP_TAINT") {
      return baselineSteps.map((s) =>
        s.kind === "NCB_EXCHANGE_HOP"
          ? { ...s, kind: "CB_CLEAR", originClass: "CB" }
          : s
      );
    }
    return baselineSteps;
  }, [baselineSteps, tamperMode]);

  const verification = useMemo(
    () => verifyTranscriptReplay(candidateSteps, baseline),
    [candidateSteps, baseline]
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Replay Verdict" : "Putusan Replay"}
            </span>
            <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 ${
              verification.ok ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {verification.ok ? "BIT_EXACT_MATCH" : verification.errorCode}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {verification.ok
              ? `${String(verification.replayed.stepCount)} steps verified`
              : `Step #${String(verification.divergedStepIndex)} (${verification.divergedStepId})`}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Final CB / NCB Balances" : "Saldo Akhir CB / NCB"}
          </div>
          <div className="font-mono tabular-nums text-xs font-semibold text-slate-900 mt-1.5">
            CB: {formatMicroPi(BigInt(verification.replayed.finalState.cbBalanceMicroPi), 6)}
          </div>
          <div className="font-mono tabular-nums text-xs text-slate-600 mt-0.5">
            NCB: {formatMicroPi(BigInt(verification.replayed.finalState.ncbBalanceMicroPi), 6)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Head State Root (SHA-256)" : "Root State Head (SHA-256)"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1.5 truncate">
            {verification.replayed.headRootSha256}
          </div>
          <div className="font-mono text-[11px] text-slate-500 mt-0.5">
            diode: {verification.replayed.finalState.diodeState}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setTamperMode("NONE")}
          className={`px-3 py-1.5 border text-xs font-medium flex items-center gap-1.5 ${
            tamperMode === "NONE"
              ? "bg-slate-900 text-white border-slate-900"
              : "bg-white text-slate-700 border-slate-200"
          }`}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {t ? "Clean Replay" : "Replay Bersih"}
        </button>
        <button
          type="button"
          disabled={auditorMode}
          onClick={() => setTamperMode("PLUS_1_UPI")}
          className={`px-3 py-1.5 border text-xs font-medium flex items-center gap-1.5 disabled:opacity-40 ${
            tamperMode === "PLUS_1_UPI"
              ? "bg-amber-600 text-white border-amber-600"
              : "bg-amber-50 text-amber-900 border-amber-200"
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          {t ? "Inject +1n μPI Edit (Step 0)" : "Suntik Edit +1n μPI (Langkah 0)"}
        </button>
        <button
          type="button"
          disabled={auditorMode}
          onClick={() => setTamperMode("STRIP_TAINT")}
          className={`px-3 py-1.5 border text-xs font-medium flex items-center gap-1.5 disabled:opacity-40 ${
            tamperMode === "STRIP_TAINT"
              ? "bg-red-700 text-white border-red-700"
              : "bg-red-50 text-red-900 border-red-200"
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          {t ? "Strip Taint Hop (Step 4)" : "Hapus Hop Taint (Langkah 4)"}
        </button>
      </div>

      {verification.ok ? (
        <div className="border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            {t
              ? "Every intermediate SHA-256 state root matches genesis-to-head baseline."
              : "Setiap root state SHA-256 antara cocok persis dari genesis hingga head."}
          </span>
        </div>
      ) : (
        <div className="border border-red-200 bg-red-50 p-4 text-xs text-red-900 space-y-1.5">
          <div className="flex items-center gap-2 font-mono font-semibold">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              {verification.errorCode} @ step #{String(verification.divergedStepIndex)} ({verification.divergedStepId})
            </span>
          </div>
          <div className="font-mono text-[11px]">{verification.diffSummary}</div>
          <div className="font-mono text-[11px] break-all">
            expected: {verification.expectedRootSha256}
          </div>
          <div className="font-mono text-[11px] break-all">
            actual  : {verification.actualRootSha256}
          </div>
        </div>
      )}

      <div className="border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">#</th>
              <th className="px-4 py-2.5 font-medium">{t ? "Step" : "Langkah"}</th>
              <th className="px-4 py-2.5 font-medium">{t ? "Kind" : "Jenis"}</th>
              <th className="px-4 py-2.5 font-medium text-right">μPI</th>
              <th className="px-4 py-2.5 font-medium">{t ? "Diode" : "Dioda"}</th>
              <th className="px-4 py-2.5 font-medium">{t ? "Breaker" : "Pemutus"}</th>
              <th className="px-4 py-2.5 font-medium">{t ? "Step Root" : "Root Langkah"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {verification.replayed.steps.map((step) => {
              const diverged =
                !verification.ok &&
                verification.divergedStepIndex !== null &&
                step.index >= verification.divergedStepIndex;
              return (
                <tr key={step.stepId} className={diverged ? "bg-red-50/70" : ""}>
                  <td className="px-4 py-2.5 font-mono text-slate-500">
                    {String(step.index)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-900">
                    {step.stepId}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-700">
                    {step.kind}
                  </td>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-700">
                    {step.amountMicroPi}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-800">
                    {step.stateAfter.diodeState}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px]">
                    <span
                      className={
                        step.stateAfter.circuitBreakerState === "CLOSED"
                          ? "text-emerald-700"
                          : "text-red-700"
                      }
                    >
                      {step.stateAfter.circuitBreakerState}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                    {step.stepRootSha256.slice(0, 14)}…
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
