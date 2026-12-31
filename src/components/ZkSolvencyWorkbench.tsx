import { useMemo, useState } from "react";
import { AlertTriangle, Download, Plus, ShieldCheck } from "lucide-react";
import {
  type CurrencyDisplay,
  formatBpsPercent,
  formatMicroIdr,
  formatMicroPi,
  formatMicroUsd,
  type LanguageCode,
  parseDecimalToMicro,
  prettyJsonStringify,
  type ProvenanceClass,
} from "../../packages/shared/src/index.ts";
import {
  buildZkSolvencyCommitment,
} from "../../packages/zk-solvency/src/index.ts";
import type { StoredSolvencyAccount } from "../state.ts";

interface ZkSolvencyWorkbenchProps {
  readonly language: LanguageCode;
  readonly currency: CurrencyDisplay;
  readonly auditorMode: boolean;
  readonly epoch: number;
  readonly pegUsdMicro: bigint;
  readonly fxUsdIdr: bigint;
  readonly verifiedReservesUsdMicro: bigint;
  readonly accounts: ReadonlyArray<StoredSolvencyAccount>;
  readonly onUpdateAccounts: (next: ReadonlyArray<StoredSolvencyAccount>) => void;
  readonly downloadLabel: string;
}

export function ZkSolvencyWorkbench({
  language,
  currency,
  auditorMode,
  epoch,
  pegUsdMicro,
  fxUsdIdr,
  verifiedReservesUsdMicro,
  accounts,
  onUpdateAccounts,
  downloadLabel,
}: ZkSolvencyWorkbenchProps) {
  const t = language === "EN";

  const [rawAccountId, setRawAccountId] = useState("acct-pilot-node-06");
  const [provClass, setProvClass] = useState<ProvenanceClass>("CB");
  const [balanceInput, setBalanceInput] = useState("0.500000");
  const [injectNegativeLeaf, setInjectNegativeLeaf] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const result = useMemo(() => {
    const hydrated = accounts.map((a) => ({
      rawAccountId: a.rawAccountId,
      provenanceClass: a.provenanceClass,
      balanceMicroPi: BigInt(a.balanceMicroPi),
    }));
    if (injectNegativeLeaf) {
      hydrated.push({
        rawAccountId: "acct-negative-attack",
        provenanceClass: "CB",
        balanceMicroPi: -1n,
      });
    }
    return buildZkSolvencyCommitment({
      epoch,
      timestampIso: "2026-12-31T02:50:00.000Z",
      accounts: hydrated,
      verifiedReservesUsdMicro,
      pegUsdMicro,
    });
  }, [accounts, epoch, injectNegativeLeaf, pegUsdMicro, verifiedReservesUsdMicro]);

  const handleAddAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (auditorMode) return;
    setFormError(null);
    const trimmed = rawAccountId.trim();
    if (!trimmed) {
      setFormError(t ? "Account ID is required." : "ID akun wajib diisi.");
      return;
    }
    try {
      const balanceMicroPi = parseDecimalToMicro(balanceInput, "balance");
      onUpdateAccounts([
        ...accounts,
        {
          rawAccountId: trimmed,
          provenanceClass: provClass,
          balanceMicroPi: balanceMicroPi.toString(10),
        },
      ]);
      setRawAccountId(`acct-node-${accounts.length + 1}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Invalid balance");
    }
  };

  const handleExportCommitment = () => {
    if (!result.ok || !result.commitment) return;
    const json = prettyJsonStringify(result.commitment);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `op-solvency-5.0-epoch-${epoch}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const formatFiatFromUsdMicro = (usdMicro: bigint) =>
    currency === "IDR"
      ? formatMicroIdr(usdMicro * fxUsdIdr)
      : formatMicroUsd(usdMicro, 2);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Solvency Circuit Breaker" : "Pemutus Sirkuit Solvensi"}
          </div>
          <div
            className={`font-mono text-sm font-semibold mt-1 flex items-center gap-2 ${
              result.ok && result.commitment?.circuitBreakerState === "CLOSED"
                ? "text-emerald-700"
                : "text-red-700"
            }`}
          >
            {result.ok && result.commitment?.circuitBreakerState === "CLOSED" ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>
              {result.ok && result.commitment
                ? result.commitment.circuitBreakerState
                : result.error?.code ?? "REJECTED"}
            </span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {result.ok && result.commitment
              ? `Coverage: ${formatBpsPercent(BigInt(result.commitment.reserveCoverageBps))}`
              : "nonNegativeLeavesVerified = false"}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Total CB / NCB Liabilities" : "Total Liabilitas CB / NCB"}
          </div>
          <div className="font-mono tabular-nums text-xs font-semibold text-slate-900 mt-1.5">
            {result.ok && result.commitment
              ? `${formatMicroPi(BigInt(result.commitment.totalCbLiabilityMicroPi))} CB · ${formatMicroPi(BigInt(result.commitment.totalNcbLiabilityMicroPi))} NCB`
              : "—"}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            {result.ok && result.commitment
              ? formatFiatFromUsdMicro(
                  BigInt(result.commitment.requiredPayoutLiabilitiesUsdMicro)
                )
              : "Blocked by guard"}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Merkle-Sum Root Hash" : "Hash Root Merkle-Sum"}
          </div>
          <div className="font-mono text-xs text-slate-900 mt-1.5 truncate">
            {result.ok && result.commitment
              ? result.commitment.merkleSumRootHash
              : result.error?.code ?? "ERR_NEGATIVE_LIABILITY_LEAF"}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {accounts.length} {t ? "anonymized leaves" : "daun anonim"}
          </div>
        </div>
      </div>

      {!result.ok && result.error && (
        <div className="border border-red-200 bg-red-50 p-4 flex items-start gap-2.5 text-xs font-mono text-red-900">
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">[{result.error.code}]</div>
            <div className="mt-0.5">{result.error.message}</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleAddAccount}
          className="xl:col-span-4 border border-slate-200 bg-white p-5 space-y-3.5"
        >
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Append Liability Leaf" : "Tambah Daun Liabilitas"}
          </h3>
          <label className="block text-xs">
            <span className="text-slate-600 block mb-1">
              {t ? "Raw Account ID (blinded in tree)" : "ID Akun Asli (dibutakan di pohon)"}
            </span>
            <input
              type="text"
              value={rawAccountId}
              disabled={auditorMode}
              onChange={(e) => setRawAccountId(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-300 bg-white font-mono text-xs text-slate-900 disabled:bg-slate-100"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs">
              <span className="text-slate-600 block mb-1">Book</span>
              <select
                value={provClass}
                disabled={auditorMode}
                onChange={(e) => setProvClass(e.target.value as ProvenanceClass)}
                className="w-full px-2.5 py-2 border border-slate-300 bg-white font-mono text-xs text-slate-900 disabled:bg-slate-100"
              >
                <option value="CB">CB</option>
                <option value="NCB">NCB</option>
              </select>
            </label>
            <label className="block text-xs">
              <span className="text-slate-600 block mb-1">Balance (PI)</span>
              <input
                type="text"
                value={balanceInput}
                disabled={auditorMode}
                onChange={(e) => setBalanceInput(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 bg-white font-mono tabular-nums text-xs text-slate-900 disabled:bg-slate-100"
              />
            </label>
          </div>
          {formError && (
            <div className="text-xs font-mono text-red-700">{formError}</div>
          )}
          <button
            type="submit"
            disabled={auditorMode}
            className="w-full py-2 px-3 bg-blue-900 text-white text-xs font-medium hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            {t ? "Add Account Leaf" : "Tambah Daun Akun"}
          </button>

          <div className="border-t border-slate-200 pt-3.5 space-y-3">
            <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={injectNegativeLeaf}
                onChange={(e) => setInjectNegativeLeaf(e.target.checked)}
              />
              <span>
                {t
                  ? "Inject -1n μPI negative leaf attack (ERR_NEGATIVE_LIABILITY_LEAF)"
                  : "Suntik serangan daun negatif -1n μPI (ERR_NEGATIVE_LIABILITY_LEAF)"}
              </span>
            </label>
            <button
              type="button"
              disabled={!result.ok || !result.commitment}
              onClick={handleExportCommitment}
              className="w-full py-2 px-3 border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              {downloadLabel} (op-solvency/5.0)
            </button>
          </div>
        </form>

        <div className="xl:col-span-8 border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "Blinded Leaf Commitments" : "Komitmen Daun Terblind"}
            </h3>
            <span className="font-mono text-[11px] text-slate-500">
              Verified Reserve: {formatFiatFromUsdMicro(verifiedReservesUsdMicro)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">#</th>
                  <th className="py-2.5 px-3 font-medium">Class</th>
                  <th className="py-2.5 px-3 font-medium text-right">Balance (PI)</th>
                  <th className="py-2.5 px-4 font-medium">Anonymized Hash (SHA-256)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {accounts.map((acct, i) => (
                  <tr key={`${acct.rawAccountId}-${i}`} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-slate-500 tabular-nums">
                      {i + 1}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-mono font-semibold ${
                        acct.provenanceClass === "CB"
                          ? "text-emerald-700"
                          : "text-amber-800"
                      }`}
                    >
                      {acct.provenanceClass}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-900 whitespace-nowrap">
                      {formatMicroPi(BigInt(acct.balanceMicroPi))}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 truncate max-w-[300px]">
                      {result.commitment?.anonymizedLeafHashes[i] ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
