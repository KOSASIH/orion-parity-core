import { useState } from "react";
import { Ban, ShieldCheck } from "lucide-react";
import {
  type CurrencyDisplay,
  formatMicroIdr,
  formatMicroPi,
  formatMicroUsd,
  type LanguageCode,
  parseDecimalToMicro,
  type RailFormat,
} from "../../packages/shared/src/index.ts";
import {
  type MerchantCapConfig,
  type MerchantPilotState,
  type PilotSettlementMode,
  processPilotSettlement,
} from "../../packages/pilot-cap/src/index.ts";
import type { StoredPilotConfig, StoredPilotState } from "../state.ts";

interface PilotCapWorkbenchProps {
  readonly language: LanguageCode;
  readonly currency: CurrencyDisplay;
  readonly auditorMode: boolean;
  readonly epoch: number;
  readonly verifiedReservesUsdMicro: bigint;
  readonly circulatingCbLiabilitiesUsdMicro: bigint;
  readonly fxUsdIdr: bigint;
  readonly pilotConfig: StoredPilotConfig;
  readonly pilotState: StoredPilotState;
  readonly onUpdateConfig: (next: StoredPilotConfig) => void;
  readonly onUpdateState: (next: StoredPilotState) => void;
}

export function PilotCapWorkbench({
  language,
  currency,
  auditorMode,
  epoch,
  verifiedReservesUsdMicro,
  circulatingCbLiabilitiesUsdMicro,
  fxUsdIdr,
  pilotConfig,
  pilotState,
  onUpdateConfig,
  onUpdateState,
}: PilotCapWorkbenchProps) {
  const t = language === "EN";

  const [perTxInput, setPerTxInput] = useState(
    formatMicroPi(BigInt(pilotConfig.perTxCapMicroPi)).replace(" PI", "")
  );
  const [dailyInput, setDailyInput] = useState(
    formatMicroPi(BigInt(pilotConfig.dailyCapMicroPi)).replace(" PI", "")
  );
  const [txAmountInput, setTxAmountInput] = useState("0.500000");
  const [settlementMode, setSettlementMode] =
    useState<PilotSettlementMode>("INTERNAL_CB_BARTER");
  const [railFormat, setRailFormat] = useState<RailFormat>("ISO20022_CAMT_053");
  const [railSeparated, setRailSeparated] = useState(true);
  const [bypassCooldown, setBypassCooldown] = useState(true);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  const handleSaveCaps = (e: React.FormEvent) => {
    e.preventDefault();
    if (auditorMode) return;
    try {
      const perTx = parseDecimalToMicro(perTxInput, "perTxCap");
      const daily = parseDecimalToMicro(dailyInput, "dailyCap");
      if (perTx <= 0n || daily < perTx) {
        setFeedback({
          ok: false,
          text: "dailyCapMicroPi must be >= perTxCapMicroPi > 0.",
        });
        return;
      }
      onUpdateConfig({
        ...pilotConfig,
        perTxCapMicroPi: perTx.toString(10),
        dailyCapMicroPi: daily.toString(10),
      });
      setFeedback({
        ok: true,
        text: `Updated caps: per-tx=${formatMicroPi(perTx)}, daily=${formatMicroPi(daily)}.`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : "Invalid cap values",
      });
    }
  };

  const handleSimulateTx = () => {
    if (auditorMode) return;
    try {
      const amountMicroPi = parseDecimalToMicro(txAmountInput, "txAmount");
      const cfg: MerchantCapConfig = {
        merchantId: pilotConfig.merchantId,
        merchantName: pilotConfig.merchantName,
        perTxCapMicroPi: BigInt(pilotConfig.perTxCapMicroPi),
        dailyCapMicroPi: BigInt(pilotConfig.dailyCapMicroPi),
        epochGlobalCapMicroPi: BigInt(pilotConfig.epochGlobalCapMicroPi),
        cooldownSeconds: BigInt(pilotConfig.cooldownSeconds),
      };
      const st: MerchantPilotState = {
        merchantId: pilotState.merchantId,
        epoch: pilotState.epoch,
        merchantDailyUsedMicroPi: BigInt(pilotState.merchantDailyUsedMicroPi),
        epochGlobalUsedMicroPi: BigInt(pilotState.epochGlobalUsedMicroPi),
        lastSettledUnixSec: pilotState.lastSettledUnixSec
          ? BigInt(pilotState.lastSettledUnixSec)
          : null,
        receipts: pilotState.receipts,
      };
      const nowSec = st.lastSettledUnixSec
        ? st.lastSettledUnixSec + (bypassCooldown ? 120n : 10n)
        : 1_700_000_000n;

      const decision = processPilotSettlement(cfg, st, {
        requestId: `WEB-PILOT-${st.receipts.length + 1}`,
        epoch,
        amountMicroPi,
        provenanceClass: "CB",
        settlementMode,
        railFormat,
        railSeparated,
        verifiedReservesUsdMicro,
        circulatingCbLiabilitiesUsdMicro,
        fxUsdIdr,
        nowUnixSec: nowSec,
      });

      if (!decision.allowed) {
        setFeedback({
          ok: false,
          text: `[${decision.error?.code ?? "ERR"}] ${decision.error?.message ?? "Rejected"}`,
        });
        return;
      }

      onUpdateState({
        merchantId: decision.state.merchantId,
        epoch: decision.state.epoch,
        merchantDailyUsedMicroPi:
          decision.state.merchantDailyUsedMicroPi.toString(10),
        epochGlobalUsedMicroPi:
          decision.state.epochGlobalUsedMicroPi.toString(10),
        lastSettledUnixSec: decision.state.lastSettledUnixSec
          ? decision.state.lastSettledUnixSec.toString(10)
          : null,
        receipts: decision.state.receipts,
      });
      setFeedback({
        ok: true,
        text: `ALLOWED ${decision.receipt?.receiptId ?? ""} · ${formatMicroPi(amountMicroPi)} · ${settlementMode} (${railFormat})`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : "Invalid settlement input",
      });
    }
  };

  const dailyUsed = BigInt(pilotState.merchantDailyUsedMicroPi);
  const dailyCap = BigInt(pilotConfig.dailyCapMicroPi);
  const dailyRemaining = dailyCap > dailyUsed ? dailyCap - dailyUsed : 0n;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Merchant Daily Used" : "Pemakaian Harian Merchant"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {formatMicroPi(dailyUsed)}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {pilotConfig.merchantId}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Remaining Daily Cap" : "Sisa Batas Harian"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-emerald-700 mt-1">
            {formatMicroPi(dailyRemaining)}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            Cap: {formatMicroPi(dailyCap)}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Per-Transaction Cap" : "Batas Per Transaksi"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {formatMicroPi(BigInt(pilotConfig.perTxCapMicroPi))}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            Cooldown: {pilotConfig.cooldownSeconds}s
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSaveCaps}
          className="xl:col-span-4 border border-slate-200 bg-white p-5 space-y-3.5"
        >
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Configure Pilot Caps" : "Konfigurasi Batas Pilot"}
          </h3>
          <label className="block text-xs">
            <span className="text-slate-600 block mb-1">perTxCapMicroPi (PI)</span>
            <input
              type="text"
              value={perTxInput}
              disabled={auditorMode}
              onChange={(e) => setPerTxInput(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-300 bg-white font-mono tabular-nums text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
            />
          </label>
          <label className="block text-xs">
            <span className="text-slate-600 block mb-1">dailyCapMicroPi (PI)</span>
            <input
              type="text"
              value={dailyInput}
              disabled={auditorMode}
              onChange={(e) => setDailyInput(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-300 bg-white font-mono tabular-nums text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
            />
          </label>
          <button
            type="submit"
            disabled={auditorMode}
            className="w-full py-2 px-4 border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t ? "Apply Cap Limits" : "Terapkan Batas"}
          </button>
        </form>

        <div className="xl:col-span-8 border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Simulate Pilot Settlement" : "Simulasi Penyelesaian Pilot"}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-xs">
              <span className="text-slate-600 block mb-1">{t ? "Amount (PI)" : "Nominal (PI)"}</span>
              <input
                type="text"
                value={txAmountInput}
                disabled={auditorMode}
                onChange={(e) => setTxAmountInput(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 bg-white font-mono tabular-nums text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
              />
            </label>
            <label className="text-xs">
              <span className="text-slate-600 block mb-1">{t ? "Mode" : "Mode"}</span>
              <select
                value={settlementMode}
                disabled={auditorMode}
                onChange={(e) => {
                  const m = e.target.value as PilotSettlementMode;
                  setSettlementMode(m);
                  if (m === "FIAT_PAYOUT_IDR") setRailFormat("QRIS_SANDBOX");
                  else if (m === "FIAT_PAYOUT_USD") setRailFormat("ISO20022_PACS_008");
                  else setRailFormat("ISO20022_CAMT_053");
                }}
                className="w-full px-2.5 py-2 border border-slate-300 bg-white text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
              >
                <option value="INTERNAL_CB_BARTER">INTERNAL_CB_BARTER</option>
                <option value="FIAT_PAYOUT_IDR">FIAT_PAYOUT_IDR (Reserve-Gated)</option>
                <option value="FIAT_PAYOUT_USD">FIAT_PAYOUT_USD (Reserve-Gated)</option>
              </select>
            </label>
            <label className="text-xs">
              <span className="text-slate-600 block mb-1">Omni-Rail Format</span>
              <select
                value={railFormat}
                disabled={auditorMode}
                onChange={(e) => setRailFormat(e.target.value as RailFormat)}
                className="w-full px-2.5 py-2 border border-slate-300 bg-white text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
              >
                <option value="ISO20022_CAMT_053">ISO20022_CAMT_053</option>
                <option value="ISO20022_PACS_008">ISO20022_PACS_008</option>
                <option value="BI_FAST_SANDBOX">BI_FAST_SANDBOX</option>
                <option value="QRIS_SANDBOX">QRIS_SANDBOX</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={railSeparated}
                disabled={auditorMode}
                onChange={(e) => setRailSeparated(e.target.checked)}
              />
              <span>
                {t
                  ? "Decoupled crypto/fiat rail classification (railSeparated=true)"
                  : "Klasifikasi rel kripto/fiat terpisah (railSeparated=true)"}
              </span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={bypassCooldown}
                disabled={auditorMode}
                onChange={(e) => setBypassCooldown(e.target.checked)}
              />
              <span>
                {t ? "Advance clock +120s (past cooldown)" : "Majukan waktu +120d (lewat jeda)"}
              </span>
            </label>
          </div>

          <button
            type="button"
            disabled={auditorMode}
            onClick={handleSimulateTx}
            className="px-4 py-2 bg-blue-900 text-white text-xs font-medium hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed"
          >
            {t ? "Submit Pilot Settlement" : "Ajukan Penyelesaian Pilot"}
          </button>

          {feedback && (
            <div
              className={`p-3 border flex items-start gap-2.5 text-xs font-mono ${
                feedback.ok
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-red-50 border-red-200 text-red-900"
              }`}
            >
              {feedback.ok ? (
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              ) : (
                <Ban className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}
        </div>
      </div>

      <div className="border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Paired Pilot Reconciliation Receipts" : "Tanda Terima Rekonsiliasi Pilot"}
          </h3>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {pilotState.receipts.length} {t ? "receipts" : "bukti"}
          </span>
        </div>
        {pilotState.receipts.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-slate-500">
            {t
              ? "No pilot receipts yet. Submit a simulated settlement above to generate a paired omni-rail receipt."
              : "Belum ada tanda terima pilot. Ajukan simulasi di atas untuk membuat tanda terima rekonsiliasi."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">Receipt</th>
                  <th className="py-2.5 px-3 font-medium">Mode</th>
                  <th className="py-2.5 px-3 font-medium">Rail</th>
                  <th className="py-2.5 px-3 font-medium text-right">Amount (PI)</th>
                  <th className="py-2.5 px-3 font-medium text-right">{currency}</th>
                  <th className="py-2.5 px-4 font-medium">Digest</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...pilotState.receipts].reverse().map((r) => (
                  <tr key={r.receiptId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-slate-900 whitespace-nowrap">
                      {r.receiptId}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                      {r.settlementMode}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                      {r.railFormat}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-900 whitespace-nowrap">
                      {formatMicroPi(BigInt(r.amountMicroPi))}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-700 whitespace-nowrap">
                      {currency === "IDR"
                        ? formatMicroIdr(BigInt(r.valuationIdrMicro))
                        : formatMicroUsd(BigInt(r.valuationUsdMicro), 2)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {r.receiptDigestSha256.slice(0, 14)}...
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
