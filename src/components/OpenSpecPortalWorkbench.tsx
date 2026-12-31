import { useMemo, useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  compileSpecPortalSnapshot,
  formatChecklistMarkdown,
} from "../../packages/spec-portal/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface Props {
  readonly language: LanguageCode;
  readonly copyLabel: string;
  readonly copiedLabel: string;
  readonly downloadLabel: string;
}

export function OpenSpecPortalWorkbench({
  language,
  copyLabel,
  copiedLabel,
  downloadLabel,
}: Props) {
  const t = language === "EN";
  const [search, setSearch] = useState("");
  const [copiedChecklist, setCopiedChecklist] = useState(false);

  const snapshot = useMemo(() => compileSpecPortalSnapshot(), []);
  const checklistMd = useMemo(
    () => formatChecklistMarkdown(language),
    [language]
  );

  const filteredSchemas = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return snapshot.schemas;
    return snapshot.schemas.filter(
      (s) =>
        s.schemaId.toLowerCase().includes(q) ||
        s.version.toLowerCase().includes(q) ||
        s.titleEn.toLowerCase().includes(q) ||
        s.titleId.toLowerCase().includes(q)
    );
  }, [search, snapshot.schemas]);

  const handleCopyChecklist = async () => {
    try {
      await navigator.clipboard.writeText(checklistMd);
      setCopiedChecklist(true);
      setTimeout(() => setCopiedChecklist(false), 1600);
    } catch {
      setCopiedChecklist(false);
    }
  };

  const handleDownloadManifest = () => {
    const blob = new Blob([prettyJsonStringify(snapshot)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-spec-portal-12.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-4 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200 text-xs">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Draft 2020-12 Schemas" : "Skema Draft 2020-12"}
            </span>
            <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {String(snapshot.schemaCount)}
          </div>
          <div className="font-mono text-[11px] text-slate-500 mt-0.5">
            V1.0 – V12.0
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] text-slate-500">PEG_USD_MICRO</div>
          <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-1">
            {snapshot.canonicalConstants.pegUsdMicro}n
          </div>
          <div className="font-mono text-[11px] text-slate-500 mt-0.5">
            MICRO_SCALE={snapshot.canonicalConstants.microScale}n
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] text-slate-500">MIN_RESERVE_BPS</div>
          <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-1">
            {snapshot.canonicalConstants.minReserveBps}n
          </div>
          <div className="font-mono text-[11px] text-slate-500 mt-0.5">
            FALLBACK_FX={snapshot.canonicalConstants.defaultUsdIdrRate}n
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Spec Manifest Digest" : "Digest Manifes Spek"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {snapshot.contentDigestSha256}
          </div>
          <div className="font-mono text-[11px] text-slate-500 mt-0.5">
            AI_DIRECT_SIGNING: false
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              t ? "Filter schemas (e.g. passport, 12.0, solvency)..." : "Cari skema (cth. passport, 12.0, solvency)..."
            }
            className="w-full sm:w-80 px-3 py-1.5 border border-slate-200 text-xs font-mono"
          />
          <button
            type="button"
            onClick={handleDownloadManifest}
            className="px-3 py-1.5 border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadLabel}
          </button>
        </div>

        <div className="border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">{t ? "Version" : "Versi"}</th>
                <th className="px-4 py-2.5 font-medium">{t ? "Schema ID" : "ID Skema"}</th>
                <th className="px-4 py-2.5 font-medium">{t ? "Description" : "Deskripsi"}</th>
                <th className="px-4 py-2.5 font-medium">{t ? "Path" : "Berkas"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSchemas.map((s) => (
                <tr key={s.schemaId}>
                  <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                    {s.version}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-blue-900 whitespace-nowrap">
                    {s.schemaId}
                  </td>
                  <td className="px-4 py-2.5 text-slate-700">
                    <div className="font-medium text-slate-900">
                      {t ? s.titleEn : s.titleId}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {t ? s.summaryEn : s.summaryId}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                    {s.filePath}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="border border-slate-200 bg-white overflow-x-auto">
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900">
          {t ? "Enforced Protocol Invariants Matrix" : "Matriks Invarian Protokol"}
        </div>
        <table className="w-full text-xs text-left">
          <thead className="border-b border-slate-200 text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">ID</th>
              <th className="px-4 py-2.5 font-medium">{t ? "Domain" : "Domain"}</th>
              <th className="px-4 py-2.5 font-medium">{t ? "Error Code" : "Kode Galat"}</th>
              <th className="px-4 py-2.5 font-medium">{t ? "Rule" : "Aturan"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {snapshot.invariants.map((inv) => (
              <tr key={inv.invariantId}>
                <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                  {inv.invariantId}
                </td>
                <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">
                  {inv.domain}
                </td>
                <td className="px-4 py-2.5 font-mono text-[11px] text-red-700 whitespace-nowrap">
                  {inv.errorCode}
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {t ? inv.ruleEn : inv.ruleId}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Bilingual Integration Checklist (Markdown)" : "Daftar Periksa Integrasi Dwibahasa (Markdown)"}
          </h3>
          <button
            type="button"
            onClick={() => void handleCopyChecklist()}
            className="px-3 py-1.5 border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
          >
            {copiedChecklist ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                {copiedLabel}
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                {copyLabel}
              </>
            )}
          </button>
        </div>
        <pre className="p-3 bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
          {checklistMd}
        </pre>
      </div>
    </div>
  );
}
