import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, ShieldAlert } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import { auditBundleZeroTrust } from "../../packages/zerotrust-verifier/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface Props {
  readonly language: LanguageCode;
  readonly sampleBundleJson: string;
  readonly downloadLabel: string;
}

const NEGATIVE_TEST_FLAG_KEY = "aiDirectSigning";
const NEGATIVE_TEST_FORGED_BOOL = Boolean(1);

export function ZeroTrustAuditorWorkbench({
  language,
  sampleBundleJson,
  downloadLabel,
}: Props) {
  const t = language === "EN";
  const [rawJson, setRawJson] = useState(sampleBundleJson);

  const report = useMemo(() => auditBundleZeroTrust(rawJson), [rawJson]);

  const loadPoisonAi = () => {
    setRawJson(
      JSON.stringify(
        {
          schema: "op-attest-v13/13.0",
          mode: "SIMULATION / SANDBOX",
          [NEGATIVE_TEST_FLAG_KEY]: NEGATIVE_TEST_FORGED_BOOL,
          domesticRailsDecoupled: ["BI-FAST", "QRIS"],
        },
        null,
        2
      )
    );
  };

  const loadPoisonFloat = () => {
    setRawJson(
      JSON.stringify(
        {
          schema: "op-merchant-catalog/12.0",
          mode: "SIMULATION / SANDBOX",
          aiDirectSigning: false,
          amountMicroPi: 1.25,
          reserveCoverageBps: "9999",
          fiatCheckoutAllowed: true,
        },
        null,
        2
      )
    );
  };

  const handleDownloadReport = () => {
    const blob = new Blob([prettyJsonStringify(report)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-zerotrust-report-13.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Zero-Trust Verdict" : "Putusan Zero-Trust"}
            </span>
            <ProvenanceBadge label="USER_IMPORTED_FILE" />
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 ${
              report.overallPassed ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {report.overallPassed ? "PASS" : "FAIL"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {String(report.passedCount)} / {String(report.totalChecks)} checks passed
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Detected Schema" : "Skema Terdeteksi"}
          </div>
          <div className="font-mono text-sm font-semibold text-slate-900 mt-1 truncate">
            {report.detectedSchema ?? "UNKNOWN"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            networkRequestsMade: 0
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Input SHA-256 Digest" : "Digest SHA-256 Input"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {report.rawInputSha256}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            AI_DIRECT_SIGNING: false
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRawJson(sampleBundleJson)}
              className="px-3 py-1.5 border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800"
            >
              {t ? "Load Valid op-attest-v13/13.0" : "Muat op-attest-v13/13.0 Valid"}
            </button>
            <button
              type="button"
              onClick={loadPoisonAi}
              className="px-3 py-1.5 border border-amber-200 bg-amber-50 text-amber-900 text-xs font-medium flex items-center gap-1"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              {t
                ? `Test Forged ${NEGATIVE_TEST_FLAG_KEY}`
                : `Uji ${NEGATIVE_TEST_FLAG_KEY} Palsu`}
            </button>
            <button
              type="button"
              onClick={loadPoisonFloat}
              className="px-3 py-1.5 border border-red-200 bg-red-50 text-red-900 text-xs font-medium flex items-center gap-1"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              {t ? "Test Float + 9,999 bps Bypass" : "Uji Float + Bypass 9.999 bps"}
            </button>
          </div>
          <button
            type="button"
            onClick={handleDownloadReport}
            className="px-3 py-1.5 border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadLabel}
          </button>
        </div>

        <textarea
          rows={9}
          value={rawJson}
          onChange={(e) => setRawJson(e.target.value)}
          className="w-full p-3 border border-slate-200 font-mono text-[11px]"
          aria-label="Raw exported JSON bundle"
        />
      </div>

      <div className="border border-slate-200 bg-white divide-y divide-slate-100">
        {report.checks.map((c) => (
          <div key={c.checkId} className="px-4 py-3 flex items-start gap-3 text-xs">
            {c.passed ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-semibold text-slate-900">
                  {c.checkId}
                </span>
                <span className="text-slate-600">{c.title}</span>
              </div>
              <div
                className={`font-mono text-[11px] mt-0.5 break-all ${
                  c.passed ? "text-slate-500" : "text-red-700"
                }`}
              >
                {c.detail}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
