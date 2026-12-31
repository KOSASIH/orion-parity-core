import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import {
  formatMicroPi,
  type LanguageCode,
} from "../../packages/shared/src/index.ts";
import {
  type BridgeProfile,
  getSampleBridgePayload,
  getSamplePromotionAttackPayload,
  translateEcosystemPayload,
} from "../../packages/ecosystem-bridge/src/index.ts";
import { computeBookTrialBalance } from "../../packages/dual-ledger/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

const PROFILES: ReadonlyArray<{
  readonly id: BridgeProfile;
  readonly label: string;
}> = [
  { id: "pidualtx", label: "PiDualTx" },
  { id: "aether-pi", label: "AETHER-PI (AP-OSDC)" },
  { id: "stable-revoluter", label: "pi-stable-revoluter-core" },
  { id: "custom", label: "Custom DApp JSON" },
];

export function EcosystemBridgeWorkbench({
  language,
  epoch,
}: {
  readonly language: LanguageCode;
  readonly epoch: number;
}) {
  const t = language === "EN";
  const [profile, setProfile] = useState<BridgeProfile>("pidualtx");
  const [payloadText, setPayloadText] = useState<string>(() =>
    getSampleBridgePayload("pidualtx")
  );

  const selectProfile = (next: BridgeProfile) => {
    setProfile(next);
    setPayloadText(getSampleBridgePayload(next));
  };

  const translated = useMemo(() => {
    try {
      const result = translateEcosystemPayload(profile, payloadText, { epoch });
      return { ok: true as const, result };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : "Translation error",
      };
    }
  }, [epoch, payloadText, profile]);

  const cbBal = translated.ok
    ? computeBookTrialBalance(translated.result.ledger, "CB")
    : null;
  const ncbBal = translated.ok
    ? computeBookTrialBalance(translated.result.ledger, "NCB")
    : null;

  return (
    <div className="space-y-6">
      <div className="border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {PROFILES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => selectProfile(p.id)}
                className={`px-3 py-1.5 text-xs font-medium border transition-colors ${
                  profile === p.id
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <ProvenanceBadge label="USER_IMPORTED_FILE" />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setPayloadText(getSampleBridgePayload(profile))}
            className="px-2.5 py-1 border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          >
            {t ? "Load Valid Sample" : "Muat Contoh Valid"}
          </button>
          <button
            type="button"
            onClick={() => setPayloadText(getSamplePromotionAttackPayload(profile))}
            className="px-2.5 py-1 border border-red-200 bg-red-50 text-red-800 hover:bg-red-100 flex items-center gap-1"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            {t
              ? "Inject Promotion Attack (mPI/NCB → sPI/CB)"
              : "Suntik Serangan Promosi (mPI/NCB → sPI/CB)"}
          </button>
        </div>

        <textarea
          value={payloadText}
          onChange={(e) => setPayloadText(e.target.value)}
          rows={10}
          spellCheck={false}
          className="w-full p-3 border border-slate-200 bg-slate-50 font-mono text-[11px] text-slate-800 focus:outline-none focus:border-slate-400"
        />
      </div>

      {!translated.ok ? (
        <div className="border border-red-200 bg-red-50 p-4 text-xs font-mono text-red-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{translated.error}</span>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-xs">
            <div className="p-4">
              <div className="text-[11px] text-slate-500">
                {t ? "Bridge Verdict" : "Putusan Jembatan"}
              </div>
              <div
                className={`font-mono font-semibold mt-1 flex items-center gap-1.5 ${
                  translated.result.ok ? "text-emerald-700" : "text-red-700"
                }`}
              >
                {translated.result.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {translated.result.ok ? "ALLOWED" : translated.result.errorCode}
                </span>
              </div>
              <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                aiDirectSigning={String(translated.result.aiDirectSigning)}
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-slate-500">
                {t ? "Normalized Batch Class" : "Kelas Batch Ternormalisasi"}
              </div>
              <div
                className={`font-mono font-semibold mt-1 ${
                  translated.result.finalBatchClass === "CB"
                    ? "text-emerald-700"
                    : "text-amber-700"
                }`}
              >
                {translated.result.finalBatchClass} / {translated.result.finalDiodeState}
              </div>
              <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                mixedTaint={String(translated.result.mixedBatchTaintTriggered)}
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-slate-500">
                {t ? "Reserve Coverage" : "Cakupan Cadangan"}
              </div>
              <div className="font-mono tabular-nums font-semibold text-slate-900 mt-1">
                {translated.result.reserveCoverageBps} bps
              </div>
              <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                {translated.result.circuitBreakerState} · BI-FAST/QRIS decoupled
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-slate-500">
                {t ? "Ledger Reconciliation" : "Rekonsiliasi Buku"}
              </div>
              <div className="font-mono font-semibold text-slate-900 mt-1">
                {formatMicroPi(BigInt(translated.result.totalAmountMicroPi), 6)}
              </div>
              <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                CB={String(cbBal?.balanced ?? false)} · NCB={String(ncbBal?.balanced ?? false)}
              </div>
            </div>
          </div>

          {translated.result.errorMessage && (
            <div className="p-3 border border-red-200 bg-red-50 text-xs font-mono text-red-800">
              {translated.result.errorMessage}
            </div>
          )}

          <div className="border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Leg ID</th>
                  <th className="px-3 py-2 font-medium">Source Label</th>
                  <th className="px-3 py-2 font-medium">Mapped → Final</th>
                  <th className="px-3 py-2 font-medium">Hop</th>
                  <th className="px-3 py-2 font-medium">Guard</th>
                  <th className="px-3 py-2 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                {translated.result.legs.map((leg) => (
                  <tr key={leg.legId} className="hover:bg-slate-50">
                    <td className="px-3 py-2 text-slate-900">{leg.legId}</td>
                    <td className="px-3 py-2 text-slate-600">{leg.sourceLabel}</td>
                    <td className="px-3 py-2">
                      {leg.mappedOriginClass} → {leg.normalizedBatchClass}
                    </td>
                    <td className="px-3 py-2 text-slate-600">{leg.hopType}</td>
                    <td className="px-3 py-2">
                      {leg.promotedBlocked ? (
                        <span className="text-red-700 font-semibold">
                          BLOCKED ({leg.errorCode})
                        </span>
                      ) : leg.taintedByMix ? (
                        <span className="text-amber-700 font-semibold">
                          TAINTED_BY_MIX
                        </span>
                      ) : (
                        <span className="text-emerald-700">OK</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-900">
                      {formatMicroPi(BigInt(leg.amountMicroPi), 6)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
