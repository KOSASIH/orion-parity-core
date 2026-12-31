import { useMemo, useState } from "react";
import { AlertTriangle, Download, ShieldCheck } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  type ConformanceGuardMutations,
  runConformanceSuite,
  type VenueConformanceProfile,
} from "../../packages/conformance-suite/src/index.ts";

interface ConformanceSuiteWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly selectedProfile: VenueConformanceProfile;
  readonly onSelectProfile: (profile: VenueConformanceProfile) => void;
  readonly downloadLabel: string;
}

const PROFILES: ReadonlyArray<VenueConformanceProfile> = [
  "EXCHANGE_DEPOSIT_GATEWAY",
  "CUSTODIAN_VAULT_ADAPTER",
  "WALLET_PROVIDER_SDK",
  "DOMESTIC_RAIL_SIMULATOR",
];

export function ConformanceSuiteWorkbench({
  language,
  auditorMode,
  selectedProfile,
  onSelectProfile,
  downloadLabel,
}: ConformanceSuiteWorkbenchProps) {
  const t = language === "EN";

  const [mutations, setMutations] = useState<ConformanceGuardMutations>({});

  const report = useMemo(
    () => runConformanceSuite(selectedProfile, mutations),
    [selectedProfile, mutations]
  );

  const toggleMutation = (key: keyof ConformanceGuardMutations) => {
    setMutations((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleDownloadReport = () => {
    const json = prettyJsonStringify(report);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `op-conformance-4.0-${selectedProfile.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const mutationControls: ReadonlyArray<{
    readonly key: keyof ConformanceGuardMutations;
    readonly labelEn: string;
    readonly labelId: string;
  }> = [
    {
      key: "allowNcbToCbPromotion",
      labelEn: "Mutate CONF-01: Allow NCB → CB promotion",
      labelId: "Mutasi CONF-01: Izinkan promosi NCB → CB",
    },
    {
      key: "allowMixedDustAsCb",
      labelEn: "Mutate CONF-02: Keep mixed dust as CB",
      labelId: "Mutasi CONF-02: Pertahankan debu campuran sebagai CB",
    },
    {
      key: "roundUsdValuationDownByOne",
      labelEn: "Mutate CONF-03: Drift valuation by -1n μUSD",
      labelId: "Mutasi CONF-03: Geser valuasi -1n μUSD",
    },
    {
      key: "skipReserveGate",
      labelEn: "Mutate CONF-05: Bypass 10,000 bps reserve gate",
      labelId: "Mutasi CONF-05: Lewati gerbang cadangan 10.000 bps",
    },
    {
      key: "forgeAiDirectSigningTrue",
      labelEn: "Mutate CONF-06: Forge aiDirectSigning = true",
      labelId: "Mutasi CONF-06: Palsukan aiDirectSigning = true",
    },
    {
      key: "lowerQuorumThresholdToTwo",
      labelEn: "Mutate CONF-07: Lower quorum threshold to 2-of-5",
      labelId: "Mutasi CONF-07: Turunkan ambang kuorum ke 2-dari-5",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Overall Conformance Status" : "Status Konformansi Keseluruhan"}
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 flex items-center gap-2 ${
              report.overallStatus === "CONFORMANT"
                ? "text-emerald-700"
                : "text-red-700"
            }`}
          >
            {report.overallStatus === "CONFORMANT" ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{report.overallStatus}</span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {report.schema} · aiDirectSigning={String(report.aiDirectSigning)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Vectors Passed" : "Vektor Lulus"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {report.passedVectors} / {report.totalVectors}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {report.failedVectors} {t ? "failed" : "gagal"}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Report Digest (SHA-256)" : "Digest Laporan (SHA-256)"}
          </div>
          <div className="font-mono text-xs text-slate-900 mt-1.5 truncate">
            {report.contentDigestSha256}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {t ? "Signed-free deterministic digest" : "Digest deterministik tanpa tanda tangan"}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 border border-slate-200 bg-white p-5 space-y-4">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "Venue Profile" : "Profil Venue"}
            </h3>
            <select
              value={selectedProfile}
              disabled={auditorMode}
              onChange={(e) =>
                onSelectProfile(e.target.value as VenueConformanceProfile)
              }
              className="w-full px-2.5 py-2 border border-slate-300 bg-white font-mono text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
            >
              {PROFILES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {t ? "Adversarial Guard Mutations" : "Mutasi Penjaga Adversarial"}
              </h3>
              <button
                type="button"
                onClick={() => setMutations({})}
                className="text-[11px] text-blue-800 hover:underline font-medium"
              >
                {t ? "Clear" : "Bersihkan"}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {t
                ? "Toggle any guard defect locally to verify that the suite flips immediately to NON_CONFORMANT."
                : "Aktifkan simulasi cacat penjaga secara lokal untuk membuktikan suite langsung berubah menjadi NON_CONFORMANT."}
            </p>
            <div className="space-y-2">
              {mutationControls.map((ctrl) => (
                <label
                  key={ctrl.key}
                  className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={Boolean(mutations[ctrl.key])}
                    onChange={() => toggleMutation(ctrl.key)}
                  />
                  <span>{t ? ctrl.labelEn : ctrl.labelId}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={handleDownloadReport}
              className="w-full py-2 px-3 border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              {downloadLabel} (op-conformance/4.0)
            </button>
          </div>
        </div>

        <div className="xl:col-span-8 border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "Conformance Test Vector Matrix" : "Matriks Vektor Uji Konformansi"}
            </h3>
            <span className="font-mono text-[11px] text-slate-500">
              {selectedProfile}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium">Vector</th>
                  <th className="py-2.5 px-3 font-medium">Expected</th>
                  <th className="py-2.5 px-4 font-medium">Observed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.vectors.map((vec) => (
                  <tr
                    key={vec.vectorId}
                    className={vec.passed ? "hover:bg-slate-50" : "bg-red-50/60"}
                  >
                    <td
                      className={`py-2.5 px-4 font-mono font-semibold whitespace-nowrap ${
                        vec.passed ? "text-emerald-700" : "text-red-700"
                      }`}
                    >
                      {vec.passed ? "PASS" : "FAIL"}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-mono text-slate-900">{vec.vectorId}</div>
                      <div className="text-[11px] text-slate-500">{vec.title}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                      {vec.expected}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-800">
                      <div>{vec.observed}</div>
                      {!vec.passed && (
                        <div className="text-red-700 font-semibold mt-0.5">
                          {vec.errorCode}
                        </div>
                      )}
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
