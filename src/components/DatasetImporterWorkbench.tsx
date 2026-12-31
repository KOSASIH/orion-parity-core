import { type ChangeEvent, type DragEvent, useMemo, useState } from "react";
import { CheckCircle2, FileUp, Upload } from "lucide-react";
import {
  formatMicroPi,
  type LanguageCode,
} from "../../packages/shared/src/index.ts";
import {
  createSampleDatasetCsv,
  createSampleDatasetJson,
  type ImportedDatasetReport,
  parseAndValidateDataset,
} from "../../packages/dataset-importer/src/index.ts";
import { computeBookTrialBalance } from "../../packages/dual-ledger/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface DatasetImporterWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly epoch: number;
  readonly committedDatasets: ReadonlyArray<ImportedDatasetReport>;
  readonly onCommitDataset: (report: ImportedDatasetReport) => void;
}

export function DatasetImporterWorkbench({
  language,
  auditorMode,
  epoch,
  committedDatasets,
  onCommitDataset,
}: DatasetImporterWorkbenchProps) {
  const t = language === "EN";
  const [rawText, setRawText] = useState<string>(() => createSampleDatasetCsv());
  const [fileName, setFileName] = useState<string>("sample-import.csv");
  const [committedNotice, setCommittedNotice] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const preview = useMemo(() => {
    try {
      const report = parseAndValidateDataset(rawText, "AUTO", {
        epoch,
        fileName,
      });
      return { ok: true as const, report };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : "Unable to parse dataset.",
      };
    }
  }, [epoch, fileName, rawText]);

  const handleFileObject = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      setFileName(file.name);
      setRawText(content);
      setCommittedNotice(null);
    };
    reader.readAsText(file);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFileObject(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileObject(file);
  };

  const handleCommit = () => {
    if (auditorMode || !preview.ok || preview.report.acceptedCount === 0) return;
    onCommitDataset(preview.report);
    setCommittedNotice(
      `${preview.report.sourceFileName} committed (${preview.report.acceptedCount} rows, digest ${preview.report.reportDigestSha256.slice(0, 12)}...)`
    );
  };

  const cbBal = preview.ok
    ? computeBookTrialBalance(preview.report.ledger, "CB")
    : null;
  const ncbBal = preview.ok
    ? computeBookTrialBalance(preview.report.ledger, "NCB")
    : null;

  return (
    <div className="space-y-6">
      <div className="border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-semibold text-slate-900">
              {t
                ? "CSV / JSON Transaction Log Importer"
                : "Pengimpor Log Transaksi CSV / JSON"}
            </h2>
            <ProvenanceBadge label="USER_IMPORTED_FILE" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setFileName("sample-import.csv");
                setRawText(createSampleDatasetCsv());
                setCommittedNotice(null);
              }}
              className="px-2.5 py-1 border border-slate-200 bg-slate-50 text-xs text-slate-700 hover:bg-slate-100"
            >
              {t ? "Load Sample CSV" : "Muat Contoh CSV"}
            </button>
            <button
              type="button"
              onClick={() => {
                setFileName("sample-import.json");
                setRawText(createSampleDatasetJson());
                setCommittedNotice(null);
              }}
              className="px-2.5 py-1 border border-slate-200 bg-slate-50 text-xs text-slate-700 hover:bg-slate-100"
            >
              {t ? "Load Sample JSON" : "Muat Contoh JSON"}
            </button>
            <label className="px-2.5 py-1 border border-slate-200 bg-white text-xs text-slate-700 hover:bg-slate-50 cursor-pointer flex items-center gap-1.5">
              <FileUp className="w-3.5 h-3.5" />
              <span>{t ? "Choose File" : "Pilih Berkas"}</span>
              <input
                type="file"
                accept=".csv,.json,.txt"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          className={`border border-dashed p-3 transition-colors ${
            dragOver
              ? "border-blue-500 bg-blue-50"
              : "border-slate-300 bg-slate-50"
          }`}
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500 mb-2">
            <span className="font-mono flex items-center gap-1.5">
              <Upload className="w-3 h-3" />
              {fileName}
            </span>
            <span>
              {t
                ? "Drop CSV/JSON file here or edit directly below"
                : "Seret berkas CSV/JSON ke sini atau sunting langsung di bawah"}
            </span>
          </div>
          <textarea
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              setCommittedNotice(null);
            }}
            rows={7}
            spellCheck={false}
            className="w-full p-2.5 border border-slate-200 bg-white font-mono text-[11px] text-slate-800 focus:outline-none focus:border-slate-400"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] font-mono text-slate-500">
            {committedDatasets.length}{" "}
            {t
              ? "dataset(s) committed in localStorage (orion-parity-state-v10)"
              : "dataset tersimpan di localStorage (orion-parity-state-v10)"}
          </div>
          <button
            type="button"
            disabled={
              auditorMode || !preview.ok || preview.report.acceptedCount === 0
            }
            onClick={handleCommit}
            className="px-3.5 py-1.5 bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {t
              ? "Commit Balanced Entries to State"
              : "Simpan Jurnal Seimbang ke Status"}
          </button>
        </div>

        {committedNotice && (
          <div className="p-2.5 border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 font-mono flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{committedNotice}</span>
          </div>
        )}
      </div>

      {!preview.ok ? (
        <div className="p-4 border border-red-200 bg-red-50 text-xs font-mono text-red-800">
          {preview.error}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200 text-xs">
            <div className="p-3.5">
              <div className="text-[11px] text-slate-500">
                {t ? "Accepted / Rejected" : "Diterima / Ditolak"}
              </div>
              <div className="font-mono tabular-nums font-semibold text-slate-900 mt-1">
                {preview.report.acceptedCount} / {preview.report.rejectedCount}
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                Format: {preview.report.format}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-slate-500">CB Book Total</div>
              <div className="font-mono tabular-nums font-semibold text-emerald-700 mt-1">
                {formatMicroPi(BigInt(preview.report.cbTotalMicroPi), 6)}
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                balanced={String(cbBal?.balanced ?? false)}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-slate-500">NCB Book Total</div>
              <div className="font-mono tabular-nums font-semibold text-amber-700 mt-1">
                {formatMicroPi(BigInt(preview.report.ncbTotalMicroPi), 6)}
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                balanced={String(ncbBal?.balanced ?? false)} · taint={preview.report.taintedDowngradeCount}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-slate-500">Arbitrage Guard</div>
              <div className="font-mono font-semibold text-slate-900 mt-1">
                {preview.report.arbitrageReport.verdict}
              </div>
              <div className="font-mono text-[11px] text-slate-500 truncate">
                root={preview.report.zkLineageRootSha256.slice(0, 12)}...
              </div>
            </div>
          </div>

          {preview.report.errors.length > 0 && (
            <div className="border border-red-200 bg-red-50 p-4 space-y-1.5">
              <div className="text-xs font-semibold text-red-900">
                {t ? "Row-Level Diagnostics" : "Diagnostik Kesalahan Baris"}
              </div>
              {preview.report.errors.map((err) => (
                <div
                  key={`${err.rowIndex}-${err.code}`}
                  className="font-mono text-[11px] text-red-800"
                >
                  Row {err.rowIndex} [{err.code}]: {err.message}
                </div>
              ))}
            </div>
          )}

          <div className="border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">txId</th>
                  <th className="px-3 py-2 font-medium">From → To</th>
                  <th className="px-3 py-2 font-medium">Hop</th>
                  <th className="px-3 py-2 font-medium">Class</th>
                  <th className="px-3 py-2 font-medium">Diode State</th>
                  <th className="px-3 py-2 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                {preview.report.acceptedRows.map((row) => (
                  <tr key={`${row.rowIndex}-${row.txId}`} className="hover:bg-slate-50">
                    <td className="px-3 py-2 text-slate-900">{row.txId}</td>
                    <td className="px-3 py-2 text-slate-600">
                      {row.fromParty} → {row.toParty}
                    </td>
                    <td className="px-3 py-2 text-slate-600">{row.hopType}</td>
                    <td className="px-3 py-2">
                      <span
                        className={
                          row.classifiedBook === "CB"
                            ? "text-emerald-700 font-semibold"
                            : "text-amber-700 font-semibold"
                        }
                      >
                        {row.requestedClass} → {row.classifiedBook}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-600">{row.diodeState}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-900">
                      {formatMicroPi(BigInt(row.amountMicroPi), 6)}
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
