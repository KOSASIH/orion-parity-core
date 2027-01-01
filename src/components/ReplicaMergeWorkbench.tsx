import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, GitMerge, ShieldAlert } from "lucide-react";
import { type LanguageCode, sha256Hex } from "../../packages/shared/src/index.ts";
import {
  createSampleReplicaBranches,
  mergeReplicaSnapshots,
} from "../../packages/replica-merge/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface Props {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly siteAReserveBps: string;
  readonly siteBReserveBps: string;
  readonly siteBTainted: boolean;
  readonly onUpdateReplicas: (next: {
    readonly siteAReserveBps: string;
    readonly siteBReserveBps: string;
    readonly siteBTainted: boolean;
  }) => void;
}

export function ReplicaMergeWorkbench({
  language,
  auditorMode,
  siteAReserveBps,
  siteBReserveBps,
  siteBTainted,
  onUpdateReplicas,
}: Props) {
  const t = language === "EN";
  const [simulateRootConflict, setSimulateRootConflict] = useState(false);

  const outcome = useMemo(() => {
    const base = createSampleReplicaBranches();
    const siteA = {
      ...base.siteA,
      reserveCoverageBps: siteAReserveBps,
      circuitBreakerState: "CLOSED" as const,
    };
    const siteB = {
      ...base.siteB,
      provenanceClass: siteBTainted ? ("NCB" as const) : ("CB" as const),
      diodeState: siteBTainted
        ? ("TAINTED_EXCHANGE" as const)
        : ("LOCKED_INTERNAL" as const),
      reserveCoverageBps: siteBReserveBps,
      circuitBreakerState: "CLOSED" as const,
      uncommittedLedgerRootSha256: simulateRootConflict
        ? sha256Hex("DIVERGENT-SITE-B-ROOT")
        : base.siteA.uncommittedLedgerRootSha256,
    };
    try {
      const ab = mergeReplicaSnapshots(siteA, siteB);
      const ba = mergeReplicaSnapshots(siteB, siteA);
      return {
        ok: true as const,
        ab,
        commutative: ab.mergeDigestSha256 === ba.mergeDigestSha256,
      };
    } catch (err) {
      return {
        ok: false as const,
        errorCode:
          err instanceof Error && "code" in err
            ? String((err as { code?: string }).code)
            : "ERR_REPLICA_MERGE",
        message: err instanceof Error ? err.message : "Merge halted",
      };
    }
  }, [siteAReserveBps, siteBReserveBps, siteBTainted, simulateRootConflict]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Merged Provenance" : "Provenans Gabungan"}
            </span>
            <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
          </div>
          <div className="font-mono text-base font-semibold text-slate-900 mt-1">
            {outcome.ok ? `${outcome.ab.provenanceClass} · ${outcome.ab.diodeState}` : outcome.errorCode}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {outcome.ok ? `merge(A,B)==merge(B,A): ${String(outcome.commutative)}` : "Manual 3-of-5 required"}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Dominant Reserve Gate" : "Gerbang Cadangan Dominan"}
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 ${
              outcome.ok && outcome.ab.circuitBreakerState === "CLOSED"
                ? "text-emerald-700"
                : "text-red-700"
            }`}
          >
            {outcome.ok ? outcome.ab.circuitBreakerState : "HALTED"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {outcome.ok ? `min bps: ${outcome.ab.reserveCoverageBps}` : "—"}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Merge Digest SHA-256" : "Digest Gabungan SHA-256"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {outcome.ok ? outcome.ab.mergeDigestSha256 : "CONFLICT"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            AI_DIRECT_SIGNING: false
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="space-y-1">
            <span className="text-slate-600">Site A Reserve Coverage (bps)</span>
            <input
              disabled={auditorMode}
              value={siteAReserveBps}
              onChange={(e) =>
                onUpdateReplicas({
                  siteAReserveBps: e.target.value,
                  siteBReserveBps,
                  siteBTainted,
                })
              }
              className="w-full px-3 py-2 border border-slate-200 font-mono disabled:bg-slate-50"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-600">Site B Reserve Coverage (bps)</span>
            <input
              disabled={auditorMode}
              value={siteBReserveBps}
              onChange={(e) =>
                onUpdateReplicas({
                  siteAReserveBps,
                  siteBReserveBps: e.target.value,
                  siteBTainted,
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
              onUpdateReplicas({
                siteAReserveBps,
                siteBReserveBps,
                siteBTainted: !siteBTainted,
              })
            }
            className={`px-3 py-1.5 border text-xs font-medium flex items-center gap-1.5 disabled:opacity-40 ${
              siteBTainted
                ? "border-amber-600 bg-amber-600 text-white"
                : "border-slate-200 bg-slate-50 text-slate-800"
            }`}
          >
            <GitMerge className="w-3.5 h-3.5" />
            Site B Tainted: {String(siteBTainted)}
          </button>
          <button
            type="button"
            onClick={() => setSimulateRootConflict((v) => !v)}
            className={`px-3 py-1.5 border text-xs font-medium flex items-center gap-1 ${
              simulateRootConflict
                ? "border-red-700 bg-red-700 text-white"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            {t ? "Test Divergent Uncommitted Root" : "Uji Root Tak-Terkomit Berbeda"}
          </button>
        </div>
      </div>

      {outcome.ok ? (
        <div className="border border-emerald-200 bg-white p-4 text-xs text-slate-700 space-y-1">
          <div className="flex items-center gap-2 font-semibold text-emerald-800">
            <CheckCircle2 className="w-4 h-4" />
            <span>Merged Lineage Units: {outcome.ab.lineageUnitIds.join(", ")}</span>
          </div>
          <div className="font-mono text-[11px]">
            Sites: {outcome.ab.mergedSiteIds.join(" ⊔ ")} · HLC:{" "}
            {outcome.ab.hlcWallUnixSec}s (l={outcome.ab.hlcLogical}) · Rails decoupled:{" "}
            {outcome.ab.domesticRailsDecoupled.join(", ")}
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
