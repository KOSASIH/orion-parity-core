import { type DragEvent, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck, Copy, Download, ShieldAlert, Upload } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  buildPrChecklistMarkdown,
  type ContributorFixtureInput,
  runContributorHarness,
} from "../../packages/contributor-harness/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";
import bridgePidualtxRaw from "../../examples/bridge-pidualtx.json?raw";
import bridgeAetherPiRaw from "../../examples/bridge-aether-pi.json?raw";
import bridgeStableRevoluterRaw from "../../examples/bridge-stable-revoluter.json?raw";
import bridgeCustomRaw from "../../examples/bridge-custom.json?raw";

interface Props {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly selectedFixture: string;
  readonly onSelectFixture: (fileName: string) => void;
  readonly copyLabel: string;
  readonly copiedLabel: string;
  readonly downloadLabel: string;
}

const BUNDLED_FIXTURES: ReadonlyArray<ContributorFixtureInput> = [
  { fileName: "bridge-pidualtx.json", rawJson: bridgePidualtxRaw },
  { fileName: "bridge-aether-pi.json", rawJson: bridgeAetherPiRaw },
  { fileName: "bridge-stable-revoluter.json", rawJson: bridgeStableRevoluterRaw },
  { fileName: "bridge-custom.json", rawJson: bridgeCustomRaw },
];

const ATTACK_PROMOTION_FIXTURE: ContributorFixtureInput = {
  fileName: "bridge-aether-promo-attack.json",
  rawJson: JSON.stringify(
    {
      batchId: "AETHER-PROMO-BLOCK-UI",
      profile: "aether-pi",
      aiDirectSigning: false,
      legs: [
        {
          legId: "AP-ATK-01",
          balanceType: "mPI",
          targetBalanceType: "sPI",
          amountPi: "1.000000",
          hopType: "ATTEMPT_PROMOTION_CB",
        },
      ],
    },
    null,
    2
  ),
};

export function ContributorHarnessWorkbench({
  language,
  auditorMode,
  selectedFixture,
  onSelectFixture,
  copyLabel,
  copiedLabel,
  downloadLabel,
}: Props) {
  const t = language === "EN";
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importedFixtures, setImportedFixtures] = useState<ReadonlyArray<ContributorFixtureInput>>([]);
  const [includePromoAttack, setIncludePromoAttack] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const activeFixtures = useMemo<ReadonlyArray<ContributorFixtureInput>>(() => {
    const base = [...BUNDLED_FIXTURES, ...importedFixtures];
    return includePromoAttack ? [...base, ATTACK_PROMOTION_FIXTURE] : base;
  }, [importedFixtures, includePromoAttack]);

  const report = useMemo(() => runContributorHarness(activeFixtures), [activeFixtures]);

  const activeRow =
    report.results.find((r) => r.fileName === selectedFixture) ?? report.results[0] ?? null;
  const activeRaw =
    activeFixtures.find((f) => f.fileName === activeRow?.fileName)?.rawJson ?? "";
  const isImportedActive = importedFixtures.some((f) => f.fileName === activeRow?.fileName);

  const checklistMarkdown = useMemo(() => buildPrChecklistMarkdown(report), [report]);

  const ingestFile = async (file: File) => {
    setUploadError(null);
    if (auditorMode) {
      setUploadError(
        t
          ? "AUDITOR read-only mode blocks importing custom fixture files."
          : "Mode baca-saja AUDITOR memblokir impor berkas fixture kustom."
      );
      return;
    }
    try {
      const rawJson = await file.text();
      setImportedFixtures((prev) => {
        const withoutDup = prev.filter((item) => item.fileName !== file.name);
        return [...withoutDup, { fileName: file.name, rawJson }];
      });
      onSelectFixture(file.name);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) {
      void ingestFile(file);
    }
  };

  const handleCopyChecklist = async () => {
    try {
      await navigator.clipboard.writeText(checklistMarkdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadReport = () => {
    const blob = new Blob([prettyJsonStringify(report)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-contributor-harness-18.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Harness Verdict" : "Putusan Harness"}
            </span>
            <ProvenanceBadge
              label={importedFixtures.length > 0 ? "USER_IMPORTED_FILE" : "SANDBOX_DETERMINISTIC"}
            />
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 ${
              report.overallStatus === "PASS" ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {report.overallStatus} ({String(report.fixturesPassed)}/{String(report.fixturesChecked)})
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {report.conformanceStatus} ({String(report.conformancePassedVectors)}/{String(report.conformanceTotalVectors)})
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Active Fixture" : "Fixture Aktif"}
          </div>
          <div className="font-mono text-xs font-semibold text-slate-900 mt-1 truncate">
            {activeRow?.fileName ?? "—"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {activeRow
              ? `${activeRow.profile} · ${activeRow.finalBatchClass ?? "ERR"} / ${activeRow.finalDiodeState ?? "ERR"}`
              : "—"}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Report Digest SHA-256" : "Digest Laporan SHA-256"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {report.contentDigestSha256}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            AI_DIRECT_SIGNING: false
          </div>
        </div>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!auditorMode) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`border border-dashed p-5 bg-white transition-colors ${
          isDragging ? "border-blue-600 bg-blue-50" : "border-slate-300"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-slate-800">
              {t
                ? "Drop any community bridge-*.json fixture here"
                : "Seret berkas bridge-*.json komunitas ke sini"}
            </div>
            <div className="text-xs text-slate-500">
              {t
                ? "Validates decimal strings, negative amounts, BI-FAST/QRIS rail separation, and CB → NCB diode rules."
                : "Memvalidasi string desimal, nominal negatif, pemisahan rel BI-FAST/QRIS, dan aturan dioda CB → NCB."}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              disabled={auditorMode}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void ingestFile(file);
                }
                e.target.value = "";
              }}
            />
            <button
              type="button"
              disabled={auditorMode}
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 border border-slate-900 bg-slate-900 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              {t ? "Select Fixture JSON" : "Pilih JSON Fixture"}
            </button>
            <button
              type="button"
              onClick={() => setIncludePromoAttack((prev) => !prev)}
              className={`px-3 py-1.5 border text-xs font-medium flex items-center gap-1.5 ${
                includePromoAttack
                  ? "border-red-700 bg-red-700 text-white"
                  : "border-amber-200 bg-amber-50 text-amber-900"
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              {includePromoAttack
                ? t
                  ? "Remove mPI → sPI Attack"
                  : "Hapus Uji mPI → sPI"
                : t
                  ? "Test mPI → sPI Rejection"
                  : "Uji Tolak mPI → sPI"}
            </button>
            <button
              type="button"
              onClick={() => {
                void handleCopyChecklist();
              }}
              className="px-3 py-1.5 border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 flex items-center gap-1.5"
            >
              {copied ? (
                <ClipboardCheck className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied ? copiedLabel : t ? "Copy PR Checklist" : "Salin Checklist PR"}
            </button>
            <button
              type="button"
              onClick={handleDownloadReport}
              className="px-3 py-1.5 border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              {downloadLabel}
            </button>
          </div>
        </div>
        {uploadError && (
          <div className="mt-3 text-xs text-red-700 font-medium">{uploadError}</div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="border border-slate-200 bg-white p-4 space-y-2">
          <div className="text-xs font-semibold text-slate-800 mb-2">
            {t ? "Fixture Verification Results" : "Hasil Verifikasi Fixture"} ({String(report.results.length)})
          </div>
          {report.results.map((r) => {
            const active = r.fileName === activeRow?.fileName;
            return (
              <button
                key={r.fileName}
                type="button"
                onClick={() => {
                  if (!auditorMode) onSelectFixture(r.fileName);
                }}
                className={`w-full text-left border px-3 py-2 text-xs transition-colors ${
                  active
                    ? "border-blue-600 bg-blue-50"
                    : "border-slate-100 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-900 truncate">
                    {r.fileName}
                  </span>
                  <span
                    className={`font-mono font-semibold flex items-center gap-1 shrink-0 ${
                      r.passed ? "text-emerald-700" : "text-red-700"
                    }`}
                  >
                    {r.passed ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <ShieldAlert className="w-3.5 h-3.5" />
                    )}
                    {r.passed ? "PASS" : "FAIL"}
                  </span>
                </div>
                <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                  profile={r.profile} · class={r.finalBatchClass ?? "ERR"} · diode={r.finalDiodeState ?? "ERR"} · {r.totalAmountMicroPi} μPI
                </div>
                {r.errors.length > 0 && (
                  <div className="mt-1.5 space-y-1 text-[11px] text-red-800">
                    {r.errors.map((err, i) => (
                      <div key={`${err.code}-${i}`} className="font-mono">
                        [{err.code}] {err.entryId}: {err.message}
                      </div>
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        <div className="border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-800">
              {activeRow?.fileName ?? (t ? "Selected Fixture" : "Fixture Terpilih")}
            </div>
            <ProvenanceBadge
              label={isImportedActive ? "USER_IMPORTED_FILE" : "SANDBOX_DETERMINISTIC"}
            />
          </div>
          <pre className="p-3 bg-slate-950 text-slate-100 font-mono text-[11px] overflow-x-auto max-h-56">
            {activeRaw}
          </pre>
          <div className="text-xs font-semibold text-slate-800 pt-1">
            {t ? "Ready-to-Paste PR Verification Checklist" : "Checklist Verifikasi PR Siap Tempel"} ({copyLabel})
          </div>
          <pre className="p-3 bg-slate-50 border border-slate-200 text-slate-800 font-mono text-[11px] overflow-x-auto max-h-56">
            {checklistMarkdown}
          </pre>
        </div>
      </div>
    </div>
  );
}
