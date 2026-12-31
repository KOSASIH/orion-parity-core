import { useMemo, useState } from "react";
import { AlertTriangle, Download, Plus, ShieldCheck, Upload } from "lucide-react";
import {
  type CurrencyDisplay,
  formatBpsPercent,
  formatMicroIdr,
  formatMicroPi,
  formatMicroUsd,
  type LanguageCode,
  prettyJsonStringify,
  type ProvenanceClass,
} from "../../packages/shared/src/index.ts";
import { parseDecimalToMicroBigInt } from "../../packages/live-feed-adapter/src/index.ts";
import type { LiveFeedSnapshotV10 } from "../../packages/live-feed-adapter/src/index.ts";
import {
  evaluateMerchantCatalog,
  type MerchantCatalogItemInput,
  parseMerchantCatalogCsv,
} from "../../packages/merchant-catalog/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface Props {
  readonly language: LanguageCode;
  readonly currency: CurrencyDisplay;
  readonly auditorMode: boolean;
  readonly verifiedReservesUsdMicro: bigint;
  readonly circulatingCbLiabilitiesUsdMicro: bigint;
  readonly fxUsdIdr: bigint;
  readonly liveFeedSnapshot: LiveFeedSnapshotV10 | null;
  readonly items: ReadonlyArray<MerchantCatalogItemInput>;
  readonly onUpdateItems: (next: ReadonlyArray<MerchantCatalogItemInput>) => void;
  readonly onTestReserveCliff: () => void;
  readonly downloadLabel: string;
}

export function MerchantCatalogWorkbench({
  language,
  currency,
  auditorMode,
  verifiedReservesUsdMicro,
  circulatingCbLiabilitiesUsdMicro,
  fxUsdIdr,
  liveFeedSnapshot,
  items,
  onUpdateItems,
  onTestReserveCliff,
  downloadLabel,
}: Props) {
  const t = language === "EN";
  const [sku, setSku] = useState("SANDBOX-ID-004");
  const [title, setTitle] = useState("Digital Textbook License");
  const [unitPricePi, setUnitPricePi] = useState("0.000010");
  const [quantity, setQuantity] = useState("1");
  const [provenanceClass, setProvenanceClass] = useState<ProvenanceClass>("CB");
  const [csvText, setCsvText] = useState(
    "sku,title,unit_price_pi,quantity,provenance_class\nDEMO-01,Kuningan Honey 500g,0.000050,2,CB\nDEMO-02,External Market Accessory,0.250000,1,NCB"
  );
  const [feedback, setFeedback] = useState<{
    readonly ok: boolean;
    readonly text: string;
  } | null>(null);

  const liveSpotMicro =
    liveFeedSnapshot?.status === "LIVE_OK" && liveFeedSnapshot.marketPiUsdMicro
      ? BigInt(liveFeedSnapshot.marketPiUsdMicro)
      : null;

  const report = useMemo(
    () =>
      evaluateMerchantCatalog({
        items,
        verifiedReservesUsdMicro,
        circulatingCbLiabilitiesUsdMicro,
        fxUsdIdrWhole: fxUsdIdr,
        fxSourceLabel:
          liveFeedSnapshot?.fxSourceLabel === "LIVE_PUBLIC_API"
            ? "LIVE_PUBLIC_API"
            : "FALLBACK_DEFAULT_RATE",
        marketSpotUsdMicro: liveSpotMicro,
        marketSpotSourceLabel:
          liveSpotMicro !== null ? "LIVE_PUBLIC_API" : "UNAVAILABLE",
        sourceLabel: "SANDBOX_DETERMINISTIC",
      }),
    [
      items,
      verifiedReservesUsdMicro,
      circulatingCbLiabilitiesUsdMicro,
      fxUsdIdr,
      liveFeedSnapshot,
      liveSpotMicro,
    ]
  );

  const handleAddItem = () => {
    if (auditorMode) return;
    try {
      const micro = parseDecimalToMicroBigInt(unitPricePi);
      if (micro <= 0n) {
        setFeedback({ ok: false, text: "Unit price must be > 0." });
        return;
      }
      if (!/^[1-9][0-9]*$/.test(quantity.trim())) {
        setFeedback({ ok: false, text: "Quantity must be a positive integer." });
        return;
      }
      onUpdateItems([
        ...items,
        {
          sku: sku.trim() || `SKU-${String(items.length + 1)}`,
          title: title.trim() || "Catalog Item",
          unitPriceMicroPi: micro.toString(10),
          quantity: quantity.trim(),
          provenanceClass,
        },
      ]);
      setFeedback({
        ok: true,
        text: t
          ? `Added ${sku.trim()} (${micro.toString(10)} μPI × ${quantity.trim()}).`
          : `Ditambahkan ${sku.trim()} (${micro.toString(10)} μPI × ${quantity.trim()}).`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : "Invalid catalog item.",
      });
    }
  };

  const handleImportCsv = () => {
    if (auditorMode) return;
    try {
      const parsed = parseMerchantCatalogCsv(csvText);
      onUpdateItems(parsed);
      setFeedback({
        ok: true,
        text: t
          ? `Imported ${String(parsed.length)} items via pure BigInt CSV parser.`
          : `Diimpor ${String(parsed.length)} item melalui parser CSV BigInt murni.`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : "CSV parse failed.",
      });
    }
  };

  const handleDownload = () => {
    const blob = new Blob([prettyJsonStringify(report)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-merchant-catalog-12.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-4 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "CB Consensus Total" : "Total Konsensus CB"}
            </span>
            <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {formatMicroPi(BigInt(report.totalCbMicroPi), 6)}
          </div>
          <div className="font-mono tabular-nums text-xs text-slate-500 mt-0.5 truncate">
            {currency === "IDR"
              ? formatMicroIdr(BigInt(report.totalCbReferenceIdrMicro))
              : formatMicroUsd(BigInt(report.totalCbReferenceUsdMicro), 2)}
          </div>
        </div>

        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "NCB Market Total" : "Total Pasar NCB"}
            </span>
            <ProvenanceBadge label={report.marketSpotSourceLabel} />
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {formatMicroPi(BigInt(report.totalNcbMicroPi), 6)}
          </div>
          <div className="font-mono tabular-nums text-xs text-slate-500 mt-0.5">
            {report.totalNcbMarketUsdMicro === null
              ? "UNAVAILABLE"
              : currency === "IDR"
                ? formatMicroIdr(BigInt(report.totalNcbMarketIdrMicro ?? "0"))
                : formatMicroUsd(BigInt(report.totalNcbMarketUsdMicro), 2)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Reserve Gate" : "Gerbang Cadangan"}
          </div>
          <div
            className={`font-mono tabular-nums text-base font-semibold mt-1 ${
              report.fiatCheckoutAllowed ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {formatBpsPercent(BigInt(report.reserveCoverageBps))}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {report.circuitBreakerState}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "BI-FAST / QRIS Decoupled" : "BI-FAST / QRIS Terpisah"}
          </div>
          <div
            className={`font-mono text-xs font-semibold mt-2 ${
              report.fiatCheckoutAllowed ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {report.domesticRailStatus}
          </div>
          <div className="font-mono text-[11px] text-slate-500 mt-1">
            {report.checkoutBlockCode ?? "min 10,000 bps met"}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          {report.fiatCheckoutAllowed ? (
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-700" />
          )}
          <span>
            {t
              ? "1n μPI at PEG_USD_MICRO = 314,159n μUSD (pure integer BigInt)."
              : "1n μPI pada PEG_USD_MICRO = 314.159n μUSD (integer BigInt murni)."}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={auditorMode}
            onClick={onTestReserveCliff}
            className="px-3 py-1.5 border border-amber-200 bg-amber-50 text-amber-900 text-xs font-medium disabled:opacity-40"
          >
            {t ? "Simulate 9,999 bps Deficit" : "Simulasi Defisit 9.999 bps"}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="px-3 py-1.5 border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadLabel}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`border p-3 text-xs ${
            feedback.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">SKU</th>
              <th className="px-4 py-2.5 font-medium">{t ? "Item" : "Item"}</th>
              <th className="px-4 py-2.5 font-medium">{t ? "Class" : "Kelas"}</th>
              <th className="px-4 py-2.5 font-medium text-right">μPI × Qty</th>
              <th className="px-4 py-2.5 font-medium text-right">
                {t ? "CB Peg Ref" : "Ref Peg CB"}
              </th>
              <th className="px-4 py-2.5 font-medium text-right">
                {t ? "NCB Market" : "Pasar NCB"}
              </th>
              <th className="px-4 py-2.5 font-medium">{t ? "Quote Status" : "Status Kuotasi"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {report.lines.map((line) => (
              <tr key={line.sku}>
                <td className="px-4 py-2.5 font-mono text-slate-700">{line.sku}</td>
                <td className="px-4 py-2.5 text-slate-900">{line.title}</td>
                <td className="px-4 py-2.5 font-mono font-semibold text-slate-800">
                  {line.provenanceClass}
                </td>
                <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-700">
                  {line.unitPriceMicroPi} × {line.quantity}
                </td>
                <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-900">
                  {line.provenanceClass === "CB"
                    ? currency === "IDR"
                      ? formatMicroIdr(BigInt(line.cbReferenceIdrMicro))
                      : formatMicroUsd(BigInt(line.cbReferenceUsdMicro), 6)
                    : "—"}
                </td>
                <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-700">
                  {line.ncbMarketUsdMicro === null
                    ? "UNAVAILABLE"
                    : currency === "IDR"
                      ? formatMicroIdr(BigInt(line.ncbMarketIdrMicro ?? "0"))
                      : formatMicroUsd(BigInt(line.ncbMarketUsdMicro), 6)}
                </td>
                <td className="px-4 py-2.5 font-mono text-[11px]">
                  <span
                    className={
                      line.checkoutStatus === "ALLOWED_SANDBOX_QUOTE"
                        ? "text-emerald-700"
                        : line.checkoutStatus === "BLOCKED_RESERVE_DEFICIT"
                          ? "text-red-700"
                          : "text-amber-700"
                    }
                  >
                    {line.checkoutStatus}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Add Catalog Item (Decimal PI -> BigInt μPI)" : "Tambah Item Katalog (PI Desimal -> μPI BigInt)"}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-600">SKU</span>
              <input
                type="text"
                disabled={auditorMode}
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 font-mono disabled:bg-slate-50"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-600">{t ? "Title" : "Nama"}</span>
              <input
                type="text"
                disabled={auditorMode}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 disabled:bg-slate-50"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-600">{t ? "Unit Price (PI)" : "Harga Satuan (PI)"}</span>
              <input
                type="text"
                disabled={auditorMode}
                value={unitPricePi}
                onChange={(e) => setUnitPricePi(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 font-mono disabled:bg-slate-50"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-600">{t ? "Quantity" : "Kuantitas"}</span>
              <input
                type="text"
                inputMode="numeric"
                disabled={auditorMode}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 font-mono disabled:bg-slate-50"
              />
            </label>
          </div>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-600">{t ? "Provenance Class" : "Kelas Provenans"}</span>
            <select
              disabled={auditorMode}
              value={provenanceClass}
              onChange={(e) => setProvenanceClass(e.target.value as ProvenanceClass)}
              className="w-full px-2.5 py-1.5 border border-slate-200 bg-white font-mono disabled:bg-slate-50"
            >
              <option value="CB">CB (Internal Consensus)</option>
              <option value="NCB">NCB (Open Market / No Auto-Peg)</option>
            </select>
          </label>
          <button
            type="button"
            disabled={auditorMode}
            onClick={handleAddItem}
            className="px-3.5 py-2 bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-40 flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            {t ? "Add Item" : "Tambah Item"}
          </button>
        </div>

        <div className="border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Import Merchant Catalog CSV" : "Impor CSV Katalog Merchant"}
          </h3>
          <textarea
            rows={6}
            disabled={auditorMode}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full p-2.5 border border-slate-200 font-mono text-[11px] disabled:bg-slate-50"
          />
          <button
            type="button"
            disabled={auditorMode || !csvText.trim()}
            onClick={handleImportCsv}
            className="px-3.5 py-2 border border-slate-200 bg-white text-slate-900 text-xs font-medium hover:bg-slate-50 disabled:opacity-40 flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            {t ? "Parse & Replace Catalog" : "Urai & Ganti Katalog"}
          </button>
        </div>
      </div>
    </div>
  );
}
