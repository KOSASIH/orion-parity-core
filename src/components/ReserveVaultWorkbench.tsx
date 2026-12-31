import { useState } from "react";
import { Ban, ShieldCheck } from "lucide-react";
import {
  clampBpsToBarWidthPercent,
  computeIdrMicroFromUsdMicro,
  type CurrencyDisplay,
  formatBpsPercent,
  formatMicro,
  formatMicroIdr,
  formatMicroUsd,
  type LanguageCode,
  parseDecimalToMicro,
} from "../../packages/shared/src/index.ts";
import {
  guardFiatPayoutEnvelope,
  type ReserveEvaluation,
} from "../../packages/reserve-vault/src/index.ts";

interface ReserveVaultWorkbenchProps {
  readonly language: LanguageCode;
  readonly currency: CurrencyDisplay;
  readonly auditorMode: boolean;
  readonly fxUsdIdr: bigint;
  readonly evaluation: ReserveEvaluation;
  readonly onUpdateReserves: (reservesUsdMicro: bigint, liabilitiesUsdMicro: bigint) => void;
}

export function ReserveVaultWorkbench({
  language,
  currency,
  auditorMode,
  fxUsdIdr,
  evaluation,
  onUpdateReserves,
}: ReserveVaultWorkbenchProps) {
  const [reserveInput, setReserveInput] = useState(
    formatMicro(evaluation.verifiedReservesUsdMicro, {
      decimals: 0,
      thousandsSep: "",
      decimalSep: ".",
    })
  );
  const [liabilityInput, setLiabilityInput] = useState(
    formatMicro(evaluation.circulatingCbLiabilitiesUsdMicro, {
      decimals: 0,
      thousandsSep: "",
      decimalSep: ".",
    })
  );
  const [payoutTestResult, setPayoutTestResult] = useState<{
    allowed: boolean;
    message: string;
  } | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);

  const t = language === "EN";
  const isOpen = evaluation.circuitBreakerState === "CIRCUIT_BREAKER_OPEN";
  const barWidthPct = clampBpsToBarWidthPercent(evaluation.reserveCoverageBps, 12_000n);
  const thresholdMarkerPct = clampBpsToBarWidthPercent(10_000n, 12_000n);

  const formatFiat = (usdMicro: bigint) =>
    currency === "IDR"
      ? formatMicroIdr(computeIdrMicroFromUsdMicro(usdMicro, fxUsdIdr))
      : formatMicroUsd(usdMicro, 2);

  const applyCustomValues = (e: React.FormEvent) => {
    e.preventDefault();
    if (auditorMode) return;
    setInputError(null);
    try {
      const rMicro = parseDecimalToMicro(reserveInput, "reservesUsd");
      const lMicro = parseDecimalToMicro(liabilityInput, "liabilitiesUsd");
      onUpdateReserves(rMicro, lMicro);
      setPayoutTestResult(null);
    } catch (err) {
      setInputError(err instanceof Error ? err.message : "Invalid value");
    }
  };

  const applyScenarioBps = (bps: bigint) => {
    if (auditorMode) return;
    const baseLiab = 3_141_590_000_000n;
    const targetReserves = (baseLiab * bps) / 10_000n;
    onUpdateReserves(targetReserves, baseLiab);
    setReserveInput(
      formatMicro(targetReserves, { decimals: 0, thousandsSep: "", decimalSep: "." })
    );
    setLiabilityInput(
      formatMicro(baseLiab, { decimals: 0, thousandsSep: "", decimalSep: "." })
    );
    setPayoutTestResult(null);
  };

  const testPayout = (targetCurrency: CurrencyDisplay) => {
    const decision = guardFiatPayoutEnvelope(
      evaluation,
      targetCurrency,
      targetCurrency === "IDR" ? 5_000_000_000_000n : 314_159_000_000n
    );
    if (decision.allowed) {
      setPayoutTestResult({
        allowed: true,
        message: `${targetCurrency} payout gate PERMITTED at ${formatBpsPercent(decision.reserveCoverageBps)} (${decision.reserveCoverageBps.toString(10)} bps).`,
      });
    } else {
      setPayoutTestResult({
        allowed: false,
        message: `[${decision.error?.code ?? "ERR_CIRCUIT_BREAKER_OPEN"}] ${decision.error?.message ?? "Blocked"}`,
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="border border-slate-200 bg-white">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "Proof-of-Reserve Coverage Ratio" : "Rasio Cakupan Proof-of-Reserve"}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
              reserveCoverageBps = {evaluation.reserveCoverageBps.toString(10)} bps · MIN_RESERVE_BPS = 10000 bps
            </p>
          </div>
          <div
            className={`px-3 py-1.5 border text-xs font-mono font-semibold flex items-center gap-1.5 ${
              isOpen
                ? "bg-red-50 border-red-300 text-red-800"
                : "bg-emerald-50 border-emerald-300 text-emerald-800"
            }`}
          >
            {isOpen ? (
              <Ban className="w-3.5 h-3.5" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5" />
            )}
            {evaluation.circuitBreakerState}
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div>
              <div className="text-xs text-slate-500">
                {t ? "Verified Reserves" : "Cadangan Terverifikasi"} ({currency})
              </div>
              <div className="font-mono tabular-nums text-lg font-semibold text-slate-900 mt-1">
                {formatFiat(evaluation.verifiedReservesUsdMicro)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">
                {t ? "Circulating CB Liabilities" : "Kewajiban CB Beredar"} ({currency})
              </div>
              <div className="font-mono tabular-nums text-lg font-semibold text-slate-900 mt-1">
                {formatFiat(evaluation.circulatingCbLiabilitiesUsdMicro)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">
                {isOpen
                  ? t
                    ? "Reserve Deficit"
                    : "Defisit Cadangan"
                  : t
                    ? "Reserve Surplus"
                    : "Surplus Cadangan"}
              </div>
              <div
                className={`font-mono tabular-nums text-lg font-semibold mt-1 ${
                  isOpen ? "text-red-700" : "text-emerald-700"
                }`}
              >
                {formatFiat(isOpen ? evaluation.deficitUsdMicro : evaluation.surplusUsdMicro)}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs font-mono tabular-nums">
              <span className="text-slate-600">0.00%</span>
              <span className={isOpen ? "text-red-700 font-semibold" : "text-emerald-700 font-semibold"}>
                {formatBpsPercent(evaluation.reserveCoverageBps)}
              </span>
              <span className="text-slate-600">120.00%</span>
            </div>
            <div className="relative h-4 bg-slate-100 border border-slate-200 overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  isOpen ? "bg-red-600" : "bg-emerald-600"
                }`}
                style={{ width: `${barWidthPct.toString(10)}%` }}
              />
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-slate-900"
                style={{ left: `${thresholdMarkerPct.toString(10)}%` }}
                title="100.00% MIN_RESERVE_BPS threshold"
              />
            </div>
            <p className="text-xs text-slate-600">{evaluation.statusMessage}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={applyCustomValues}
          className="lg:col-span-7 border border-slate-200 bg-white p-5 space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Simulate Reserve Scenarios" : "Simulasi Skenario Cadangan"}
          </h3>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={auditorMode}
              onClick={() => applyScenarioBps(11_000n)}
              className="px-3 py-1.5 border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-mono font-medium hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              110.00% Healthy
            </button>
            <button
              type="button"
              disabled={auditorMode}
              onClick={() => applyScenarioBps(10_000n)}
              className="px-3 py-1.5 border border-slate-300 bg-white text-slate-800 text-xs font-mono font-medium hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              100.00% Threshold
            </button>
            <button
              type="button"
              disabled={auditorMode}
              onClick={() => applyScenarioBps(9_640n)}
              className="px-3 py-1.5 border border-red-300 bg-red-50 text-red-900 text-xs font-mono font-medium hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              96.40% Trip Breaker
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs">
              <span className="text-slate-600 block mb-1">
                {t ? "Verified Reserves (USD)" : "Cadangan Terverifikasi (USD)"}
              </span>
              <input
                type="text"
                value={reserveInput}
                disabled={auditorMode}
                onChange={(e) => setReserveInput(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 bg-white font-mono tabular-nums text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
              />
            </label>
            <label className="text-xs">
              <span className="text-slate-600 block mb-1">
                {t ? "Circulating CB Liabilities (USD)" : "Kewajiban CB Beredar (USD)"}
              </span>
              <input
                type="text"
                value={liabilityInput}
                disabled={auditorMode}
                onChange={(e) => setLiabilityInput(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 bg-white font-mono tabular-nums text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
              />
            </label>
          </div>

          {inputError && <p className="text-xs text-red-700 font-medium">{inputError}</p>}

          <button
            type="submit"
            disabled={auditorMode}
            className="px-4 py-2 bg-blue-900 text-white text-xs font-medium hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed"
          >
            {t ? "Evaluate Coverage" : "Evaluasi Cakupan"}
          </button>
        </form>

        <div className="lg:col-span-5 border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Fiat Payout Gate Test" : "Uji Gerbang Pencairan Fiat"}
          </h3>
          <p className="text-xs text-slate-600">
            {t
              ? "Both USD and IDR payout envelopes are automatically rejected whenever reserve coverage drops below 10,000 bps."
              : "Amplop pencairan USD maupun IDR ditolak otomatis apabila cakupan cadangan turun di bawah 10.000 bps."}
          </p>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => testPayout("USD")}
              className="flex-1 py-2 px-3 border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              {t ? "Test USD Payout" : "Uji Pencairan USD"}
            </button>
            <button
              type="button"
              onClick={() => testPayout("IDR")}
              className="flex-1 py-2 px-3 border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              {t ? "Test IDR Payout" : "Uji Pencairan IDR"}
            </button>
          </div>
          {payoutTestResult && (
            <div
              className={`p-3 border text-xs font-mono ${
                payoutTestResult.allowed
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-red-50 border-red-200 text-red-900"
              }`}
            >
              {payoutTestResult.message}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
