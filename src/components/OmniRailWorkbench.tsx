import { useState } from "react";
import { Ban, Check, Copy } from "lucide-react";
import {
  type LanguageCode,
  type RailFormat,
} from "../../packages/shared/src/index.ts";
import { type SerializedRailPayload } from "../../packages/omni-rail/src/index.ts";

interface OmniRailWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly selectedRail: RailFormat;
  readonly onSelectRail: (rail: RailFormat) => void;
  readonly railPayload: SerializedRailPayload;
  readonly circuitBreakerOpen: boolean;
  readonly copyLabel: string;
  readonly copiedLabel: string;
}

const RAIL_OPTIONS: ReadonlyArray<{
  readonly id: RailFormat;
  readonly label: string;
  readonly shortSpec: string;
}> = [
  { id: "ISO20022_PACS_008", label: "ISO 20022 pacs.008", shortSpec: "FI-to-FI Credit Transfer" },
  { id: "ISO20022_CAMT_053", label: "ISO 20022 camt.053", shortSpec: "Book Statement" },
  { id: "EXCHANGE_PROVENANCE_TAG", label: "Exchange Tag Header", shortSpec: "Deposit Provenance" },
  { id: "BI_FAST_SANDBOX", label: "BI-FAST Sandbox", shortSpec: "Decoupled IDR Rail" },
  { id: "QRIS_SANDBOX", label: "QRIS Sandbox", shortSpec: "Merchant IDR Rail" },
];

export function OmniRailWorkbench({
  language,
  auditorMode,
  selectedRail,
  onSelectRail,
  railPayload,
  circuitBreakerOpen,
  copyLabel,
  copiedLabel,
}: OmniRailWorkbenchProps) {
  const [copied, setCopied] = useState(false);
  const t = language === "EN";

  const isFiatRail =
    selectedRail === "BI_FAST_SANDBOX" || selectedRail === "QRIS_SANDBOX";
  const blockedByBreaker = circuitBreakerOpen && isFiatRail;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(railPayload.payload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border border-slate-200 bg-white">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap gap-1.5 bg-slate-50">
          {RAIL_OPTIONS.map((opt) => {
            const active = opt.id === selectedRail;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={auditorMode}
                onClick={() => {
                  if (auditorMode) return;
                  onSelectRail(opt.id);
                }}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:cursor-not-allowed ${
                  active
                    ? "bg-blue-900 text-white"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 disabled:text-slate-400"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-xs text-slate-500 font-mono">
              {railPayload.railFormat} · {railPayload.contentType} · SHA-256{" "}
              {railPayload.payloadDigestSha256.slice(0, 16)}...
            </div>
            <p className="text-xs text-slate-700">
              {railPayload.classificationSeparation}
            </p>
          </div>
          <button
            type="button"
            disabled={blockedByBreaker}
            onClick={handleCopy}
            className="px-3 py-1.5 border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? copiedLabel : copyLabel}
          </button>
        </div>

        {blockedByBreaker ? (
          <div className="p-8 bg-red-50 flex items-start gap-3">
            <Ban className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
            <div className="text-xs text-red-900 space-y-1">
              <div className="font-mono font-semibold">
                ERR_CIRCUIT_BREAKER_OPEN — {selectedRail} {t ? "emission blocked" : "diblokir"}
              </div>
              <p>
                {t
                  ? "Fiat payout envelopes (BI-FAST / QRIS / USD) cannot be emitted while verified reserve coverage is below 10,000 bps (100.00%). Restore reserve coverage in Layer 4 to resume sandbox serialization."
                  : "Amplop pembayaran fiat (BI-FAST / QRIS / USD) tidak dapat diterbitkan selama cakupan cadangan di bawah 10.000 bps (100,00%). Pulihkan cadangan pada Lapisan 4 untuk melanjutkan."}
              </p>
            </div>
          </div>
        ) : (
          <div className="bg-slate-950 text-slate-100 p-5 overflow-x-auto">
            <pre className="font-mono text-xs leading-relaxed whitespace-pre">
              {railPayload.payload}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
