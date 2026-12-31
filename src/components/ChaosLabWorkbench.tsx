import { useMemo, useState } from "react";
import { Download, Play, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  type LanguageCode,
  parseUnsignedBigInt,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import { runChaosSuite } from "../../packages/chaos-lab/src/index.ts";

interface ChaosLabWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly seedString: string;
  readonly onUpdateSeed: (seed: string) => void;
}

export function ChaosLabWorkbench({
  language,
  auditorMode,
  seedString,
  onUpdateSeed,
}: ChaosLabWorkbenchProps) {
  const [draftSeed, setDraftSeed] = useState(seedString);
  const [seedError, setSeedError] = useState<string | null>(null);
  const t = language === "EN";

  const report = useMemo(() => {
    try {
      const seedBig = parseUnsignedBigInt(seedString, "seed");
      return runChaosSuite(seedBig);
    } catch {
      return runChaosSuite(20261231n);
    }
  }, [seedString]);

  const handleRun = (e: React.FormEvent) => {
    e.preventDefault();
    if (auditorMode) return;
    setSeedError(null);
    try {
      parseUnsignedBigInt(draftSeed, "seed");
      onUpdateSeed(draftSeed.trim());
    } catch (err) {
      setSeedError(err instanceof Error ? err.message : "Invalid BigInt seed");
    }
  };

  const handleExportReport = () => {
    const json = prettyJsonStringify(report);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `op-chaos-report-seed-${report.seed}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="border border-slate-200 bg-white">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "Deterministic Seeded Fault Report" : "Laporan Gangguan Ber-Seed Deterministik"}
            </h3>
            <p className="text-xs font-mono text-slate-500">
              {report.schema} · seed={report.seed} · digest={report.contentDigestSha256.slice(0, 18)}... · no signing keys
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form onSubmit={handleRun} className="flex items-center gap-2">
              <input
                type="text"
                value={draftSeed}
                disabled={auditorMode}
                aria-label="Chaos seed BigInt"
                onChange={(e) => setDraftSeed(e.target.value)}
                className="w-32 px-2.5 py-1.5 border border-slate-300 bg-white font-mono tabular-nums text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
              />
              <button
                type="submit"
                disabled={auditorMode}
                className="px-3 py-1.5 bg-blue-900 text-white text-xs font-medium hover:bg-blue-800 flex items-center gap-1.5 disabled:bg-slate-300 disabled:cursor-not-allowed whitespace-nowrap"
              >
                <Play className="w-3 h-3" />
                {t ? "Run Suite" : "Jalankan"}
              </button>
            </form>
            <button
              type="button"
              onClick={handleExportReport}
              className="px-3 py-1.5 border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {t ? "Export Report" : "Ekspor Laporan"}
            </button>
          </div>
        </div>

        {seedError && (
          <div className="px-6 py-2.5 bg-red-50 border-b border-red-200 text-xs text-red-800">
            {seedError}
          </div>
        )}

        <div className="px-6 py-3.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2">
            {report.allDefensesHeld ? (
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-red-700" />
            )}
            <span className="font-semibold text-slate-900">
              {report.allDefensesHeld
                ? t
                  ? `ALL DEFENSES HELD (${report.passedScenarios}/${report.totalScenarios})`
                  : `SELURUH PERTAHANAN BERTAHAN (${report.passedScenarios}/${report.totalScenarios})`
                : `DEFENSE FAILURE (${report.failedScenarios} failed)`}
            </span>
          </div>
          <span className="font-mono text-slate-500">
            aiDirectSigning: {String(report.aiDirectSigning)}
          </span>
        </div>

        <div className="divide-y divide-slate-200">
          {report.scenarios.map((scenario) => (
            <div key={scenario.scenarioId} className="p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono text-slate-500">
                      {scenario.scenarioId}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="font-semibold text-slate-900">
                      {scenario.title}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{scenario.observedOutcome}</p>
                </div>
                <span
                  className={`font-mono text-xs font-semibold px-2.5 py-1 border whitespace-nowrap ${
                    scenario.passed
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : "bg-red-50 border-red-200 text-red-800"
                  }`}
                >
                  {scenario.passed ? "PASS" : "FAIL"}
                </span>
              </div>

              <div className="bg-slate-50 border border-slate-100 p-3 space-y-1 font-mono text-[11px] text-slate-700">
                {scenario.steps.map((step, idx) => (
                  <div key={idx}>
                    {idx + 1}. {step}
                  </div>
                ))}
              </div>
              <div className="font-mono text-[11px] text-slate-400 break-all">
                traceDigestSha256: {scenario.traceDigestSha256}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
