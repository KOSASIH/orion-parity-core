import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, ShieldAlert } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  migrateEnvelopeToV13,
  PQ_REVIEWER_SLOTS,
  PQ_SUITE_RANK,
  PQ_SUITE_SIMULATION_DISCLAIMER,
  type PqAlgorithmSuite,
  verifyAttestV13,
} from "../../packages/pq-migrator/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

const SUITES: ReadonlyArray<PqAlgorithmSuite> = [
  "ED25519_SIM",
  "HYBRID_ED25519_ML_DSA_65_SIM",
  "ML_DSA_65_SIM",
];

interface Props {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly epoch: number;
  readonly legacySchema: string;
  readonly legacyDigestSha256: string;
  readonly replayRootSha256: string;
  readonly sourceSuite: PqAlgorithmSuite;
  readonly targetSuite: PqAlgorithmSuite;
  readonly onUpdateSuites: (src: PqAlgorithmSuite, tgt: PqAlgorithmSuite) => void;
  readonly downloadLabel: string;
}

export function PqMigratorWorkbench({
  language,
  auditorMode,
  epoch,
  legacySchema,
  legacyDigestSha256,
  replayRootSha256,
  sourceSuite,
  targetSuite,
  onUpdateSuites,
  downloadLabel,
}: Props) {
  const t = language === "EN";
  const [selectedReviewers, setSelectedReviewers] = useState<ReadonlyArray<string>>([
    "PQ-HW-01",
    "PQ-HW-02",
    "PQ-HW-03",
  ]);

  const toggleReviewer = (slotId: string) => {
    if (auditorMode) return;
    setSelectedReviewers((prev) =>
      prev.includes(slotId)
        ? prev.filter((id) => id !== slotId)
        : [...prev, slotId]
    );
  };

  const outcome = useMemo(() => {
    try {
      const envelope = migrateEnvelopeToV13({
        legacySchema,
        legacyDigestSha256,
        sourceSuite,
        targetSuite,
        approvedReviewerIds: selectedReviewers,
        epoch,
        replayRootSha256,
      });
      const check = verifyAttestV13(envelope);
      return { ok: true as const, envelope, check };
    } catch (err) {
      return {
        ok: false as const,
        errorCode:
          err instanceof Error && "code" in err
            ? String((err as { code?: string }).code)
            : "ERR_PQ_MIGRATION",
        message: err instanceof Error ? err.message : "Migration rejected",
      };
    }
  }, [
    legacySchema,
    legacyDigestSha256,
    sourceSuite,
    targetSuite,
    selectedReviewers,
    epoch,
    replayRootSha256,
  ]);

  const handleDownload = () => {
    if (!outcome.ok) return;
    const blob = new Blob([prettyJsonStringify(outcome.envelope)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-attest-v13-13.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
        {PQ_SUITE_SIMULATION_DISCLAIMER}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Migration Status" : "Status Migrasi"}
            </span>
            <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 ${
              outcome.ok && outcome.check.valid
                ? "text-emerald-700"
                : "text-red-700"
            }`}
          >
            {outcome.ok && outcome.check.valid ? "VERIFIED" : "REJECTED"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {outcome.ok
              ? `${sourceSuite} → ${targetSuite}`
              : outcome.errorCode}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Security Rank Transition" : "Transisi Peringkat Keamanan"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {String(PQ_SUITE_RANK[sourceSuite])} → {String(PQ_SUITE_RANK[targetSuite])}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {PQ_SUITE_RANK[targetSuite] >= PQ_SUITE_RANK[sourceSuite]
              ? t ? "Non-downgrade invariant OK" : "Invarian non-downgrade OK"
              : "ERR_PQ_DOWNGRADE_FORBIDDEN"}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Reviewer Quorum" : "Kuorum Peninjau"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {String(selectedReviewers.length)} / 5
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            min 3-of-5 · hsmCertifiedInBrowser: false
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="space-y-1">
            <span className="text-slate-600">{t ? "Source Suite" : "Suite Asal"}</span>
            <select
              disabled={auditorMode}
              value={sourceSuite}
              onChange={(e) =>
                onUpdateSuites(e.target.value as PqAlgorithmSuite, targetSuite)
              }
              className="w-full px-3 py-2 border border-slate-200 bg-white font-mono disabled:bg-slate-50"
            >
              {SUITES.map((s) => (
                <option key={s} value={s}>
                  {s} (rank {String(PQ_SUITE_RANK[s])})
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-slate-600">{t ? "Target Suite" : "Suite Tujuan"}</span>
            <select
              disabled={auditorMode}
              value={targetSuite}
              onChange={(e) =>
                onUpdateSuites(sourceSuite, e.target.value as PqAlgorithmSuite)
              }
              className="w-full px-3 py-2 border border-slate-200 bg-white font-mono disabled:bg-slate-50"
            >
              {SUITES.map((s) => (
                <option key={s} value={s}>
                  {s} (rank {String(PQ_SUITE_RANK[s])})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={auditorMode}
            onClick={() =>
              onUpdateSuites("ED25519_SIM", "HYBRID_ED25519_ML_DSA_65_SIM")
            }
            className="px-3 py-1.5 border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 disabled:opacity-40"
          >
            {t ? "Upgrade to Hybrid" : "Tingkatkan ke Hibrida"}
          </button>
          <button
            type="button"
            disabled={auditorMode}
            onClick={() =>
              onUpdateSuites("HYBRID_ED25519_ML_DSA_65_SIM", "ML_DSA_65_SIM")
            }
            className="px-3 py-1.5 border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 disabled:opacity-40"
          >
            {t ? "Upgrade to ML_DSA_65_SIM" : "Tingkatkan ke ML_DSA_65_SIM"}
          </button>
          <button
            type="button"
            disabled={auditorMode}
            onClick={() => onUpdateSuites("ML_DSA_65_SIM", "ED25519_SIM")}
            className="px-3 py-1.5 border border-amber-200 bg-amber-50 text-amber-900 text-xs font-medium flex items-center gap-1 disabled:opacity-40"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            {t ? "Test Downgrade Attack" : "Uji Serangan Downgrade"}
          </button>
          <button
            type="button"
            disabled={!outcome.ok}
            onClick={handleDownload}
            className="ml-auto px-3 py-1.5 border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadLabel}
          </button>
        </div>

        <div className="space-y-1.5 text-xs">
          <div className="text-slate-600">
            {t
              ? "Human/Hardware Reviewer Slots (3-of-5 required)"
              : "Slot Peninjau Manusia/Perangkat Keras (minimal 3-dari-5)"}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
            {PQ_REVIEWER_SLOTS.map((slot) => {
              const active = selectedReviewers.includes(slot.slotId);
              return (
                <button
                  key={slot.slotId}
                  type="button"
                  disabled={auditorMode}
                  onClick={() => toggleReviewer(slot.slotId)}
                  className={`p-2.5 border text-left transition-colors disabled:opacity-40 ${
                    active
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-slate-50 text-slate-700 border-slate-200"
                  }`}
                >
                  <div className="font-mono font-semibold text-[11px]">
                    {slot.slotId}
                  </div>
                  <div className="text-[10px] opacity-80 mt-0.5 leading-snug">
                    {slot.role}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {outcome.ok ? (
        <div className="border border-emerald-200 bg-white p-5 space-y-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-emerald-800">
            <CheckCircle2 className="w-4 h-4" />
            <span>{outcome.envelope.migrationId}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px] text-slate-700 pt-1">
            <div className="truncate">legacySchema: {outcome.envelope.legacySchema}</div>
            <div className="truncate">legacyDigest: {outcome.envelope.legacyDigestSha256}</div>
            <div className="truncate">replayRoot: {outcome.envelope.replayRootSha256}</div>
            <div className="truncate">contentDigest: {outcome.envelope.contentDigestSha256}</div>
          </div>
        </div>
      ) : (
        <div className="border border-red-200 bg-red-50 p-4 text-xs text-red-900 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-mono font-semibold">{outcome.errorCode}</div>
            <div className="mt-0.5">{outcome.message}</div>
          </div>
        </div>
      )}
    </div>
  );
}
