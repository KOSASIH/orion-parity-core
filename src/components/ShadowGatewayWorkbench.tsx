import { useMemo, useState } from "react";
import { Download, ShieldCheck } from "lucide-react";
import {
  type CurrencyDisplay,
  formatBpsPercent,
  formatMicroIdr,
  formatMicroPi,
  formatMicroUsd,
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  createSampleLegacyShadowEvents,
  replayShadowTraffic,
  type ShadowParityDiffCode,
} from "../../packages/shadow-gateway/src/index.ts";

interface ShadowGatewayWorkbenchProps {
  readonly language: LanguageCode;
  readonly currency: CurrencyDisplay;
  readonly epoch: number;
  readonly pegUsdMicro: bigint;
  readonly fxUsdIdr: bigint;
  readonly downloadLabel: string;
}

function diffColorClass(code: ShadowParityDiffCode): string {
  switch (code) {
    case "SHADOW_EXACT_MATCH":
      return "text-emerald-700";
    case "SHADOW_TAINT_DOWNGRADE":
      return "text-amber-800";
    case "SHADOW_RESERVE_HOLD":
      return "text-red-700";
    case "SHADOW_RAIL_SEPARATION_ALERT":
      return "text-red-800";
  }
}

export function ShadowGatewayWorkbench({
  language,
  currency,
  epoch,
  pegUsdMicro,
  fxUsdIdr,
  downloadLabel,
}: ShadowGatewayWorkbenchProps) {
  const t = language === "EN";

  const [filterDiff, setFilterDiff] = useState<ShadowParityDiffCode | "ALL">("ALL");

  const report = useMemo(() => {
    const sample = createSampleLegacyShadowEvents();
    return replayShadowTraffic(sample, {
      epoch,
      pegUsdMicro,
      fxUsdIdr,
    });
  }, [epoch, fxUsdIdr, pegUsdMicro]);

  const filteredRecords = useMemo(
    () =>
      filterDiff === "ALL"
        ? report.records
        : report.records.filter((r) => r.diffCode === filterDiff),
    [filterDiff, report.records]
  );

  const handleDownloadReport = () => {
    const json = prettyJsonStringify(report);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `op-shadow-replay-5.0-epoch-${epoch}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-slate-200 bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">SHADOW_EXACT_MATCH</div>
          <div className="font-mono tabular-nums text-base font-semibold text-emerald-700 mt-1">
            {report.exactMatches}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {t ? "Safe parity" : "Paritas aman"}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] text-slate-500">SHADOW_TAINT_DOWNGRADE</div>
          <div className="font-mono tabular-nums text-base font-semibold text-amber-800 mt-1">
            {report.taintDowngrades}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {t ? "CB -> NCB latch" : "Kunci CB -> NCB"}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] text-slate-500">SHADOW_RESERVE_HOLD</div>
          <div className="font-mono tabular-nums text-base font-semibold text-red-700 mt-1">
            {report.reserveHolds}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            &lt; 10,000 bps
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] text-slate-500">SHADOW_RAIL_SEPARATION_ALERT</div>
          <div className="font-mono tabular-nums text-base font-semibold text-red-800 mt-1">
            {report.railSeparationAlerts}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            ERR_JURISDICTION_RAIL_MIX
          </div>
        </div>
      </div>

      <div className="border border-emerald-200 bg-emerald-50/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 font-mono text-emerald-900">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>
            shadowReadOnly={String(report.shadowReadOnly)} · upstreamMutated=
            {String(report.upstreamMutated)} · inputImmutabilityVerified=
            {String(report.inputImmutabilityVerified)}
          </span>
        </div>
        <button
          type="button"
          onClick={handleDownloadReport}
          className="px-3 py-1.5 border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          {downloadLabel} (op-shadow-replay/5.0)
        </button>
      </div>

      <div className="border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Legacy Traffic Parity Diff Report" : "Laporan Perbedaan Paritas Trafik Lama"}
          </h3>
          <select
            value={filterDiff}
            onChange={(e) =>
              setFilterDiff(e.target.value as ShadowParityDiffCode | "ALL")
            }
            className="px-2.5 py-1.5 border border-slate-300 bg-white font-mono text-[11px] text-slate-900"
          >
            <option value="ALL">ALL ({report.totalEvents})</option>
            <option value="SHADOW_EXACT_MATCH">SHADOW_EXACT_MATCH</option>
            <option value="SHADOW_TAINT_DOWNGRADE">SHADOW_TAINT_DOWNGRADE</option>
            <option value="SHADOW_RESERVE_HOLD">SHADOW_RESERVE_HOLD</option>
            <option value="SHADOW_RAIL_SEPARATION_ALERT">
              SHADOW_RAIL_SEPARATION_ALERT
            </option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Verdict</th>
                <th className="py-2.5 px-3 font-medium">Event / Rail</th>
                <th className="py-2.5 px-3 font-medium">Class Diff</th>
                <th className="py-2.5 px-3 font-medium text-right">Amount / {currency}</th>
                <th className="py-2.5 px-4 font-medium text-right">Reserve</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.map((rec) => (
                <tr key={rec.eventId} className="hover:bg-slate-50 align-top">
                  <td className="py-3 px-4">
                    <div
                      className={`font-mono font-semibold text-[11px] whitespace-nowrap ${diffColorClass(
                        rec.diffCode
                      )}`}
                    >
                      {rec.diffCode}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 max-w-xs leading-snug">
                      {rec.reason}
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="font-mono text-slate-900">{rec.eventId}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {rec.jurisdiction} · {rec.targetRail}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px] whitespace-nowrap">
                    <div className="text-slate-700">
                      {rec.legacyClass} → {rec.orionClass}
                    </div>
                    <div className="text-slate-500">{rec.orionDiodeState}</div>
                  </td>
                  <td className="py-3 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                    <div className="text-slate-900">
                      {formatMicroPi(BigInt(rec.amountMicroPi))}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {currency === "IDR"
                        ? formatMicroIdr(BigInt(rec.valuationIdrMicro))
                        : formatMicroUsd(BigInt(rec.valuationUsdMicro), 2)}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right whitespace-nowrap">
                    <div
                      className={
                        BigInt(rec.reserveCoverageBps) >= 10_000n
                          ? "text-emerald-700"
                          : "text-red-700"
                      }
                    >
                      {formatBpsPercent(BigInt(rec.reserveCoverageBps))}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Fiat: {String(rec.legacyAllowsFiatPayout)} →{" "}
                      {String(rec.orionAllowsFiatPayout)}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
