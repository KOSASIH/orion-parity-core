import { useMemo, useState } from "react";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import {
  formatMicroPi,
  type LanguageCode,
} from "../../packages/shared/src/index.ts";
import {
  createSampleAtomicInitialBalances,
  createSampleAtomicLegs,
  executeAtomicCrossEpochNetting,
} from "../../packages/atomic-netting/src/index.ts";

interface AtomicNettingWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly epoch: number;
}

export function AtomicNettingWorkbench({
  language,
  auditorMode,
  epoch,
}: AtomicNettingWorkbenchProps) {
  const t = language === "EN";

  const [injectReserveDrop, setInjectReserveDrop] = useState(false);
  const [injectQuorumMiss, setInjectQuorumMiss] = useState(false);
  const [injectBadLineage, setInjectBadLineage] = useState(false);
  const [injectAiSign, setInjectAiSign] = useState(false);

  const result = useMemo(() => {
    const initialBalances = createSampleAtomicInitialBalances();
    const legs = createSampleAtomicLegs().map((leg, i) => ({
      ...leg,
      targetEpoch: epoch,
      reserveCoverageBps:
        injectReserveDrop && i === 2 ? 9_999n : leg.reserveCoverageBps,
      bftAttestationCount:
        injectQuorumMiss && i === 1 ? 3 : leg.bftAttestationCount,
      lineageVerified: injectBadLineage && i === 0 ? false : leg.lineageVerified,
      aiDirectSigning: injectAiSign && i === 1 ? true : false,
    }));
    return executeAtomicCrossEpochNetting({
      batchId: `WEB-ATM-EPOCH-${String(epoch).padStart(3, "0")}`,
      initialBalances,
      legs,
    });
  }, [epoch, injectAiSign, injectBadLineage, injectQuorumMiss, injectReserveDrop]);

  const tr = result.transcript;
  const venues = Object.keys(tr.preBalances.cb).sort();

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "2PC Final Phase" : "Fase Akhir 2PC"}
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 flex items-center gap-2 ${
              tr.finalPhase === "COMMIT" ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {tr.finalPhase === "COMMIT" ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{tr.finalPhase}</span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {tr.phaseHistory.join(" → ")}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Balance Delta (All Books)" : "Delta Saldo (Semua Buku)"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {formatMicroPi(BigInt(tr.totalBalanceDeltaMicroPi))}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            zeroDriftOnAbortVerified = {String(tr.zeroDriftOnAbortVerified)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Transcript Digest (SHA-256)" : "Digest Transkrip (SHA-256)"}
          </div>
          <div className="font-mono text-xs text-slate-900 mt-1.5 truncate">
            {tr.contentDigestSha256}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {tr.schema} · aiDirectSigning=false
          </div>
        </div>
      </div>

      {!result.ok && tr.error && (
        <div className="border border-red-200 bg-red-50 p-4 flex items-start gap-2.5 text-xs font-mono text-red-900">
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">[{tr.error.code}]</div>
            <div className="mt-0.5">{tr.error.message}</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Inject Atomic Fault" : "Suntik Gangguan Atomik"}
          </h3>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            {t
              ? "Toggle any fault on a single leg to verify the entire batch aborts cleanly with 0n balance delta."
              : "Aktifkan gangguan pada satu leg untuk memastikan seluruh batch dibatalkan dengan delta saldo tepat 0n."}
          </p>
          <div className="space-y-2.5 text-xs text-slate-700">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5"
                disabled={auditorMode}
                checked={injectReserveDrop}
                onChange={(e) => setInjectReserveDrop(e.target.checked)}
              />
              <span>Leg 3: Reserve cliff drop (9,999 bps)</span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5"
                disabled={auditorMode}
                checked={injectQuorumMiss}
                onChange={(e) => setInjectQuorumMiss(e.target.checked)}
              />
              <span>Leg 2: BFT quorum shortfall (3 / 5)</span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5"
                disabled={auditorMode}
                checked={injectBadLineage}
                onChange={(e) => setInjectBadLineage(e.target.checked)}
              />
              <span>Leg 1: Unverified ZK-MLN lineage proof</span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5"
                disabled={auditorMode}
                checked={injectAiSign}
                onChange={(e) => setInjectAiSign(e.target.checked)}
              />
              <span>Leg 2: Forged aiDirectSigning = true</span>
            </label>
          </div>
        </div>

        <div className="xl:col-span-8 space-y-6">
          <div className="border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                {t ? "Pre- vs. Post-Batch Venue Balances" : "Saldo Venue Sebelum vs. Sesudah Batch"}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Venue</th>
                    <th className="py-2.5 px-3 font-medium text-right">CB Pre → Post</th>
                    <th className="py-2.5 px-4 font-medium text-right">NCB Pre → Post</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {venues.map((v) => {
                    const cbPre = BigInt(tr.preBalances.cb[v] ?? "0");
                    const cbPost = BigInt(tr.postBalances.cb[v] ?? "0");
                    const ncbPre = BigInt(tr.preBalances.ncb[v] ?? "0");
                    const ncbPost = BigInt(tr.postBalances.ncb[v] ?? "0");
                    return (
                      <tr key={v}>
                        <td className="py-2.5 px-4 font-mono text-slate-900">{v}</td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-700 whitespace-nowrap">
                          {formatMicroPi(cbPre, 2)} →{" "}
                          <span
                            className={
                              cbPre !== cbPost ? "text-emerald-700 font-semibold" : ""
                            }
                          >
                            {formatMicroPi(cbPost, 2)}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-right text-amber-800 whitespace-nowrap">
                          {formatMicroPi(ncbPre, 2)} →{" "}
                          <span className={ncbPre !== ncbPost ? "font-semibold" : ""}>
                            {formatMicroPi(ncbPost, 2)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                {t ? "Staged Leg PREPARE Traces" : "Jejak PREPARE Setiap Leg"}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Leg</th>
                    <th className="py-2.5 px-3 font-medium">Route & Class</th>
                    <th className="py-2.5 px-3 font-medium text-right">Amount</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tr.traces.map((leg) => (
                    <tr
                      key={leg.legId}
                      className={leg.prepareStatus === "FAILED" ? "bg-red-50/60" : ""}
                    >
                      <td className="py-2.5 px-4 font-mono text-slate-900 whitespace-nowrap">
                        {leg.legId}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                        <div>
                          {leg.fromVenueId} → {leg.toVenueId}
                        </div>
                        <div>
                          {leg.resolvedClass} · {leg.resolvedDiodeState}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-900 whitespace-nowrap">
                        {formatMicroPi(BigInt(leg.amountMicroPi))}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px]">
                        <div
                          className={
                            leg.prepareStatus === "PREPARED"
                              ? "text-emerald-700 font-semibold"
                              : "text-red-700 font-semibold"
                          }
                        >
                          {leg.prepareStatus}
                        </div>
                        {leg.failureReason && (
                          <div className="text-red-700 mt-0.5 max-w-xs leading-snug">
                            {leg.failureReason}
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
    </div>
  );
}
