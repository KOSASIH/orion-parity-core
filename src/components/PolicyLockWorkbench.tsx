import { useMemo } from "react";
import { AlertTriangle, CheckCircle2, Download, Lock, ShieldAlert } from "lucide-react";
import {
  type LanguageCode,
  PEG_USD_MICRO,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  CANONICAL_POLICY_BASELINE,
  evaluatePolicyDiff,
} from "../../packages/policy-lock/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface Props {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly minReserveBps: string;
  readonly pegUsdMicro: string;
  readonly aiDirectSigning: boolean;
  readonly allowPromotion: boolean;
  readonly mergeRails: boolean;
  readonly onUpdateDiff: (next: {
    readonly minReserveBps: string;
    readonly pegUsdMicro: string;
    readonly aiDirectSigning: boolean;
    readonly allowPromotion: boolean;
    readonly mergeRails: boolean;
  }) => void;
  readonly downloadLabel: string;
}

export function PolicyLockWorkbench({
  language,
  auditorMode,
  minReserveBps,
  pegUsdMicro,
  aiDirectSigning,
  allowPromotion,
  mergeRails,
  onUpdateDiff,
  downloadLabel,
}: Props) {
  const t = language === "EN";

  const report = useMemo(
    () =>
      evaluatePolicyDiff({
        minReserveBps,
        pegUsdMicro,
        aiDirectSigning,
        allowNcbToCbPromotion: allowPromotion,
        mergeCryptoIntoDomesticRails: mergeRails,
        domesticRailsDecoupled: mergeRails ? ["BI-FAST"] : ["BI-FAST", "QRIS"],
      }),
    [minReserveBps, pegUsdMicro, aiDirectSigning, allowPromotion, mergeRails]
  );

  const handleReset = () => {
    if (auditorMode) return;
    onUpdateDiff({
      minReserveBps: CANONICAL_POLICY_BASELINE.minReserveBps,
      pegUsdMicro: PEG_USD_MICRO.toString(10),
      aiDirectSigning: false,
      allowPromotion: false,
      mergeRails: false,
    });
  };

  const handleDownload = () => {
    if (!report.locked) return;
    const blob = new Blob([prettyJsonStringify(report)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-policy-lock-15.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Policy Lock Verdict" : "Putusan Kunci Kebijakan"}
            </span>
            <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 ${
              report.locked ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {report.locked ? "LOCKED / CLEAN" : "VIOLATION BLOCKED"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {String(report.violations.length)} violation(s) · {String(report.checksEvaluated)} checks
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Canonical Reserve Floor" : "Batas Bawah Cadangan Kanonis"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {CANONICAL_POLICY_BASELINE.minReserveBps} bps
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            proposed: {minReserveBps} bps
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Policy Report Digest" : "Digest Laporan Kebijakan"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {report.contentDigestSha256}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            BI-FAST &amp; QRIS decoupled
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="space-y-1">
            <span className="text-slate-600">Proposed MIN_RESERVE_BPS</span>
            <input
              disabled={auditorMode}
              value={minReserveBps}
              onChange={(e) =>
                onUpdateDiff({
                  minReserveBps: e.target.value,
                  pegUsdMicro,
                  aiDirectSigning,
                  allowPromotion,
                  mergeRails,
                })
              }
              className="w-full px-3 py-2 border border-slate-200 font-mono disabled:bg-slate-50"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-600">Proposed PEG_USD_MICRO</span>
            <input
              disabled={auditorMode}
              value={pegUsdMicro}
              onChange={(e) =>
                onUpdateDiff({
                  minReserveBps,
                  pegUsdMicro: e.target.value,
                  aiDirectSigning,
                  allowPromotion,
                  mergeRails,
                })
              }
              className="w-full px-3 py-2 border border-slate-200 font-mono disabled:bg-slate-50"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={auditorMode}
            onClick={() =>
              onUpdateDiff({
                minReserveBps: "9999",
                pegUsdMicro,
                aiDirectSigning,
                allowPromotion,
                mergeRails,
              })
            }
            className="px-3 py-1.5 border border-amber-200 bg-amber-50 text-amber-900 text-xs font-medium flex items-center gap-1 disabled:opacity-40"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            {t ? "Test 9,999 bps Floor" : "Uji Batas 9.999 bps"}
          </button>
          <button
            type="button"
            disabled={auditorMode}
            onClick={() =>
              onUpdateDiff({
                minReserveBps,
                pegUsdMicro,
                aiDirectSigning: !aiDirectSigning,
                allowPromotion,
                mergeRails,
              })
            }
            className={`px-3 py-1.5 border text-xs font-medium disabled:opacity-40 ${
              aiDirectSigning
                ? "border-red-700 bg-red-700 text-white"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            aiDirectSigning: {String(aiDirectSigning)}
          </button>
          <button
            type="button"
            disabled={auditorMode}
            onClick={() =>
              onUpdateDiff({
                minReserveBps,
                pegUsdMicro,
                aiDirectSigning,
                allowPromotion: !allowPromotion,
                mergeRails,
              })
            }
            className={`px-3 py-1.5 border text-xs font-medium disabled:opacity-40 ${
              allowPromotion
                ? "border-red-700 bg-red-700 text-white"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            allowNcbToCbPromotion: {String(allowPromotion)}
          </button>
          <button
            type="button"
            disabled={auditorMode}
            onClick={() =>
              onUpdateDiff({
                minReserveBps,
                pegUsdMicro,
                aiDirectSigning,
                allowPromotion,
                mergeRails: !mergeRails,
              })
            }
            className={`px-3 py-1.5 border text-xs font-medium disabled:opacity-40 ${
              mergeRails
                ? "border-red-700 bg-red-700 text-white"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            mergeCryptoIntoDomesticRails: {String(mergeRails)}
          </button>
          <button
            type="button"
            disabled={auditorMode}
            onClick={handleReset}
            className="px-3 py-1.5 border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 flex items-center gap-1 disabled:opacity-40"
          >
            <Lock className="w-3.5 h-3.5" />
            {t ? "Restore Baseline" : "Pulihkan Baseline"}
          </button>
          <button
            type="button"
            disabled={!report.locked}
            onClick={handleDownload}
            className="ml-auto px-3 py-1.5 border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadLabel}
          </button>
        </div>
      </div>

      {report.locked ? (
        <div className="border border-emerald-200 bg-white p-4 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>
            {t
              ? "All canonical invariants match baseline locks. Safe to export."
              : "Seluruh invarian kanonis sesuai kunci baseline. Aman diekspor."}
          </span>
        </div>
      ) : (
        <div className="border border-red-200 bg-red-50 divide-y divide-red-200">
          {report.violations.map((v) => (
            <div key={v.ruleId} className="p-4 text-xs text-red-900 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-mono font-semibold">
                  {v.code} · {v.ruleId} ({v.target})
                </div>
                <div className="mt-0.5">{v.message}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
