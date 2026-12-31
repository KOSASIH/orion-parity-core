import { useMemo, useState } from "react";
import { Download, Play, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import { type DualLedgerState } from "../../packages/dual-ledger/src/index.ts";
import { type OpEnvelopeV1 } from "../../packages/pq-attest/src/index.ts";
import { evaluateReadinessGate } from "../../packages/readiness-gate/src/index.ts";

interface ReadinessGateWorkbenchProps {
  readonly language: LanguageCode;
  readonly ledger: DualLedgerState;
  readonly activeEnvelope: OpEnvelopeV1;
}

export function ReadinessGateWorkbench({
  language,
  ledger,
  activeEnvelope,
}: ReadinessGateWorkbenchProps) {
  const [runCount, setRunCount] = useState(0);
  const t = language === "EN";

  const bundle = useMemo(() => {
    void runCount;
    return evaluateReadinessGate({
      ledger,
      envelope: activeEnvelope,
      timestampIso: "2026-12-31T02:32:00.000Z",
    });
  }, [activeEnvelope, ledger, runCount]);

  const handleExportBundle = () => {
    const json = prettyJsonStringify(bundle);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `op-readiness-2.0-epoch-${activeEnvelope.epoch}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="border border-slate-200 bg-white">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-slate-900">
              {t
                ? "Six-Check Pre-Publication Readiness Gate"
                : "Gerbang Kesiapan Pra-Publikasi Enam Pemeriksaan"}
            </h3>
            <p className="text-xs font-mono text-slate-500">
              {bundle.schema} · {bundle.passedCount}/{bundle.totalChecks} PASS · aiDirectSigning:{" "}
              {String(bundle.aiDirectSigning)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRunCount((c) => c + 1)}
              className="px-3 py-1.5 border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Play className="w-3 h-3" />
              {t ? "Re-run Gate" : "Jalankan Ulang"}
            </button>
            <button
              type="button"
              onClick={handleExportBundle}
              className="px-3 py-1.5 bg-blue-900 text-white text-xs font-medium hover:bg-blue-800 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {t ? "Export Bundle" : "Ekspor Bundel"}
            </button>
          </div>
        </div>

        <div className="px-6 py-3.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs">
            {bundle.overallStatus === "PASS" ? (
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-red-700" />
            )}
            <span
              className={`font-mono font-bold ${
                bundle.overallStatus === "PASS"
                  ? "text-emerald-800"
                  : "text-red-800"
              }`}
            >
              OVERALL: {bundle.overallStatus}
            </span>
          </div>
          <span className="font-mono text-[11px] text-slate-500 break-all">
            contentDigestSha256: {bundle.contentDigestSha256}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 font-medium">#</th>
                <th className="py-2.5 px-3 font-medium">Check</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium">Evidence & Remediation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bundle.checks.map((check) => (
                <tr key={check.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-500 align-top">
                    {check.index}
                  </td>
                  <td className="py-3 px-3 align-top">
                    <div className="font-semibold text-slate-900">
                      {check.title}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                      {check.id}
                    </div>
                  </td>
                  <td className="py-3 px-3 align-top whitespace-nowrap">
                    <span
                      className={`font-mono font-semibold ${
                        check.status === "PASS"
                          ? "text-emerald-700"
                          : "text-red-700"
                      }`}
                    >
                      {check.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 align-top text-slate-600 space-y-1">
                    <div>{check.evidence}</div>
                    {check.status === "FAIL" && (
                      <div className="text-red-700 font-medium">
                        Remediation: {check.remediation}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="border border-slate-200 bg-slate-950 text-slate-100 overflow-hidden">
        <div className="px-5 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs font-mono text-slate-400">
          <span>op-readiness/2.0 JSON Bundle</span>
          <span>Draft 2020-12 compliant</span>
        </div>
        <div className="p-5 overflow-x-auto max-h-[360px]">
          <pre className="font-mono text-[11px] leading-relaxed whitespace-pre">
            {prettyJsonStringify(bundle)}
          </pre>
        </div>
      </div>
    </div>
  );
}
