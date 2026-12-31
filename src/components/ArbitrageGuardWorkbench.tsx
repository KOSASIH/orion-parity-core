import { useMemo, useState } from "react";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import {
  type CurrencyDisplay,
  formatMicroIdr,
  formatMicroPi,
  formatMicroUsd,
  type LanguageCode,
} from "../../packages/shared/src/index.ts";
import {
  createSampleCleanTransferGraph,
  createSampleWashLoopTransferGraph,
  evaluateArbitragePolicy,
} from "../../packages/arbitrage-guard/src/index.ts";

interface ArbitrageGuardWorkbenchProps {
  readonly language: LanguageCode;
  readonly currency: CurrencyDisplay;
  readonly pegUsdMicro: bigint;
  readonly fxUsdIdr: bigint;
}

type GraphScenario = "WASH_LOOP" | "EXCHANGE_ACYCLIC" | "CLEAN_CB";

export function ArbitrageGuardWorkbench({
  language,
  currency,
  pegUsdMicro,
  fxUsdIdr,
}: ArbitrageGuardWorkbenchProps) {
  const t = language === "EN";

  const [scenario, setScenario] = useState<GraphScenario>("WASH_LOOP");

  const edges = useMemo(() => {
    if (scenario === "CLEAN_CB") return createSampleCleanTransferGraph();
    if (scenario === "EXCHANGE_ACYCLIC") {
      return [
        {
          edgeId: "EXT-01",
          fromNode: "USER-01",
          toNode: "MERCHANT-01",
          provenanceClass: "CB" as const,
          amountMicroPi: 1_000_000n,
          isExternalExchange: false,
          timestampUnixSec: 1_700_000_010n,
        },
        {
          edgeId: "EXT-02",
          fromNode: "MERCHANT-01",
          toNode: "CEX-SPOT-DESK",
          provenanceClass: "CB" as const,
          amountMicroPi: 1_000_000n,
          isExternalExchange: true,
          timestampUnixSec: 1_700_000_020n,
        },
      ];
    }
    return createSampleWashLoopTransferGraph();
  }, [scenario]);

  const report = useMemo(
    () => evaluateArbitragePolicy({ edges, pegUsdMicro }),
    [edges, pegUsdMicro]
  );

  const fmtFiat = (usdMicro: bigint) =>
    currency === "IDR"
      ? formatMicroIdr(usdMicro * fxUsdIdr)
      : formatMicroUsd(usdMicro, 2);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Policy Verdict" : "Putusan Kebijakan"}
          </div>
          <div
            className={`font-mono text-sm font-semibold mt-1 flex items-center gap-2 ${
              report.verdict === "POLICY_ALLOW"
                ? "text-emerald-700"
                : report.verdict === "POLICY_FORCE_NCB_TAINT"
                ? "text-amber-800"
                : "text-red-700"
            }`}
          >
            {report.verdict === "POLICY_ALLOW" ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{report.verdict}</span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            allowedAsCb = {String(report.allowedAsCb)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "PEG vs. NCB Reference Spread" : "Spread PEG vs. Referensi NCB"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {fmtFiat(BigInt(report.spreadPerPiUsdMicro))}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {report.detectedCycles.length}{" "}
            {t ? "cycles detected" : "siklus terdeteksi"}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Report Digest (SHA-256)" : "Digest Laporan (SHA-256)"}
          </div>
          <div className="font-mono text-xs text-slate-900 mt-1.5 truncate">
            {report.contentDigestSha256}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {report.schema} · timestampReorder={String(report.timestampReorderingDetected)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 border border-slate-200 bg-white p-5 space-y-2.5">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Transfer Graph Scenario" : "Skenario Graf Transfer"}
          </h3>
          {(
            [
              ["WASH_LOOP", "Circular CB ↔ NCB Wash Loop"],
              ["EXCHANGE_ACYCLIC", "Acyclic External Exchange Hop"],
              ["CLEAN_CB", "Clean Internal CB Chain"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setScenario(key)}
              className={`w-full text-left px-3 py-2 border text-xs font-mono transition-colors ${
                scenario === key
                  ? "border-blue-900 bg-blue-50 text-blue-950 font-semibold"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {label}
            </button>
          ))}
          <div className="border-t border-slate-200 pt-3 text-xs text-slate-600 leading-relaxed">
            {report.reason}
          </div>
        </div>

        <div className="xl:col-span-8 space-y-4">
          <div className="border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                {t ? "Graph Edges Inspected" : "Edge Graf yang Diperiksa"}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Edge</th>
                    <th className="py-2.5 px-3 font-medium">Path</th>
                    <th className="py-2.5 px-3 font-medium">Class / Ext</th>
                    <th className="py-2.5 px-4 font-medium text-right">Amount / Ts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {edges.map((e) => (
                    <tr key={e.edgeId}>
                      <td className="py-2.5 px-4 font-mono text-slate-900">{e.edgeId}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700">
                        {e.fromNode} → {e.toNode}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        <span
                          className={
                            e.provenanceClass === "CB"
                              ? "text-emerald-700 font-semibold"
                              : "text-amber-800 font-semibold"
                          }
                        >
                          {e.provenanceClass}
                        </span>
                        {e.isExternalExchange && (
                          <span className="ml-1.5 text-red-700">EXT</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-800 whitespace-nowrap">
                        <div>{formatMicroPi(e.amountMicroPi)}</div>
                        <div className="text-[11px] text-slate-400">
                          ts={e.timestampUnixSec.toString(10)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {report.detectedCycles.length > 0 && (
            <div className="border border-red-200 bg-red-50 p-4 space-y-2 text-xs font-mono text-red-900">
              <div className="font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                <span>[{report.error?.code ?? "ERR_ARBITRAGE_CYCLE_DETECTED"}]</span>
              </div>
              {report.detectedCycles.map((cyc, idx) => (
                <div key={idx} className="text-[11px] space-y-0.5">
                  <div>Cycle: {cyc.nodes.join(" → ")}</div>
                  <div>
                    Edges: {cyc.edgeIds.join(", ")} · Theoretical Spread:{" "}
                    {fmtFiat(BigInt(cyc.theoreticalSpreadUsdMicro))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
