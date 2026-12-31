import { useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import {
  formatMicroIdr,
  formatMicroUsd,
  type LanguageCode,
  PEG_USD_MICRO,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  DEFAULT_COINGECKO_PI_URL,
  DEFAULT_FX_USD_IDR_URL,
  fetchPublicMarketSnapshot,
  type LiveFeedSnapshotV10,
  verifyLiveFeedSnapshotDigest,
} from "../../packages/live-feed-adapter/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface LiveFeedWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly snapshot: LiveFeedSnapshotV10 | null;
  readonly fxRatePreference: "LIVE_PUBLIC_API" | "FALLBACK_DEFAULT_RATE";
  readonly onSaveSnapshot: (next: LiveFeedSnapshotV10) => void;
  readonly onSelectFxPreference: (
    pref: "LIVE_PUBLIC_API" | "FALLBACK_DEFAULT_RATE"
  ) => void;
  readonly downloadLabel: string;
}

export function LiveFeedWorkbench({
  language,
  auditorMode,
  snapshot,
  fxRatePreference,
  onSaveSnapshot,
  onSelectFxPreference,
  downloadLabel,
}: LiveFeedWorkbenchProps) {
  const t = language === "EN";
  const [spotUrl, setSpotUrl] = useState<string>(DEFAULT_COINGECKO_PI_URL);
  const [fxUrl, setFxUrl] = useState<string>(DEFAULT_FX_USD_IDR_URL);
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleFetch = async () => {
    if (auditorMode) return;
    setLoading(true);
    setLocalError(null);
    try {
      const next = await fetchPublicMarketSnapshot({
        spotUrl,
        fxUrl,
        timeoutMs: 8_000,
      });
      onSaveSnapshot(next);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : "Unexpected fetch configuration error."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleExportJson = () => {
    if (!snapshot) return;
    const blob = new Blob([prettyJsonStringify(snapshot)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-live-feed-10.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const digestValid = snapshot ? verifyLiveFeedSnapshotDigest(snapshot) : false;
  const liveFxAvailable =
    snapshot !== null && snapshot.fxSourceLabel === "LIVE_PUBLIC_API";

  return (
    <div className="space-y-6">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Open-Market PI Spot (USD)" : "Harga Pasar PI (USD)"}
            </span>
            <ProvenanceBadge
              label={
                snapshot?.status === "LIVE_OK"
                  ? "LIVE_PUBLIC_API"
                  : snapshot?.status === "FETCH_ERROR"
                    ? "UNAVAILABLE"
                    : "LIVE_PUBLIC_API"
              }
            />
          </div>
          {snapshot?.status === "LIVE_OK" && snapshot.marketPiUsdMicro ? (
            <>
              <div className="font-mono tabular-nums text-base font-semibold text-slate-900">
                {formatMicroUsd(BigInt(snapshot.marketPiUsdMicro), 6)}
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                raw={snapshot.marketPiUsdRaw} · {snapshot.marketPiUsdMicro} μUSD
              </div>
            </>
          ) : snapshot?.status === "FETCH_ERROR" ? (
            <>
              <div className="font-mono text-base font-semibold text-red-700">
                UNAVAILABLE
              </div>
              <div className="text-[11px] text-red-600 break-words">
                {snapshot.errorMessage ?? "Network/CORS fetch failed"}
              </div>
            </>
          ) : (
            <>
              <div className="font-mono text-base font-semibold text-slate-500">
                UNAVAILABLE
              </div>
              <div className="text-[11px] text-slate-500">
                {t
                  ? "Not fetched yet. No synthetic prices fabricated."
                  : "Belum diambil. Tidak ada harga tiruan."}
              </div>
            </>
          )}
        </div>

        <div className="p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Reference USD / IDR Rate" : "Kurs Referensi USD / IDR"}
            </span>
            <ProvenanceBadge
              label={
                snapshot?.fxSourceLabel === "LIVE_PUBLIC_API"
                  ? "LIVE_PUBLIC_API"
                  : "FALLBACK_DEFAULT_RATE"
              }
            />
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900">
            1 USD = Rp{snapshot?.fxUsdIdrWhole ?? "16000"}
          </div>
          <div className="font-mono text-[11px] text-slate-500">
            {snapshot?.status === "LIVE_OK" && snapshot.marketPiIdrMicro
              ? `1 PI ≈ ${formatMicroIdr(BigInt(snapshot.marketPiIdrMicro), 0)}`
              : t
                ? "Fallback rate explicit: 16,000 IDR"
                : "Kurs cadangan eksplisit: 16.000 IDR"}
          </div>
        </div>

        <div className="p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Exact Spread vs PEG_USD_MICRO" : "Selisih Eksak vs PEG_USD_MICRO"}
            </span>
            <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
          </div>
          {snapshot?.status === "LIVE_OK" && snapshot.spreadVsPegUsdMicro ? (
            <>
              <div className="font-mono tabular-nums text-base font-semibold text-slate-900">
                {formatMicroUsd(BigInt(snapshot.spreadVsPegUsdMicro), 2)}
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                {snapshot.spreadVsPegBps} bps · PEG={formatMicroUsd(PEG_USD_MICRO, 2)}
              </div>
            </>
          ) : (
            <>
              <div className="font-mono text-base font-semibold text-slate-500">
                UNAVAILABLE
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                PEG={formatMicroUsd(PEG_USD_MICRO, 2)}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {t
                ? "Read-Only Public Market Endpoints"
                : "Endpoint Pasar Publik Baca-Saja"}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t
                ? "Direct browser HTTP GET using pure-string decimal-to-BigInt parsing. Failed or CORS-blocked requests render UNAVAILABLE honestly."
                : "HTTP GET langsung di peramban dengan penguraian desimal string murni ke BigInt. Gagal atau terblokir CORS akan ditampilkan UNAVAILABLE secara jujur."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={auditorMode || loading}
              onClick={() => void handleFetch()}
              className="px-3 py-1.5 bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              {loading
                ? t
                  ? "Fetching..."
                  : "Mengambil..."
                : t
                  ? "Fetch Live Feed"
                  : "Ambil Feed Publik"}
            </button>
            <button
              type="button"
              disabled={!snapshot}
              onClick={handleExportJson}
              className="px-3 py-1.5 border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {downloadLabel}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600">
              {t ? "Spot Price URL (pi-network)" : "URL Harga Spot (pi-network)"}
            </span>
            <input
              type="url"
              value={spotUrl}
              disabled={auditorMode}
              onChange={(e) => setSpotUrl(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-200 text-xs font-mono text-slate-800 bg-slate-50 disabled:opacity-60"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600">
              {t ? "Reference FX URL (USD/IDR)" : "URL Kurs Referensi (USD/IDR)"}
            </span>
            <input
              type="url"
              value={fxUrl}
              disabled={auditorMode}
              onChange={(e) => setFxUrl(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-200 text-xs font-mono text-slate-800 bg-slate-50 disabled:opacity-60"
            />
          </label>
        </div>

        {localError && (
          <div className="p-3 border border-red-200 bg-red-50 text-xs text-red-800 font-mono">
            {localError}
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="text-slate-600">
            {t ? "Global IDR display FX source:" : "Sumber kurs tampilan IDR global:"}
          </div>
          <div className="inline-flex border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              disabled={auditorMode}
              onClick={() => onSelectFxPreference("FALLBACK_DEFAULT_RATE")}
              className={`px-2.5 py-1 text-[11px] font-mono ${
                fxRatePreference === "FALLBACK_DEFAULT_RATE"
                  ? "bg-white text-slate-900 font-semibold"
                  : "text-slate-500"
              }`}
            >
              FALLBACK_DEFAULT_RATE (16,000)
            </button>
            <button
              type="button"
              disabled={auditorMode || !liveFxAvailable}
              onClick={() => onSelectFxPreference("LIVE_PUBLIC_API")}
              className={`px-2.5 py-1 text-[11px] font-mono disabled:opacity-40 disabled:cursor-not-allowed ${
                fxRatePreference === "LIVE_PUBLIC_API"
                  ? "bg-white text-emerald-800 font-semibold"
                  : "text-slate-500"
              }`}
            >
              LIVE_PUBLIC_API
            </button>
          </div>
        </div>
      </div>

      {/* Snapshot Metadata & Digest */}
      {snapshot && (
        <div className="border border-slate-200 bg-white divide-y divide-slate-100 text-xs">
          <div className="px-4 py-2.5 bg-slate-50 flex items-center justify-between">
            <span className="font-semibold text-slate-800">
              op-live-feed/10.0 Verification Metadata
            </span>
            <span
              className={`font-mono font-medium ${
                digestValid ? "text-emerald-700" : "text-red-700"
              }`}
            >
              digestValid={String(digestValid)} · aiDirectSigning={String(snapshot.aiDirectSigning)}
            </span>
          </div>
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3 font-mono text-[11px]">
            <div>
              <div className="text-slate-400">sourceUrl</div>
              <div className="text-slate-800 break-all">{snapshot.sourceUrl}</div>
            </div>
            <div>
              <div className="text-slate-400">fetchedAtIso</div>
              <div className="text-slate-800">{snapshot.fetchedAtIso}</div>
            </div>
            <div>
              <div className="text-slate-400">rawBodySha256</div>
              <div className="text-slate-800 break-all">{snapshot.rawBodySha256}</div>
            </div>
            <div>
              <div className="text-slate-400">contentDigestSha256</div>
              <div className="text-slate-800 break-all">
                {snapshot.contentDigestSha256}
              </div>
            </div>
          </div>
          {snapshot.fxErrorMessage && (
            <div className="px-4 py-2.5 bg-amber-50 text-amber-900 font-mono text-[11px]">
              FX fallback engaged ({snapshot.fxSourceLabel}): {snapshot.fxErrorMessage}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
