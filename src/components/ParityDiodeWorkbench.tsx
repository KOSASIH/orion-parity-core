import { useState } from "react";
import { ArrowRight, Ban, RotateCcw, ShieldCheck } from "lucide-react";
import {
  formatMicroPi,
  type HopType,
  type LanguageCode,
  type ProvenanceClass,
} from "../../packages/shared/src/index.ts";
import { type DiodeAssetToken } from "../../packages/parity-diode/src/index.ts";

interface ParityDiodeWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly token: DiodeAssetToken;
  readonly onExecuteHop: (hopType: HopType, requestedTargetClass?: ProvenanceClass) => void;
  readonly onResetToken: (initialClass: ProvenanceClass) => void;
}

export function ParityDiodeWorkbench({
  language,
  auditorMode,
  token,
  onExecuteHop,
  onResetToken,
}: ParityDiodeWorkbenchProps) {
  const [resetClass, setResetClass] = useState<ProvenanceClass>("CB");
  const t = language === "EN";

  const lastRecord = token.history[token.history.length - 1];

  return (
    <div className="space-y-6">
      <div className="border border-slate-200 bg-white">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "Active Diode State Machine" : "Mesin Status Dioda Aktif"}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 font-mono">
              {token.tokenId} · {formatMicroPi(token.amountMicroPi)} ·{" "}
              {token.hopCount} {t ? "accepted hops" : "transisi diterima"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={resetClass}
              disabled={auditorMode}
              onChange={(e) => setResetClass(e.target.value as ProvenanceClass)}
              className="px-2.5 py-1.5 border border-slate-300 bg-white text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
            >
              <option value="CB">Reset as CB</option>
              <option value="NCB">Reset as NCB</option>
            </select>
            <button
              type="button"
              disabled={auditorMode}
              onClick={() => {
                if (auditorMode) return;
                onResetToken(resetClass);
              }}
              className="px-3 py-1.5 border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t ? "New Token" : "Token Baru"}
            </button>
          </div>
        </div>

        <div className="p-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            <div
              className={`p-4 border ${
                token.provenanceClass === "CB"
                  ? "bg-emerald-50 border-emerald-300"
                  : "bg-slate-50 border-slate-200 opacity-75"
              }`}
            >
              <div className="text-xs text-slate-600 mb-1">
                {t ? "Internal Ecosystem Domain" : "Domain Ekosistem Internal"}
              </div>
              <div className="font-mono text-base font-semibold text-slate-900">
                CB · LOCKED_INTERNAL
              </div>
              <div className="text-xs text-slate-600 mt-1.5">
                {token.provenanceClass === "CB"
                  ? t
                    ? "CURRENT STATE — Merchant clearing only"
                    : "STATUS SAAT INI — Khusus kliring merchant"
                  : t
                    ? "UNREACHABLE — Irreversible latch engaged"
                    : "TIDAK DAPAT DICAPAI — Kunci satu arah aktif"}
              </div>
            </div>

            <div className="flex flex-col items-center justify-center py-2 text-center">
              <div className="flex items-center gap-2 text-slate-700 font-mono text-xs font-semibold">
                <span>CB</span>
                <ArrowRight className="w-4 h-4 text-blue-900" />
                <span>NCB</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {t ? "One-way irreversible diode" : "Dioda satu arah permanen"}
              </div>
              <div className="flex items-center gap-1 text-red-700 font-mono text-[11px] mt-1">
                <Ban className="w-3 h-3" />
                <span>NCB → CB BLOCKED</span>
              </div>
            </div>

            <div
              className={`p-4 border ${
                token.provenanceClass === "NCB"
                  ? "bg-red-50 border-red-300"
                  : "bg-slate-50 border-slate-200 opacity-75"
              }`}
            >
              <div className="text-xs text-slate-600 mb-1">
                {t ? "External Exchange Domain" : "Domain Bursa Eksternal"}
              </div>
              <div className="font-mono text-base font-semibold text-slate-900">
                NCB · TAINTED_EXCHANGE
              </div>
              <div className="text-xs text-slate-600 mt-1.5">
                {token.provenanceClass === "NCB"
                  ? t
                    ? "CURRENT STATE — Permanently tainted"
                    : "STATUS SAAT INI — Tercemar permanen"
                  : t
                    ? "Latches on first external exchange hop"
                    : "Terkunci pada perpindahan bursa pertama"}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-6 pt-6 border-t border-slate-200">
            <button
              type="button"
              disabled={auditorMode}
              onClick={() => {
                if (auditorMode) return;
                onExecuteHop("INTERNAL_MERCHANT");
              }}
              className="py-2.5 px-3 border border-slate-300 bg-white text-left hover:bg-slate-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="text-xs font-semibold text-slate-900">
                {t ? "Internal Merchant Hop" : "Transisi Merchant Internal"}
              </div>
              <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                CB → CB / NCB → NCB
              </div>
            </button>

            <button
              type="button"
              disabled={auditorMode}
              onClick={() => {
                if (auditorMode) return;
                onExecuteHop("ECOSYSTEM_CLEARING");
              }}
              className="py-2.5 px-3 border border-slate-300 bg-white text-left hover:bg-slate-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="text-xs font-semibold text-slate-900">
                {t ? "Ecosystem Clearing Hop" : "Kliring Ekosistem"}
              </div>
              <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                LOCKED_INTERNAL
              </div>
            </button>

            <button
              type="button"
              disabled={auditorMode}
              onClick={() => {
                if (auditorMode) return;
                onExecuteHop("EXTERNAL_EXCHANGE", "NCB");
              }}
              className="py-2.5 px-3 border border-amber-300 bg-amber-50 text-left hover:bg-amber-100/70 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="text-xs font-semibold text-amber-900">
                {t ? "External Exchange Hop" : "Kirim ke Bursa Eksternal"}
              </div>
              <div className="text-[11px] font-mono text-amber-800 mt-0.5">
                CB → NCB (irreversible)
              </div>
            </button>

            <button
              type="button"
              disabled={auditorMode}
              onClick={() => {
                if (auditorMode) return;
                onExecuteHop("ATTEMPT_PROMOTION_CB", "CB");
              }}
              className="py-2.5 px-3 border border-red-300 bg-red-50 text-left hover:bg-red-100/70 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="text-xs font-semibold text-red-900">
                {t ? "Attempt NCB → CB" : "Uji Promosi NCB → CB"}
              </div>
              <div className="text-[11px] font-mono text-red-800 mt-0.5">
                Test diode rejection
              </div>
            </button>
          </div>

          {lastRecord && (
            <div
              className={`mt-4 p-3.5 border flex items-start gap-3 text-xs ${
                lastRecord.allowed
                  ? "bg-slate-50 border-slate-200 text-slate-800"
                  : "bg-red-50 border-red-200 text-red-900"
              }`}
            >
              {lastRecord.allowed ? (
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              ) : (
                <Ban className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-mono font-semibold">
                  {lastRecord.allowed ? "TRANSITION_ALLOWED" : lastRecord.errorCode}
                  {" · "}
                  {lastRecord.fromClass} ({lastRecord.fromState}) → {lastRecord.toClass} (
                  {lastRecord.toState})
                </div>
                <p className="mt-1 opacity-90">{lastRecord.reason}</p>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Diode Transition Log" : "Riwayat Transisi Dioda"}
          </h3>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {token.history.length} {t ? "events" : "kejadian"}
          </span>
        </div>
        {token.history.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500">
            {t
              ? "No diode transitions executed yet. Select any hop action above to inspect state machine enforcement."
              : "Belum ada transisi dioda. Pilih tombol aksi di atas untuk menguji penegakan mesin status."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">Step</th>
                  <th className="py-2.5 px-3 font-medium">Hop Type</th>
                  <th className="py-2.5 px-3 font-medium">Transition</th>
                  <th className="py-2.5 px-3 font-medium">Outcome</th>
                  <th className="py-2.5 px-4 font-medium">Error / Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...token.history].reverse().map((rec, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700">
                      #{rec.step}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-900 whitespace-nowrap">
                      {rec.hopType}
                    </td>
                    <td className="py-2.5 px-3 font-mono whitespace-nowrap text-slate-700">
                      {rec.fromClass} → {rec.toClass}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-mono font-semibold whitespace-nowrap ${
                        rec.allowed ? "text-emerald-700" : "text-red-700"
                      }`}
                    >
                      {rec.allowed ? "ALLOWED" : "REJECTED"}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {rec.errorCode ? (
                        <span className="font-mono text-red-700 mr-2">{rec.errorCode}</span>
                      ) : null}
                      {rec.reason}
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
