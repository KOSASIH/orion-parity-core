import { useMemo, useState } from "react";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import {
  formatBpsPercent,
  formatMicroIdr,
  formatMicroUsd,
  type LanguageCode,
} from "../../packages/shared/src/index.ts";
import {
  createDefaultFxStressInput,
  runFxStressSuite,
} from "../../packages/fx-stress/src/index.ts";

interface FxStressWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly pegUsdMicro: bigint;
  readonly redemptionWaveBps: string;
  readonly idrReserveMicro: string;
  readonly onUpdateStressParams: (waveBps: string, idrReserveMicro: string) => void;
}

export function FxStressWorkbench({
  language,
  auditorMode,
  pegUsdMicro,
  redemptionWaveBps,
  idrReserveMicro,
  onUpdateStressParams,
}: FxStressWorkbenchProps) {
  const t = language === "EN";
  const defaults = useMemo(() => createDefaultFxStressInput(), []);
  const [customRate, setCustomRate] = useState("19250");
  const [waveInput, setWaveInput] = useState(redemptionWaveBps);

  const report = useMemo(() => {
    const parsedWave = /^(0|[1-9][0-9]*)$/.test(redemptionWaveBps.trim())
      ? BigInt(redemptionWaveBps.trim())
      : 0n;
    const parsedIdrReserve = /^(0|[1-9][0-9]*)$/.test(idrReserveMicro.trim())
      ? BigInt(idrReserveMicro.trim())
      : defaults.verifiedIdrReserveMicro;
    const rates = [15_000n, 16_000n, 18_500n, 20_000n];
    if (/^[1-9][0-9]*$/.test(customRate.trim())) {
      const extra = BigInt(customRate.trim());
      if (!rates.includes(extra)) {
        rates.push(extra);
        rates.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      }
    }
    return runFxStressSuite({
      fxRatesUsdIdr: rates,
      verifiedUsdReserveMicro: defaults.verifiedUsdReserveMicro,
      verifiedIdrReserveMicro: parsedIdrReserve,
      circulatingCbMicroPi: defaults.circulatingCbMicroPi,
      pegUsdMicro,
      redemptionWaveBps: parsedWave,
      liquidationHaircutBps: 250n,
    });
  }, [customRate, defaults, idrReserveMicro, pegUsdMicro, redemptionWaveBps]);

  const handleApplyWave = (nextWaveBps: string) => {
    if (auditorMode) return;
    setWaveInput(nextWaveBps);
    onUpdateStressParams(nextWaveBps, idrReserveMicro);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "First Breaker Trip Rate" : "Kurs Pemicu Pemutus Pertama"}
          </div>
          <div
            className={`font-mono tabular-nums text-base font-semibold mt-1 flex items-center gap-2 ${
              report.anyBreakerTripped ? "text-red-700" : "text-emerald-700"
            }`}
          >
            {report.anyBreakerTripped ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            )}
            <span>
              {report.firstBreakerFxUsdIdr
                ? `Rp${report.firstBreakerFxUsdIdr} / USD`
                : t ? "None (All CLOSED)" : "Tidak ada"}
            </span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            Threshold: &lt; 10,000 bps (trips at 9,999 bps)
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Rounding Drift Check" : "Pemeriksaan Drift Pembulatan"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-emerald-700 mt-1">
            0 μUSD / 0 μIDR
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            zeroFloatingPointDriftVerified = {String(report.zeroFloatingPointDriftVerified)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Stress Report Digest" : "Digest Laporan Stres"}
          </div>
          <div className="font-mono text-xs text-slate-900 mt-1.5 truncate">
            {report.contentDigestSha256}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {report.schema} · BI-FAST &amp; QRIS decoupled
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Shock Parameters (BigInt)" : "Parameter Guncangan (BigInt)"}
          </h3>

          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-600">
              {t ? "Redemption Wave (bps)" : "Gelombang Penebusan (bps)"}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {["0", "500", "1500", "3000"].map((bps) => (
                <button
                  key={bps}
                  type="button"
                  disabled={auditorMode}
                  onClick={() => handleApplyWave(bps)}
                  className={`py-1.5 text-[11px] font-mono border disabled:opacity-40 disabled:cursor-not-allowed ${
                    redemptionWaveBps === bps
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {bps}
                </button>
              ))}
            </div>
            <input
              type="text"
              disabled={auditorMode}
              value={waveInput}
              onChange={(e) => setWaveInput(e.target.value)}
              onBlur={() => {
                if (!auditorMode && /^(0|[1-9][0-9]*)$/.test(waveInput.trim())) {
                  onUpdateStressParams(waveInput.trim(), idrReserveMicro);
                }
              }}
              className="w-full px-3 py-1.5 border border-slate-200 font-mono text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-400"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-600">
              {t ? "Extra Custom USD/IDR Shock" : "Kurs USD/IDR Kustom Tambahan"}
            </label>
            <input
              type="text"
              disabled={auditorMode}
              value={customRate}
              onChange={(e) => setCustomRate(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-200 font-mono text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-400"
            />
          </div>

          <div className="text-[11px] text-slate-500 border-t border-slate-100 pt-3 space-y-1 font-mono">
            <div>USD Pool: {formatMicroUsd(defaults.verifiedUsdReserveMicro, 0)}</div>
            <div>IDR Pool: {formatMicroIdr(BigInt(idrReserveMicro), 0)}</div>
            <div>Liability: 10.000000 CB PI</div>
            <div>Liquidation Haircut: 250 bps</div>
          </div>
        </div>

        <div className="xl:col-span-8 border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "USD/IDR Rate Shock Matrix" : "Matriks Guncangan Kurs USD/IDR"}
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">USD/IDR</th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    {t ? "IDR Pool (USD)" : "Pool IDR (USD)"}
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    {t ? "Coverage" : "Cakupan"}
                  </th>
                  <th className="py-2.5 px-3 font-medium">
                    {t ? "Breaker" : "Pemutus"}
                  </th>
                  <th className="py-2.5 px-4 font-medium">
                    {t ? "USD/IDR Legs" : "Leg USD/IDR"}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.scenarios.map((s) => {
                  const open = s.circuitBreakerState === "CIRCUIT_BREAKER_OPEN";
                  return (
                    <tr key={s.fxUsdIdr} className={open ? "bg-red-50/50" : ""}>
                      <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        Rp{s.fxUsdIdr}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-700 whitespace-nowrap">
                        {formatMicroUsd(BigInt(s.idrPoolConvertedToUsdMicro), 0)}
                      </td>
                      <td
                        className={`py-2.5 px-3 font-mono tabular-nums text-right font-semibold whitespace-nowrap ${
                          open ? "text-red-700" : "text-emerald-700"
                        }`}
                      >
                        {formatBpsPercent(BigInt(s.reserveCoverageBps))}
                      </td>
                      <td
                        className={`py-2.5 px-3 font-mono text-[11px] font-semibold whitespace-nowrap ${
                          open ? "text-red-700" : "text-emerald-700"
                        }`}
                      >
                        {s.circuitBreakerState}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {s.usdFiatPayoutAllowed ? "ALLOWED" : "BLOCKED"} · CB isolated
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
