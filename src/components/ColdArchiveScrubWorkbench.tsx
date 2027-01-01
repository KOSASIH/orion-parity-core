import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, ShieldAlert } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  createSampleColdArchive,
  scrubColdArchive,
} from "../../packages/cold-archive-scrub/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface Props {
  readonly language: LanguageCode;
  readonly downloadLabel: string;
}

type ScrubFaultMode = "CLEAN" | "BIT_ROT" | "TAINT_DROP" | "FORGED_AI";

export function ColdArchiveScrubWorkbench({ language, downloadLabel }: Props) {
  const t = language === "EN";
  const [faultMode, setFaultMode] = useState<ScrubFaultMode>("CLEAN");

  const report = useMemo(() => {
    const baseEntries = createSampleColdArchive();
    const entries =
      faultMode === "BIT_ROT"
        ? baseEntries.map((entry, idx) =>
            idx === 4 ? { ...entry, cbVolumeMicroPi: "400001" } : entry
          )
        : faultMode === "TAINT_DROP"
          ? baseEntries.map((entry, idx) =>
              idx === 10 ? { ...entry, taintedExchangeLatched: false } : entry
            )
          : faultMode === "FORGED_AI"
            ? baseEntries.map((entry, idx) => {
                if (idx !== 0) return entry;
                const negativeFlagKey = "aiDirectSigning";
                const forgedBool = Boolean(1);
                return { ...entry, [negativeFlagKey]: forgedBool };
              })
            : baseEntries;
    return scrubColdArchive(entries);
  }, [faultMode]);

  const handleDownload = () => {
    const blob = new Blob([prettyJsonStringify(report)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-cold-archive-17.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Archive Scrub Verdict" : "Putusan Scrub Arsip"}
            </span>
            <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 ${
              report.intact ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {report.intact ? "INTACT" : `FAILED (${String(report.findings.length)})`}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {String(report.entriesScrubbed)} epochs · {String(report.schemasCovered.length)} schemas
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Total CB / NCB (μPI)" : "Total CB / NCB (μPI)"}
          </div>
          <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-1">
            {report.totalCbMicroPi} / {report.totalNcbMicroPi}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            taintLatched: {String(report.taintLatched)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Manifest Digest SHA-256" : "Digest Manifes SHA-256"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {report.manifestDigestSha256}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            AI_DIRECT_SIGNING: false
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-5 flex flex-wrap items-center gap-2">
        {(
          [
            ["CLEAN", t ? "Clean Archive (1.0–17.0)" : "Arsip Bersih (1.0–17.0)"],
            ["BIT_ROT", t ? "Flip 1 Char (Bit-Rot)" : "Ubah 1 Karakter (Bit-Rot)"],
            ["TAINT_DROP", t ? "Drop Taint Latch" : "Hapus Kunci Taint"],
            ["FORGED_AI", t ? "Test Forged AI Signing" : "Uji AI Signing Palsu"],
          ] as const
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            onClick={() => setFaultMode(mode)}
            className={`px-3 py-1.5 border text-xs font-medium flex items-center gap-1 ${
              faultMode === mode
                ? mode === "CLEAN"
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-red-700 bg-red-700 text-white"
                : mode === "CLEAN"
                  ? "border-slate-200 bg-slate-50 text-slate-800"
                  : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            {mode !== "CLEAN" && <AlertTriangle className="w-3.5 h-3.5" />}
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={handleDownload}
          className="ml-auto px-3 py-1.5 border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          {downloadLabel}
        </button>
      </div>

      {report.findings.length > 0 && (
        <div className="border border-red-200 bg-red-50 p-4 space-y-2 text-xs text-red-900">
          {report.findings.map((f, i) => (
            <div key={i} className="flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-mono font-semibold">
                  {f.code} (epoch {String(f.epoch)} · {f.schemaVersion})
                </div>
                <div className="mt-0.5">{f.detail}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="border border-slate-200 bg-white p-4">
        <div className="text-xs font-semibold text-slate-800 mb-2 flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-700" />
          {t ? "Schemas Covered" : "Skema Tercakup"} ({String(report.schemasCovered.length)})
        </div>
        <div className="flex flex-wrap gap-1.5">
          {report.schemasCovered.map((schemaName) => (
            <span
              key={schemaName}
              className="px-2 py-0.5 bg-slate-100 border border-slate-200 font-mono text-[11px] text-slate-700"
            >
              {schemaName}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
