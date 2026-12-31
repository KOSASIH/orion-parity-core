import { useMemo } from "react";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import {
  formatMicroPi,
  type LanguageCode,
} from "../../packages/shared/src/index.ts";
import {
  type FaultSignalInput,
  runSelfHealingSupervisor,
} from "../../packages/self-healer/src/index.ts";

interface SelfHealerWorkbenchProps {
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
  readonly onUpdateSignals: (next: SelfHealerWorkbenchProps["signals"]) => void;
}

export function SelfHealerWorkbench({
  language,
  auditorMode,
  epoch,
  signals,
  onUpdateSignals,
}: SelfHealerWorkbenchProps) {
  const t = language === "EN";

  const result = useMemo(() => {
    const input: FaultSignalInput = {
      epoch,
      injectWalChecksumFault: signals.walFault,
      reserveCoverageBps: signals.reserveDrop ? 9_999n : 10_500n,
      injectFederationFork: signals.federationFork,
      injectBftEquivocation: signals.bftEquivocation,
      injectArbitrageCycle: signals.arbitrageCycle,
    };
    return runSelfHealingSupervisor(input);
  }, [epoch, signals]);

  const toggle = (key: keyof SelfHealerWorkbenchProps["signals"]) => {
    if (auditorMode) return;
    onUpdateSignals({ ...signals, [key]: !signals[key] });
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Containment Status" : "Status Penanganan"}
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 flex items-center gap-2 ${
              result.faultCount === result.containedCount
                ? "text-emerald-700"
                : "text-red-700"
            }`}
          >
            {result.faultCount === result.containedCount ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>
              {result.containedCount} / {result.faultCount} CONTAINED
            </span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            Supply drift: {result.supplyDriftMicroPi} μPI · aiDirectSigning=false
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Reserve Breaker & Fiat Rails" : "Pemutus Cadangan & Rel Fiat"}
          </div>
          <div
            className={`font-mono text-sm font-semibold mt-1 ${
              result.circuitBreakerState === "CLOSED"
                ? "text-emerald-700"
                : "text-red-700"
            }`}
          >
            {result.circuitBreakerState} ({result.reserveCoverageBps} bps)
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            USD={String(result.usdFiatPayoutAllowed)} · IDR={String(result.idrFiatPayoutAllowed)} · BI-FAST/QRIS decoupled
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Taint Retention & Digest" : "Retensi Taint & Digest"}
          </div>
          <div className="font-mono text-sm font-semibold text-emerald-700 mt-1">
            TAINTED_EXCHANGE: {result.taintedFlagsPreserved ? "INTACT" : "LOST"}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
            {result.contentDigestSha256}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Compound Fault Signals" : "Sinyal Gangguan Gabungan"}
          </h3>
          {(
            [
              ["walFault", "Truncated WAL tail (ERR_WAL_CHECKSUM_MISMATCH)"],
              ["reserveDrop", "Reserve cliff drop 9,999 bps (CIRCUIT_BREAKER_OPEN)"],
              ["federationFork", "Federation fork (ERR_FEDERATION_FORK_DETECTED)"],
              ["bftEquivocation", "BFT equivocation (ERR_BFT_EQUIVOCATION_DETECTED)"],
              ["arbitrageCycle", "Wash-loop cycle (ERR_ARBITRAGE_CYCLE_DETECTED)"],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer"
            >
              <input
                type="checkbox"
                className="mt-0.5"
                disabled={auditorMode}
                checked={signals[key]}
                onChange={() => toggle(key)}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>

        <div className="xl:col-span-8 border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "Autonomous Containment Actions (No Signing Keys)" : "Aksi Penanganan Otomatis (Tanpa Kunci Tanda Tangan)"}
            </h3>
          </div>
          {result.actions.length === 0 ? (
            <div className="p-5 text-xs text-slate-500">
              {t
                ? "No active fault signals. Toggle one or more faults to verify deterministic containment."
                : "Tidak ada sinyal gangguan aktif. Aktifkan satu atau lebih gangguan untuk menguji penanganan deterministik."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Incident / Fault</th>
                    <th className="py-2.5 px-3 font-medium">Action & Lane</th>
                    <th className="py-2.5 px-4 font-medium text-right">Exposure</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.actions.map((act) => (
                    <tr key={act.incidentId}>
                      <td className="py-2.5 px-4 font-mono text-[11px]">
                        <div className="font-semibold text-slate-900">{act.incidentId}</div>
                        <div className="text-red-700">{act.faultCode}</div>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-700">
                        <div className="font-mono font-semibold text-slate-900">
                          {act.actionCode} · {act.laneId}
                        </div>
                        <div className="text-slate-500 mt-0.5 leading-snug">{act.summary}</div>
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-900 whitespace-nowrap">
                        {formatMicroPi(BigInt(act.exposureMicroPi), 2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
