import { useMemo, useState } from "react";
import { AlertTriangle, Lock, ShieldCheck } from "lucide-react";
import {
  formatMicroPi,
  type LanguageCode,
} from "../../packages/shared/src/index.ts";
import { runSelfHealingSupervisor } from "../../packages/self-healer/src/index.ts";
import {
  attemptReleaseQuarantineLock,
  getActiveQuarantineEntries,
  type QuarantineEntry,
  verifyQuarantineRegistryIntegrity,
} from "../../packages/quarantine-registry/src/index.ts";

const HUMAN_SIGNERS = [
  "HSM-01-TREASURY",
  "HSM-02-CLEARING",
  "HSM-03-COMPLIANCE",
  "HSM-04-AUDIT",
  "HSM-05-CUSTODY",
] as const;

interface QuarantineRegistryWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly epoch: number;
  readonly signals: {
    readonly walFault: boolean;
    readonly reserveDrop: boolean;
    readonly federationFork: boolean;
    readonly bftEquivocation: boolean;
    readonly arbitrageCycle: boolean;
  };
}

export function QuarantineRegistryWorkbench({
  language,
  auditorMode,
  epoch,
  signals,
}: QuarantineRegistryWorkbenchProps) {
  const t = language === "EN";
  const initialHealer = useMemo(
    () =>
      runSelfHealingSupervisor({
        epoch,
        injectWalChecksumFault: signals.walFault,
        reserveCoverageBps: signals.reserveDrop ? 9_999n : 10_500n,
        injectFederationFork: signals.federationFork,
        injectBftEquivocation: signals.bftEquivocation,
        injectArbitrageCycle: signals.arbitrageCycle,
      }),
    [epoch, signals]
  );

  const [releasedRegistry, setReleasedRegistry] =
    useState<ReadonlyArray<QuarantineEntry> | null>(null);
  const [selectedSigners, setSelectedSigners] = useState<string[]>([
    "HSM-01-TREASURY",
    "HSM-02-CLEARING",
  ]);
  const [reserveRestored, setReserveRestored] = useState(false);
  const [feedback, setFeedback] = useState<{
    readonly ok: boolean;
    readonly text: string;
  } | null>(null);

  const registry = releasedRegistry ?? initialHealer.registry;
  const active = useMemo(() => getActiveQuarantineEntries(registry), [registry]);
  const integrity = useMemo(
    () => verifyQuarantineRegistryIntegrity(registry),
    [registry]
  );

  const toggleSigner = (id: string) => {
    if (auditorMode) return;
    setSelectedSigners((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAttemptClear = (incidentId: string) => {
    if (auditorMode) return;
    const res = attemptReleaseQuarantineLock({
      registry,
      incidentId,
      approvedSignerIds: selectedSigners,
      postChecksPassed: true,
      reserveCoverageBps: reserveRestored ? 10_500n : 9_999n,
    });
    if (res.ok) {
      setReleasedRegistry(res.registry);
      setFeedback({
        ok: true,
        text: `Cleared ${incidentId} with ${selectedSigners.length}/5 human/hardware approvals. NCB taint retained.`,
      });
    } else {
      setFeedback({
        ok: false,
        text: `[${res.errorCode ?? "ERR"}] ${res.errorMessage ?? "Release blocked."}`,
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Active Quarantined Lanes" : "Jalur Karantina Aktif"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1 flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-700 shrink-0" />
            <span>{active.length} locked</span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            Total ledger rows: {registry.length}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Quarantined Exposure" : "Eksposur Terkarantina"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {formatMicroPi(BigInt(integrity.totalExposureMicroPi), 2)}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            BigInt exact sum
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Hash-Chain Integrity" : "Integritas Rantai Hash"}
          </div>
          <div className="font-mono text-base font-semibold text-emerald-700 mt-1 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{integrity.valid ? "VERIFIED" : "BROKEN"}</span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            aiDirectSigning=false · 3-of-5 release gate
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`border p-3.5 text-xs font-mono flex items-center gap-2 ${
            feedback.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {feedback.ok ? (
            <ShieldCheck className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Human 3-of-5 Signers" : "Penandatangan Manusia 3-dari-5"}
          </h3>
          {HUMAN_SIGNERS.map((s) => (
            <label key={s} className="flex items-center gap-2 text-xs font-mono text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                disabled={auditorMode}
                checked={selectedSigners.includes(s)}
                onChange={() => toggleSigner(s)}
              />
              <span>{s}</span>
            </label>
          ))}
          <div className="border-t border-slate-100 pt-2">
            <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5"
                disabled={auditorMode}
                checked={reserveRestored}
                onChange={(e) => {
                  if (!auditorMode) setReserveRestored(e.target.checked);
                }}
              />
              <span>
                {t
                  ? "Simulate reserve restored to 10,500 bps"
                  : "Simulasi cadangan pulih ke 10.500 bps"}
              </span>
            </label>
          </div>
          <div className="text-[11px] font-mono text-slate-500">
            Selected approvals: {selectedSigners.length} / 5 (min 3)
          </div>
        </div>

        <div className="xl:col-span-8 border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "Append-Only Quarantine Ledger" : "Buku Karantina Append-Only"}
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">Seq / Incident</th>
                  <th className="py-2.5 px-3 font-medium">Lane</th>
                  <th className="py-2.5 px-3 font-medium text-right">Exposure</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {registry.map((entry) => {
                  const isStillActive = active.some(
                    (a) => a.incidentId === entry.incidentId && a.seqId === entry.seqId
                  );
                  return (
                    <tr key={entry.recordSha256}>
                      <td className="py-2.5 px-4 font-mono text-[11px]">
                        <div className="text-slate-900 font-semibold">
                          #{entry.seqId} {entry.incidentId}
                        </div>
                        <div className="text-slate-500">{entry.faultCode}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                        {entry.laneId}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-900 whitespace-nowrap">
                        {formatMicroPi(BigInt(entry.exposureMicroPi), 2)}
                      </td>
                      <td
                        className={`py-2.5 px-3 font-mono text-[11px] font-semibold whitespace-nowrap ${
                          entry.status === "CLEARED"
                            ? "text-emerald-700"
                            : "text-amber-800"
                        }`}
                      >
                        {entry.status}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {isStillActive ? (
                          <button
                            type="button"
                            disabled={auditorMode}
                            onClick={() => handleAttemptClear(entry.incidentId)}
                            className="px-2 py-1 border border-slate-300 bg-white hover:bg-slate-50 font-mono text-[11px] disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            Attempt Clear
                          </button>
                        ) : (
                          <span className="text-[11px] font-mono text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
