import { useMemo, useState } from "react";
import { ShieldAlert, ShieldCheck, Plus } from "lucide-react";
import {
  computeIdrMicroFromUsdMicro,
  computeUsdMicroFromMicroPi,
  type CurrencyDisplay,
  formatMicroIdr,
  formatMicroPi,
  formatMicroUsd,
  type LanguageCode,
  parseDecimalToMicro,
  type ProvenanceClass,
} from "../../packages/shared/src/index.ts";
import {
  computeBookTrialBalance,
  type DualLedgerState,
  verifyDualLedgerIntegrity,
} from "../../packages/dual-ledger/src/index.ts";

interface DualLedgerWorkbenchProps {
  readonly language: LanguageCode;
  readonly currency: CurrencyDisplay;
  readonly auditorMode: boolean;
  readonly ledger: DualLedgerState;
  readonly pegUsdMicro: bigint;
  readonly fxUsdIdr: bigint;
  readonly onPostEntry: (input: {
    readonly book: ProvenanceClass;
    readonly memo: string;
    readonly debitAccount: string;
    readonly creditAccount: string;
    readonly debitAmountMicroPi: bigint;
    readonly creditAmountMicroPi: bigint;
    readonly creditBook: ProvenanceClass;
  }) => { ok: boolean; error?: string };
}

export function DualLedgerWorkbench({
  language,
  currency,
  auditorMode,
  ledger,
  pegUsdMicro,
  fxUsdIdr,
  onPostEntry,
}: DualLedgerWorkbenchProps) {
  const [book, setBook] = useState<ProvenanceClass>("CB");
  const [memo, setMemo] = useState("Internal merchant invoice settlement");
  const [amountPi, setAmountPi] = useState("0.250000");
  const [statusMessage, setStatusMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const cbBalance = useMemo(() => computeBookTrialBalance(ledger, "CB"), [ledger]);
  const ncbBalance = useMemo(() => computeBookTrialBalance(ledger, "NCB"), [ledger]);
  const integrity = useMemo(() => verifyDualLedgerIntegrity(ledger), [ledger]);

  const formatFiatEquivalent = (microPi: bigint): string => {
    const usd = computeUsdMicroFromMicroPi(microPi, pegUsdMicro);
    if (currency === "IDR") {
      return formatMicroIdr(computeIdrMicroFromUsdMicro(usd, fxUsdIdr));
    }
    return formatMicroUsd(usd, 2);
  };

  const t = language === "EN";

  const submitPosting = (mode: "BALANCED" | "TEST_UNBALANCED" | "TEST_MIXED_BOOK") => {
    if (auditorMode) return;
    try {
      const amt = parseDecimalToMicro(amountPi, "amountPi");
      const creditBook: ProvenanceClass =
        mode === "TEST_MIXED_BOOK" ? (book === "CB" ? "NCB" : "CB") : book;
      const creditAmt = mode === "TEST_UNBALANCED" ? amt - 1n : amt;
      const debitAccount =
        book === "CB" ? "CB:MERCHANT_CLEARING" : "NCB:EXCHANGE_ESCROW";
      const creditAccount =
        creditBook === "CB" ? "CB:SETTLED_COMMERCE" : "NCB:OPEN_MARKET_FLOAT";

      const result = onPostEntry({
        book,
        memo:
          mode === "BALANCED"
            ? memo.trim() || "Sandbox clearing posting"
            : `Invariant test (${mode})`,
        debitAccount,
        creditAccount,
        debitAmountMicroPi: amt,
        creditAmountMicroPi: creditAmt,
        creditBook,
      });

      if (result.ok) {
        setStatusMessage({
          ok: true,
          text: t
            ? `Posted balanced ${book} journal entry (${formatMicroPi(amt)}).`
            : `Entri jurnal ${book} seimbang berhasil dicatat (${formatMicroPi(amt)}).`,
        });
      } else {
        setStatusMessage({
          ok: false,
          text: result.error ?? "Posting rejected by ledger engine.",
        });
      }
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : "Invalid amount",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {[
          {
            label: t ? "Isolated CB Book (Clean / Internal)" : "Buku CB Terisolasi (Internal)",
            data: cbBalance,
            accent: "text-emerald-700",
          },
          {
            label: t ? "Isolated NCB Book (External Exchange)" : "Buku NCB Terisolasi (Bursa)",
            data: ncbBalance,
            accent: "text-red-700",
          },
        ].map((panel) => (
          <div key={panel.data.book} className="border border-slate-200 bg-white">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">{panel.label}</h3>
              <span className={`font-mono text-xs font-semibold ${panel.accent}`}>
                {panel.data.balanced ? "BALANCED" : "UNBALANCED"}
              </span>
            </div>
            <div className="p-5 grid grid-cols-2 gap-4 border-b border-slate-100">
              <div>
                <div className="text-xs text-slate-500">
                  {t ? "Total Debits" : "Total Debit"}
                </div>
                <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-1">
                  {formatMicroPi(panel.data.totalDebitsMicroPi)}
                </div>
                <div className="font-mono tabular-nums text-[11px] text-slate-500 mt-0.5">
                  {formatFiatEquivalent(panel.data.totalDebitsMicroPi)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">
                  {t ? "Total Credits" : "Total Kredit"}
                </div>
                <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-1">
                  {formatMicroPi(panel.data.totalCreditsMicroPi)}
                </div>
                <div className="font-mono tabular-nums text-[11px] text-slate-500 mt-0.5">
                  {formatFiatEquivalent(panel.data.totalCreditsMicroPi)}
                </div>
              </div>
            </div>
            <div className="px-5 py-3 space-y-1.5">
              {Object.entries(panel.data.accountNetMicroPi).map(([acct, net]) => (
                <div key={acct} className="flex justify-between gap-2 text-xs">
                  <span className="font-mono text-slate-600">{acct}</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {formatMicroPi(net)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Post Double-Entry Journal" : "Catat Jurnal Berpasangan"}
          </h3>
          <div className="flex items-center gap-1.5 text-xs">
            {integrity.valid ? (
              <>
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                <span className="text-emerald-700 font-medium">
                  {t ? "Hash chain & trial balances verified" : "Rantai hash & neraca saldo terverifikasi"}
                </span>
              </>
            ) : (
              <>
                <ShieldAlert className="w-4 h-4 text-red-700" />
                <span className="text-red-700 font-medium">{integrity.error}</span>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <label className="text-xs">
            <span className="text-slate-600 block mb-1">{t ? "Isolated Book" : "Buku Terisolasi"}</span>
            <select
              value={book}
              disabled={auditorMode}
              onChange={(e) => setBook(e.target.value as ProvenanceClass)}
              className="w-full px-2.5 py-2 border border-slate-300 bg-white text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
            >
              <option value="CB">CB Book</option>
              <option value="NCB">NCB Book</option>
            </select>
          </label>
          <label className="text-xs">
            <span className="text-slate-600 block mb-1">{t ? "Amount (PI)" : "Nominal (PI)"}</span>
            <input
              type="text"
              value={amountPi}
              disabled={auditorMode}
              onChange={(e) => setAmountPi(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-300 bg-white font-mono tabular-nums text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
            />
          </label>
          <label className="text-xs md:col-span-2">
            <span className="text-slate-600 block mb-1">Memo</span>
            <input
              type="text"
              value={memo}
              disabled={auditorMode}
              onChange={(e) => setMemo(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-300 bg-white text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={auditorMode}
            onClick={() => submitPosting("BALANCED")}
            className="px-4 py-2 bg-blue-900 text-white text-xs font-medium flex items-center gap-1.5 hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {t ? "Post Balanced Entry" : "Catat Entri Seimbang"}
          </button>
          <button
            type="button"
            disabled={auditorMode}
            onClick={() => submitPosting("TEST_UNBALANCED")}
            className="px-3 py-2 border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            {t ? "Test Unbalanced (-1n)" : "Uji Tidak Seimbang (-1n)"}
          </button>
          <button
            type="button"
            disabled={auditorMode}
            onClick={() => submitPosting("TEST_MIXED_BOOK")}
            className="px-3 py-2 border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            {t ? "Test Mixed-Book Rejection" : "Uji Penolakan Buku Campur"}
          </button>
        </div>

        {statusMessage && (
          <div
            className={`p-3 border text-xs ${
              statusMessage.ok
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-red-50 border-red-200 text-red-900"
            }`}
          >
            <span className="font-mono">{statusMessage.text}</span>
          </div>
        )}
      </div>

      <div className="border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Hash-Chained Journal Log" : "Log Jurnal Berantai Hash"}
          </h3>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {ledger.entries.length} {t ? "entries" : "entri"}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Entry ID</th>
                <th className="py-2.5 px-3 font-medium">Book</th>
                <th className="py-2.5 px-3 font-medium">Memo</th>
                <th className="py-2.5 px-3 font-medium text-right">Dr = Cr (PI)</th>
                <th className="py-2.5 px-4 font-medium">Chain Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...ledger.entries].reverse().map((entry) => (
                <tr key={entry.entryId} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono text-slate-900 whitespace-nowrap">
                    {entry.entryId}
                  </td>
                  <td
                    className={`py-2.5 px-3 font-mono font-semibold whitespace-nowrap ${
                      entry.book === "CB" ? "text-emerald-700" : "text-red-700"
                    }`}
                  >
                    {entry.book}
                  </td>
                  <td className="py-2.5 px-3 text-slate-700">{entry.memo}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-900 whitespace-nowrap">
                    {formatMicroPi(BigInt(entry.totalDebitsMicroPi))}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                    {entry.entryHash.slice(0, 14)}...
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
