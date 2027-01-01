import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, Globe, RefreshCw, ShieldAlert } from "lucide-react";
import {
  AI_DIRECT_SIGNING,
  DEFAULT_USD_IDR_RATE,
  EXECUTION_MODE,
  type LanguageCode,
  MICRO_SCALE,
  MIN_RESERVE_BPS,
  PEG_USD_MICRO,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  DEFAULT_DEPLOY_TARGET_URL,
  type DeploySmokeReportV18,
  evaluateDeploySmoke,
  runLiveUrlDeploySmoke,
} from "../../packages/deploy-smoke/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface Props {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly targetUrl: string;
  readonly onUpdateTargetUrl: (nextUrl: string) => void;
  readonly downloadLabel: string;
}

export function DeploySmokeWorkbench({
  language,
  auditorMode,
  targetUrl,
  onUpdateTargetUrl,
  downloadLabel,
}: Props) {
  const t = language === "EN";
  const [liveReport, setLiveReport] = useState<DeploySmokeReportV18 | null>(null);
  const [checking, setChecking] = useState(false);

  const runtimeReport = useMemo<DeploySmokeReportV18>(() => {
    const titleText = typeof document !== "undefined" ? document.title : "ORION-PARITY Command Center";
    const bodyText =
      typeof document !== "undefined" && document.body ? document.body.innerText : "";
    const runtimeCorpus = [
      titleText,
      EXECUTION_MODE,
      `AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)}`,
      `MICRO_SCALE: ${MICRO_SCALE.toString(10)}`,
      `PEG_USD_MICRO: ${PEG_USD_MICRO.toString(10)}`,
      `DEFAULT_USD_IDR_RATE: ${DEFAULT_USD_IDR_RATE.toString(10)}`,
      `MIN_RESERVE_BPS: ${MIN_RESERVE_BPS.toString(10)}`,
      bodyText,
    ].join("\n");

    return evaluateDeploySmoke({
      target: typeof window !== "undefined" ? window.location.origin : "browser-runtime",
      targetKind: "BROWSER_RUNTIME",
      sourceLabel: "SANDBOX_DETERMINISTIC",
      assets: [{ path: "active-dom-runtime", content: runtimeCorpus }],
    });
  }, []);

  const activeReport = liveReport ?? runtimeReport;

  const handleRunLiveCheck = async () => {
    const safeUrl = targetUrl.trim() || DEFAULT_DEPLOY_TARGET_URL;
    setChecking(true);
    try {
      const result = await runLiveUrlDeploySmoke(safeUrl);
      setLiveReport(result);
    } finally {
      setChecking(false);
    }
  };

  const handleResetToRuntime = () => {
    setLiveReport(null);
  };

  const handleUrlChange = (nextUrl: string) => {
    if (auditorMode) return;
    onUpdateTargetUrl(nextUrl);
  };

  const handleDownload = () => {
    const blob = new Blob([prettyJsonStringify(activeReport)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-deploy-smoke-18.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Smoke Verdict" : "Putusan Uji Asap"}
            </span>
            <ProvenanceBadge label={activeReport.sourceLabel} />
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 ${
              activeReport.overallStatus === "PASS"
                ? "text-emerald-700"
                : activeReport.overallStatus === "UNAVAILABLE"
                  ? "text-amber-700"
                  : "text-red-700"
            }`}
          >
            {activeReport.overallStatus}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {activeReport.targetKind} · {String(activeReport.assetsScanned)} asset(s)
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Runtime Guardrails" : "Penjaga Runtime"}
          </div>
          <div className="font-mono text-xs font-semibold text-slate-900 mt-1">
            {EXECUTION_MODE}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            AI_DIRECT_SIGNING: {String(AI_DIRECT_SIGNING)} · secrets: {String(activeReport.secretScanFindings.length)} · floats: {String(activeReport.floatScanFindings.length)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Report Digest SHA-256" : "Digest Laporan SHA-256"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {activeReport.contentDigestSha256}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {activeReport.schema}
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col md:flex-row gap-2 md:items-center">
          <label className="text-xs font-medium text-slate-600 shrink-0" htmlFor="deploy-smoke-url">
            {t ? "Target Deployment URL" : "URL Deployment Target"}
          </label>
          <input
            id="deploy-smoke-url"
            type="url"
            value={targetUrl}
            disabled={auditorMode}
            onChange={(e) => handleUrlChange(e.target.value)}
            placeholder={DEFAULT_DEPLOY_TARGET_URL}
            className="flex-1 px-3 py-1.5 border border-slate-200 bg-slate-50 disabled:opacity-60 font-mono text-xs text-slate-900"
          />
          <button
            type="button"
            onClick={() => {
              void handleRunLiveCheck();
            }}
            disabled={checking}
            className="px-3 py-1.5 border border-slate-900 bg-slate-900 text-white text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            {checking ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Globe className="w-3.5 h-3.5" />
            )}
            {checking
              ? t
                ? "Checking..."
                : "Memeriksa..."
              : t
                ? "Run Read-Only Live Check"
                : "Uji Live Baca-Saja"}
          </button>
          {liveReport !== null && (
            <button
              type="button"
              onClick={handleResetToRuntime}
              className="px-3 py-1.5 border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50"
            >
              {t ? "Inspect Local Runtime" : "Periksa Runtime Lokal"}
            </button>
          )}
          <button
            type="button"
            onClick={handleDownload}
            className="px-3 py-1.5 border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadLabel}
          </button>
        </div>

        <p className="text-xs text-slate-500">
          {t
            ? "Browser checks are strictly read-only. If the target deployment blocks cross-origin reads (CORS) or the device is offline, the monitor reports honest UNAVAILABLE with the exact error instead of fabricating a passing result."
            : "Pemeriksaan browser bersifat baca-saja. Jika target memblokir CORS atau perangkat luring, monitor menampilkan status UNAVAILABLE jujur beserta pesan galat tanpa memalsukan hasil lulus."}
        </p>
      </div>

      {activeReport.findings.length > 0 && (
        <div
          className={`border p-4 space-y-2 text-xs ${
            activeReport.overallStatus === "UNAVAILABLE"
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {activeReport.findings.map((f, idx) => (
            <div key={`${f.code}-${idx}`} className="flex items-start gap-2">
              {activeReport.overallStatus === "UNAVAILABLE" ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-mono font-semibold">
                  [{f.code}] {f.target}
                </div>
                <div className="mt-0.5">{f.detail}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-800 mb-3">
            {t ? "Required Boundary Markers" : "Penanda Batas Wajib"}
          </div>
          <div className="space-y-2">
            {activeReport.markersChecked.map((m) => (
              <div
                key={m.marker}
                className="flex items-center justify-between border border-slate-100 px-3 py-2 text-xs"
              >
                <span className="font-mono text-slate-800">{m.marker}</span>
                <span
                  className={`font-mono font-semibold flex items-center gap-1 ${
                    m.present ? "text-emerald-700" : "text-amber-700"
                  }`}
                >
                  {m.present ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                  {m.present ? "PRESENT" : "MISSING / N/A"}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-800 mb-3">
            {t ? "Baseline Security Headers" : "Header Keamanan Dasar"}
          </div>
          <div className="space-y-2">
            {activeReport.securityHeaders.map((h) => (
              <div
                key={h.header}
                className="flex items-center justify-between gap-2 border border-slate-100 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-mono text-slate-800 truncate">{h.header}</div>
                  <div className="font-mono text-[11px] text-slate-500 truncate">{h.observed}</div>
                </div>
                <span
                  className={`font-mono font-semibold shrink-0 ${
                    h.status === "PASS"
                      ? "text-emerald-700"
                      : h.status === "FAIL"
                        ? "text-red-700"
                        : "text-amber-700"
                  }`}
                >
                  {h.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
