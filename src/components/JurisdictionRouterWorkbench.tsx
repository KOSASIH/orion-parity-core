import { useMemo, useState } from "react";
import { AlertTriangle, Check, Copy, ShieldCheck } from "lucide-react";
import {
  type CircuitBreakerState,
  type CurrencyDisplay,
  type DiodeState,
  formatMicroIdr,
  formatMicroUsd,
  type LanguageCode,
  type ProvenanceClass,
} from "../../packages/shared/src/index.ts";
import {
  type JurisdictionCode,
  type JurisdictionRouteFormat,
  routeJurisdictionSettlement,
} from "../../packages/jurisdiction-router/src/index.ts";

interface JurisdictionRouterWorkbenchProps {
  readonly language: LanguageCode;
  readonly currency: CurrencyDisplay;
  readonly auditorMode: boolean;
  readonly epoch: number;
  readonly amountMicroPi: bigint;
  readonly pegUsdMicro: bigint;
  readonly fxUsdIdr: bigint;
  readonly provenanceClass: ProvenanceClass;
  readonly diodeState: DiodeState;
  readonly reserveCoverageBps: bigint;
  readonly circuitBreakerState: CircuitBreakerState;
  readonly zkLineageRoot: string;
  readonly selectedJurisdiction: JurisdictionCode;
  readonly selectedRoute: JurisdictionRouteFormat;
  readonly onSelectJurisdiction: (j: JurisdictionCode) => void;
  readonly onSelectRoute: (r: JurisdictionRouteFormat) => void;
  readonly copyLabel: string;
  readonly copiedLabel: string;
}

const JURISDICTIONS: ReadonlyArray<JurisdictionCode> = [
  "GLOBAL_ISO",
  "SG_CUSTODY",
  "ID_DOMESTIC",
];

const ROUTES: ReadonlyArray<JurisdictionRouteFormat> = [
  "ISO20022_PACS_008",
  "ISO20022_CAMT_053",
  "ISO20022_CAMT_054",
  "EXCHANGE_PROVENANCE_WEBHOOK",
  "BI_FAST_SANDBOX",
  "QRIS_SANDBOX",
];

export function JurisdictionRouterWorkbench({
  language,
  currency,
  auditorMode,
  epoch,
  amountMicroPi,
  pegUsdMicro,
  fxUsdIdr,
  provenanceClass,
  diodeState,
  reserveCoverageBps,
  circuitBreakerState,
  zkLineageRoot,
  selectedJurisdiction,
  selectedRoute,
  onSelectJurisdiction,
  onSelectRoute,
  copyLabel,
  copiedLabel,
}: JurisdictionRouterWorkbenchProps) {
  const t = language === "EN";

  const [conflateRails, setConflateRails] = useState(false);
  const [copied, setCopied] = useState(false);

  const result = useMemo(
    () =>
      routeJurisdictionSettlement({
        batchId: `ORION-JUR-${String(epoch).padStart(3, "0")}`,
        epoch,
        timestampIso: "2026-12-31T02:45:00.000Z",
        jurisdiction: selectedJurisdiction,
        routeFormat: selectedRoute,
        provenanceClass,
        diodeState,
        amountMicroPi,
        pegUsdMicro,
        fxUsdIdr,
        reserveCoverageBps,
        circuitBreakerState,
        zkLineageRoot,
        debtorRef: "VENUE-MERCHANT-HUB",
        creditorRef: "VENUE-CUSTODIAN-01",
        railSeparated: !conflateRails,
        cryptoValuationConflatedWithFiat: conflateRails,
      }),
    [
      amountMicroPi,
      circuitBreakerState,
      conflateRails,
      diodeState,
      epoch,
      fxUsdIdr,
      pegUsdMicro,
      provenanceClass,
      reserveCoverageBps,
      selectedJurisdiction,
      selectedRoute,
      zkLineageRoot,
    ]
  );

  const handleCopy = () => {
    if (!result.ok || !result.envelope) return;
    navigator.clipboard.writeText(result.envelope.payload).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 border border-slate-200 bg-white p-5 space-y-4">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "Target Jurisdiction" : "Yurisdiksi Tujuan"}
            </h3>
            <div className="grid grid-cols-1 gap-1.5">
              {JURISDICTIONS.map((jur) => (
                <button
                  key={jur}
                  type="button"
                  disabled={auditorMode}
                  onClick={() => onSelectJurisdiction(jur)}
                  className={`w-full text-left px-3 py-2 border text-xs font-mono transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                    selectedJurisdiction === jur
                      ? "border-blue-900 bg-blue-50 text-blue-950 font-semibold"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {jur}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "Settlement Rail Format" : "Format Rel Penyelesaian"}
            </h3>
            <div className="grid grid-cols-1 gap-1.5">
              {ROUTES.map((rt) => (
                <button
                  key={rt}
                  type="button"
                  disabled={auditorMode}
                  onClick={() => onSelectRoute(rt)}
                  className={`w-full text-left px-3 py-2 border text-xs font-mono transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                    selectedRoute === rt
                      ? "border-blue-900 bg-blue-50 text-blue-950 font-semibold"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {rt}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-2">
            <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={conflateRails}
                onChange={(e) => setConflateRails(e.target.checked)}
              />
              <span>
                {t
                  ? "Simulate conflated crypto/fiat payload (ERR_JURISDICTION_RAIL_MIX)"
                  : "Simulasikan pencampuran kripto/fiat (ERR_JURISDICTION_RAIL_MIX)"}
              </span>
            </label>
          </div>
        </div>

        <div className="xl:col-span-8 space-y-4">
          {!result.ok || !result.envelope ? (
            <div className="border border-red-200 bg-red-50 p-5 space-y-2 text-xs font-mono text-red-900">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                <span>[{result.error?.code ?? "ROUTE_REJECTED"}]</span>
              </div>
              <p className="leading-relaxed">{result.error?.message}</p>
            </div>
          ) : (
            <>
              <div className="border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 text-xs">
                  <div className="flex items-center gap-2 font-mono font-semibold text-emerald-700">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>
                      DISPATCH READY · {result.envelope.routeFormat} ({result.envelope.jurisdiction})
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {currency === "IDR"
                      ? formatMicroIdr(BigInt(result.envelope.valuationIdrMicro))
                      : formatMicroUsd(BigInt(result.envelope.valuationUsdMicro), 2)}{" "}
                    · Digest: {result.envelope.envelopeDigestSha256.slice(0, 20)}...
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="px-3 py-1.5 border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      {copiedLabel}
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      {copyLabel}
                    </>
                  )}
                </button>
              </div>

              <div className="border border-slate-200 bg-white p-4 text-xs text-slate-600 space-y-1">
                <div className="font-medium text-slate-900">
                  {t ? "Regulatory Separation Notice" : "Catatan Pemisahan Regulasi"}
                </div>
                <p>{result.envelope.policy.regulatorySeparationNote}</p>
                <p className="text-[11px] text-slate-500">
                  {result.envelope.policy.externalParityDisclaimer}
                </p>
              </div>

              <div className="border border-slate-200 bg-slate-900 text-slate-100 overflow-hidden">
                <div className="px-4 py-2 border-b border-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-400">
                  <span>{result.envelope.contentType}</span>
                  <span>railSeparated={String(result.envelope.railSeparated)}</span>
                </div>
                <pre className="p-4 text-[11px] font-mono overflow-x-auto leading-relaxed max-h-[460px]">
                  {result.envelope.payload}
                </pre>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
