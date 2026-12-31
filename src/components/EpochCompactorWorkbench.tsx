import { useMemo, useState } from "react";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import {
  formatBpsPercent,
  formatMicroPi,
  type LanguageCode,
} from "../../packages/shared/src/index.ts";
import {
  compactEpochHistory,
  createSampleEpochHistory,
} from "../../packages/epoch-compactor/src/index.ts";

interface EpochCompactorWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
}

export function EpochCompactorWorkbench({
  language,
  auditorMode,
}: EpochCompactorWorkbenchProps) {
  const t = language === "EN";
  const [omitTaint, setOmitTaint] = useState(false);
  const [injectOneMicroDrift, setInjectOneMicroDrift] = useState(false);

  const history = useMemo(() => createSampleEpochHistory(), []);
  const result = useMemo(
    () =>
      compactEpochHistory({
        sourceEpochs: history,
        omitTaintTransitionId: omitTaint ? "TAINT-EP3-MIX-DUST-02" : undefined,
        candidateSupplyDeltaCbMicroPi: injectOneMicroDrift ? 1n : 0n,
      }),
    [history, injectOneMicroDrift, omitTaint]
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Compaction Status" : "Status Kompresi Epoch"}
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 flex items-center gap-2 ${
              result.ok ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {result.ok ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{result.ok ? "COMPACTED VALID" : "REJECTED"}</span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            Taint proofs: {result.retainedTaintCount} / {result.sourceTaintCount}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Supply Conservation Check" : "Konservasi Pasokan"}
          </div>
          <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-1">
            CB {formatMicroPi(BigInt(result.sourceCbTotalMicroPi), 2)} · NCB{" "}
            {formatMicroPi(BigInt(result.sourceNcbTotalMicroPi), 2)}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            Supply Drift: {result.supplyDriftMicroPi} μPI
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Snapshot Root (SHA-256)" : "Root Snapshot (SHA-256)"}
          </div>
          <div className="font-mono text-xs text-slate-900 mt-1.5 truncate">
            {result.snapshot?.snapshotRootSha256 ?? "— (blocked)"}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            op-checkpoint/8.0 · aiDirectSigning=false
          </div>
        </div>
      </div>

      {!result.ok && result.errorCode && (
        <div className="border border-red-200 bg-red-50 p-4 text-xs font-mono text-red-900">
          <span className="font-semibold">[{result.errorCode}]</span>{" "}
          {result.errorMessage}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Inject Compaction Fault" : "Suntik Gangguan Kompresi"}
          </h3>
          <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              className="mt-0.5"
              disabled={auditorMode}
              checked={omitTaint}
              onChange={(e) => {
                if (!auditorMode) setOmitTaint(e.target.checked);
              }}
            />
            <span>Omit TAINT-EP3-MIX-DUST-02 proof (ERR_COMPACTION_TAINT_LOSS)</span>
          </label>
          <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              className="mt-0.5"
              disabled={auditorMode}
              checked={injectOneMicroDrift}
              onChange={(e) => {
                if (!auditorMode) setInjectOneMicroDrift(e.target.checked);
              }}
            />
            <span>Alter CB supply by +1n μPI (ERR_COMPACTION_SUPPLY_DRIFT)</span>
          </label>
        </div>

        <div className="xl:col-span-8 border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "Finalized Source Epochs (1–5)" : "Epoch Sumber Terfinalisasi (1–5)"}
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">Epoch</th>
                  <th className="py-2.5 px-3 font-medium text-right">CB</th>
                  <th className="py-2.5 px-3 font-medium text-right">NCB</th>
                  <th className="py-2.5 px-3 font-medium">Reserve</th>
                  <th className="py-2.5 px-4 font-medium">Taint Proof IDs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((ep) => (
                  <tr
                    key={ep.epoch}
                    className={
                      ep.circuitBreakerState === "CIRCUIT_BREAKER_OPEN"
                        ? "bg-red-50/40"
                        : ""
                    }
                  >
                    <td className="py-2.5 px-4 font-mono text-slate-900">EP-{ep.epoch}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-700 whitespace-nowrap">
                      {formatMicroPi(BigInt(ep.cbSupplyMicroPi), 2)}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-amber-800 whitespace-nowrap">
                      {formatMicroPi(BigInt(ep.ncbSupplyMicroPi), 2)}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-mono text-[11px] whitespace-nowrap ${
                        ep.circuitBreakerState === "CLOSED"
                          ? "text-emerald-700"
                          : "text-red-700 font-semibold"
                      }`}
                    >
                      {formatBpsPercent(BigInt(ep.reserveCoverageBps))}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600">
                      {ep.taintTransitions.length > 0
                        ? ep.taintTransitions.join(", ")
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
