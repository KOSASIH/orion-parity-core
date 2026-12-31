import { useMemo, useState } from "react";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import {
  formatMicroPi,
  type LanguageCode,
} from "../../packages/shared/src/index.ts";
import {
  applyWalFaultMode,
  createSampleCommittedWal,
  recoverWalDeterministically,
  type WalFaultMode,
} from "../../packages/wal-recovery/src/index.ts";

interface WalRecoveryWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
}

const WAL_MODES: ReadonlyArray<{ readonly id: WalFaultMode; readonly label: string }> = [
  { id: "NONE", label: "Clean Replay (NONE)" },
  { id: "TRUNCATED_TAIL", label: "Truncated Tail Bytes" },
  { id: "MID_FLIGHT_CRASH", label: "Mid-Flight Uncommitted Crash" },
  { id: "OUT_OF_ORDER_REPLAY", label: "Out-of-Order Sequence" },
];

export function WalRecoveryWorkbench({
  language,
  auditorMode,
}: WalRecoveryWorkbenchProps) {
  const t = language === "EN";
  const [faultMode, setFaultMode] = useState<WalFaultMode>("TRUNCATED_TAIL");

  const baseline = useMemo(() => createSampleCommittedWal(), []);
  const replayed = useMemo(
    () => applyWalFaultMode(baseline, faultMode),
    [baseline, faultMode]
  );
  const report = useMemo(
    () =>
      recoverWalDeterministically({
        baselineCommittedWal: baseline,
        replayedFrames: replayed,
        faultMode,
      }),
    [baseline, faultMode, replayed]
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Recovery Verdict" : "Putusan Pemulihan"}
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 flex items-center gap-2 ${
              report.ok ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {report.ok ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{report.ok ? "RECOVERED (0n DRIFT)" : "RECOVERY FAILED"}</span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            Taint intact: {report.recoveredTaintCount} / {report.recordedTaintCount} · aiDirectSigning=false
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Recovered CB / NCB Totals" : "Total CB / NCB Pulih"}
          </div>
          <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-1">
            CB {formatMicroPi(BigInt(report.recoveredCbTotalMicroPi), 2)} · NCB{" "}
            {formatMicroPi(BigInt(report.recoveredNcbTotalMicroPi), 2)}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            Discrepancy: {report.balanceDiscrepancyMicroPi} μPI
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Recovered State Root (SHA-256)" : "Root Status Pulih (SHA-256)"}
          </div>
          <div className="font-mono text-xs text-slate-900 mt-1.5 truncate">
            {report.recoveredStateRootSha256}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {report.schema} · Quarantined: {report.quarantinedCount}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {WAL_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            disabled={auditorMode}
            onClick={() => {
              if (!auditorMode) setFaultMode(m.id);
            }}
            className={`px-3 py-1.5 text-xs font-mono border disabled:opacity-40 disabled:cursor-not-allowed ${
              faultMode === m.id
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {report.quarantined.length > 0 && (
        <div className="border border-amber-200 bg-amber-50 p-4 space-y-1 text-xs font-mono text-amber-900">
          {report.quarantined.map((q) => (
            <div key={`${q.seqId}-${q.reasonCode}`}>
              <span className="font-semibold">[{q.reasonCode}]</span> {q.message}
            </div>
          ))}
        </div>
      )}

      <div className="border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "WAL Frame Replay Log" : "Log Putar Ulang Frame WAL"}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Seq</th>
                <th className="py-2.5 px-3 font-medium">Kind / Account</th>
                <th className="py-2.5 px-3 font-medium">Book / Diode</th>
                <th className="py-2.5 px-3 font-medium text-right">Delta</th>
                <th className="py-2.5 px-4 font-medium">State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {replayed.map((f, idx) => {
                const isQuarantined = report.quarantined.some(
                  (q) => q.seqId === f.seqId && idx === replayed.length - 1
                );
                return (
                  <tr
                    key={`${idx}-${f.seqId}`}
                    className={isQuarantined ? "bg-red-50/60" : !f.committed ? "bg-amber-50/40" : ""}
                  >
                    <td className="py-2.5 px-4 font-mono text-slate-900">#{f.seqId}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700">
                      <div className="font-semibold">{f.kind}</div>
                      <div className="text-slate-500">{f.accountRef}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                      {f.book} · {f.diodeState}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-900 whitespace-nowrap">
                      {formatMicroPi(BigInt(f.deltaMicroPi))}
                    </td>
                    <td
                      className={`py-2.5 px-4 font-mono text-[11px] font-semibold whitespace-nowrap ${
                        isQuarantined
                          ? "text-red-700"
                          : f.committed
                          ? "text-emerald-700"
                          : "text-amber-700"
                      }`}
                    >
                      {isQuarantined
                        ? "QUARANTINED"
                        : f.committed
                        ? "COMMITTED"
                        : "ROLLED_BACK"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
