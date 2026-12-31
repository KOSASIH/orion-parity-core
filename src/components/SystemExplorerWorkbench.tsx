import { useMemo, useState } from "react";
import { Download, Search } from "lucide-react";
import {
  AI_DIRECT_SIGNING,
  formatMicroPi,
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import type { LiveFeedSnapshotV10 } from "../../packages/live-feed-adapter/src/index.ts";
import type { ImportedDatasetReport } from "../../packages/dataset-importer/src/index.ts";
import { runSelfHealingSupervisor } from "../../packages/self-healer/src/index.ts";
import {
  buildUnifiedExportBundleV10,
  type ExplorerEntry,
  exportRecordsToCsv,
} from "../../packages/app-runtime/src/index.ts";
import { COPY } from "../i18n.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface SystemExplorerWorkbenchProps {
  readonly language: LanguageCode;
  readonly epoch: number;
  readonly liveFeedSnapshot: LiveFeedSnapshotV10 | null;
  readonly importedDatasets: ReadonlyArray<ImportedDatasetReport>;
  readonly healerSignals: {
    readonly walFault: boolean;
    readonly reserveDrop: boolean;
    readonly federationFork: boolean;
    readonly bftEquivocation: boolean;
    readonly arbitrageCycle: boolean;
  };
  readonly onSelectTab: (tabIndex: number) => void;
}

export function SystemExplorerWorkbench({
  language,
  epoch,
  liveFeedSnapshot,
  importedDatasets,
  healerSignals,
  onSelectTab,
}: SystemExplorerWorkbenchProps) {
  const t = language === "EN";
  const copy = COPY[language];
  const [query, setQuery] = useState("");
  const [filterProv, setFilterProv] = useState<
    "ALL" | "LIVE_PUBLIC_API" | "USER_IMPORTED_FILE" | "SANDBOX_DETERMINISTIC"
  >("ALL");

  const allEntries = useMemo<ReadonlyArray<ExplorerEntry>>(() => {
    const entries: ExplorerEntry[] = [];

    if (liveFeedSnapshot) {
      entries.push({
        id: "LIVE-SNAPSHOT-ACTIVE",
        category: "LIVE_FEED",
        provenanceLabel: "LIVE_PUBLIC_API",
        title: `op-live-feed/10.0 (${liveFeedSnapshot.status})`,
        detail: `${liveFeedSnapshot.sourceUrl} · ${liveFeedSnapshot.fetchedAtIso}`,
        digestSha256: liveFeedSnapshot.contentDigestSha256,
        tabIndex: 30,
      });
    }

    importedDatasets.forEach((ds) => {
      ds.acceptedRows.forEach((row) => {
        entries.push({
          id: `${ds.sourceFileName}:${row.txId}`,
          category: "IMPORTED_TX",
          provenanceLabel: "USER_IMPORTED_FILE",
          title: `${row.txId} (${row.classifiedBook} / ${row.diodeState})`,
          detail: `${row.fromParty} -> ${row.toParty} · ${formatMicroPi(BigInt(row.amountMicroPi), 6)}`,
          digestSha256: ds.reportDigestSha256,
          tabIndex: 31,
        });
      });
    });

    const healer = runSelfHealingSupervisor({
      epoch,
      injectWalChecksumFault: healerSignals.walFault,
      reserveCoverageBps: healerSignals.reserveDrop ? 9_999n : 10_500n,
      injectFederationFork: healerSignals.federationFork,
      injectBftEquivocation: healerSignals.bftEquivocation,
      injectArbitrageCycle: healerSignals.arbitrageCycle,
    });
    healer.registry.forEach((q) => {
      entries.push({
        id: q.incidentId,
        category: "QUARANTINE",
        provenanceLabel: "SANDBOX_DETERMINISTIC",
        title: `${q.faultCode} (${q.laneId})`,
        detail: `${q.actionTaken} · exposure=${q.exposureMicroPi} μPI`,
        digestSha256: q.recordSha256,
        tabIndex: 28,
      });
    });

    copy.navSections.forEach((label, idx) => {
      entries.push({
        id: `VIEW-${String(idx + 1).padStart(2, "0")}`,
        category: "ARTIFACT",
        provenanceLabel:
          idx === 30
            ? "LIVE_PUBLIC_API"
            : idx === 31
              ? "USER_IMPORTED_FILE"
              : "SANDBOX_DETERMINISTIC",
        title: copy.layerTitles[idx] ?? label,
        detail: copy.layerDescs[idx] ?? "",
        digestSha256: "interactive-module",
        tabIndex: idx,
      });
    });

    return entries;
  }, [copy.layerDescs, copy.layerTitles, copy.navSections, epoch, healerSignals, importedDatasets, liveFeedSnapshot]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allEntries.filter((entry) => {
      if (filterProv !== "ALL" && entry.provenanceLabel !== filterProv) {
        return false;
      }
      if (!q) return true;
      return (
        entry.id.toLowerCase().includes(q) ||
        entry.title.toLowerCase().includes(q) ||
        entry.detail.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q)
      );
    });
  }, [allEntries, filterProv, query]);

  const handleExportJson = () => {
    const bundle = buildUnifiedExportBundleV10({
      epoch,
      liveFeedSnapshot,
      importedDatasets,
      explorerEntries: filtered,
    });
    const blob = new Blob([prettyJsonStringify(bundle)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "orion-unified-export-v10.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const csv = exportRecordsToCsv(
      ["id", "category", "provenanceLabel", "title", "detail", "digestSha256"],
      filtered.map((e) => [
        e.id,
        e.category,
        e.provenanceLabel,
        e.title,
        e.detail,
        e.digestSha256,
      ])
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "orion-unified-explorer-v10.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                t
                  ? "Search imported tx, live feed, quarantine, or views..."
                  : "Cari transaksi impor, feed langsung, karantina, atau modul..."
              }
              className="w-full pl-8 pr-3 py-1.5 border border-slate-200 text-xs text-slate-900 bg-slate-50 focus:outline-none focus:border-slate-400"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="px-3 py-1.5 bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              {t ? "Export JSON Bundle" : "Ekspor Bundel JSON"}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-1.5 border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              {t ? "Export Safe CSV" : "Ekspor CSV Aman"}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="inline-flex flex-wrap border border-slate-200 bg-slate-50 p-0.5">
            {(
              [
                "ALL",
                "LIVE_PUBLIC_API",
                "USER_IMPORTED_FILE",
                "SANDBOX_DETERMINISTIC",
              ] as const
            ).map((label) => (
              <button
                key={label}
                type="button"
                onClick={() => setFilterProv(label)}
                className={`px-2 py-1 text-[11px] font-mono ${
                  filterProv === label
                    ? "bg-white text-slate-900 font-semibold"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="font-mono text-[11px] text-slate-500">
            {filtered.length} / {allEntries.length} items · aiDirectSigning=
            {String(AI_DIRECT_SIGNING)}
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
            <tr>
              <th className="px-3 py-2 font-medium">ID</th>
              <th className="px-3 py-2 font-medium">Provenance</th>
              <th className="px-3 py-2 font-medium">Title</th>
              <th className="px-3 py-2 font-medium">Detail</th>
              <th className="px-3 py-2 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((entry) => (
              <tr key={entry.id} className="hover:bg-slate-50">
                <td className="px-3 py-2 font-mono text-[11px] text-slate-900 whitespace-nowrap">
                  {entry.id}
                </td>
                <td className="px-3 py-2">
                  <ProvenanceBadge label={entry.provenanceLabel} />
                </td>
                <td className="px-3 py-2 font-medium text-slate-900">
                  {entry.title}
                </td>
                <td className="px-3 py-2 text-[11px] text-slate-500 max-w-md truncate">
                  {entry.detail}
                </td>
                <td className="px-3 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => onSelectTab(entry.tabIndex)}
                    className="px-2 py-1 border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                  >
                    {t ? "Open" : "Buka"}
                  </button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-8 text-center text-xs text-slate-500"
                >
                  {t
                    ? "No matching entries found."
                    : "Tidak ada entri yang cocok."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
