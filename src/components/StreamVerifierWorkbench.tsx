import { useEffect, useState, type ChangeEvent } from "react";
import { AlertTriangle, CheckCircle2, Download, Play, ShieldAlert, Upload } from "lucide-react";
import {
  formatMicroPi,
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  buildSampleStreamNdjson,
  readableStreamToAsyncIterable,
  type StreamAuditReceiptV15,
  stringToChunkedAsyncIterable,
  verifyArchiveStream,
} from "../../packages/stream-verifier/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface Props {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly chunkBytes: number;
  readonly sourceKind: "NDJSON_LOG" | "CAPSULE_ARCHIVE" | "WAL_ARCHIVE";
  readonly onUpdateConfig: (
    chunkBytes: number,
    sourceKind: "NDJSON_LOG" | "CAPSULE_ARCHIVE" | "WAL_ARCHIVE"
  ) => void;
  readonly downloadLabel: string;
}

export function StreamVerifierWorkbench({
  language,
  auditorMode,
  chunkBytes,
  sourceKind,
  onUpdateConfig,
  downloadLabel,
}: Props) {
  const t = language === "EN";
  const [payloadText, setPayloadText] = useState<string>(() => buildSampleStreamNdjson());
  const [receipt, setReceipt] = useState<StreamAuditReceiptV15 | null>(null);
  const [running, setRunning] = useState(false);

  const runVerification = async (text: string, size: number, kind: typeof sourceKind) => {
    setRunning(true);
    try {
      const next = await verifyArchiveStream(
        stringToChunkedAsyncIterable(text, size),
        { sourceKind: kind }
      );
      setReceipt(next);
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    void runVerification(payloadText, chunkBytes, sourceKind);
  }, [chunkBytes, sourceKind]);

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRunning(true);
    try {
      const webStream = file.stream();
      const result = await verifyArchiveStream(
        readableStreamToAsyncIterable(webStream),
        { sourceKind }
      );
      setReceipt(result);
    } finally {
      setRunning(false);
      e.target.value = "";
    }
  };

  const loadTamperedLine = () => {
    const bad =
      buildSampleStreamNdjson() +
      JSON.stringify({
        seq: 5,
        epoch: 15,
        recordType: "ILLEGAL_PROMOTION",
        originClass: "NCB",
        targetClass: "CB",
        amountMicroPi: "100",
        aiDirectSigning: false,
      }) +
      "\n";
    setPayloadText(bad);
    void runVerification(bad, chunkBytes, sourceKind);
  };

  const handleDownload = () => {
    if (!receipt) return;
    const blob = new Blob([prettyJsonStringify(receipt)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-stream-audit-15.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-4 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Stream Verdict" : "Putusan Stream"}
            </span>
            <ProvenanceBadge label="USER_IMPORTED_FILE" />
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 ${
              receipt?.passed ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {running ? "STREAMING..." : receipt?.passed ? "PASS" : "ABORTED"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {receipt
              ? `${String(receipt.linesProcessed)} lines · ${String(receipt.chunksProcessed)} chunks`
              : "Idle"}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Running CB Net" : "Saldo Bersih CB"}
          </div>
          <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-1">
            {receipt ? formatMicroPi(BigInt(receipt.cbNetMicroPi), 6) : "0.000000 PI"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            max carry: {receipt ? String(receipt.maxCarryBufferBytes) : "0"} B
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Running NCB Net" : "Saldo Bersih NCB"}
          </div>
          <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-1">
            {receipt ? formatMicroPi(BigInt(receipt.ncbNetMicroPi), 6) : "0.000000 PI"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            tainted: {receipt ? String(receipt.taintedCount) : "0"}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Chain Digest Head" : "Head Digest Rantai"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {receipt?.finalChainDigestSha256 ?? "—"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            breaches: {receipt ? String(receipt.reserveBreachCount) : "0"}
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="space-y-1">
            <span className="text-slate-600">
              {t ? "Archive Format" : "Format Arsip"}
            </span>
            <select
              disabled={auditorMode}
              value={sourceKind}
              onChange={(e) =>
                onUpdateConfig(
                  chunkBytes,
                  e.target.value as "NDJSON_LOG" | "CAPSULE_ARCHIVE" | "WAL_ARCHIVE"
                )
              }
              className="w-full px-3 py-2 border border-slate-200 bg-white font-mono disabled:bg-slate-50"
            >
              <option value="CAPSULE_ARCHIVE">CAPSULE_ARCHIVE (op-capsule/14.0)</option>
              <option value="NDJSON_LOG">NDJSON_LOG</option>
              <option value="WAL_ARCHIVE">WAL_ARCHIVE</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-slate-600">
              {t ? "Chunk Split Size (bytes)" : "Ukuran Potongan (byte)"}
            </span>
            <select
              disabled={auditorMode}
              value={String(chunkBytes)}
              onChange={(e) =>
                onUpdateConfig(Number.parseInt(e.target.value, 10) || 37, sourceKind)
              }
              className="w-full px-3 py-2 border border-slate-200 bg-white font-mono disabled:bg-slate-50"
            >
              <option value="11">11 bytes (extreme split)</option>
              <option value="37">37 bytes (mid-line split)</option>
              <option value="128">128 bytes</option>
              <option value="4096">4096 bytes</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void runVerification(payloadText, chunkBytes, sourceKind)}
            className="px-3 py-1.5 border border-slate-900 bg-slate-900 text-white text-xs font-medium flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" />
            {t ? "Verify Stream" : "Verifikasi Stream"}
          </button>
          <button
            type="button"
            onClick={() => {
              const clean = buildSampleStreamNdjson();
              setPayloadText(clean);
              void runVerification(clean, chunkBytes, sourceKind);
            }}
            className="px-3 py-1.5 border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800"
          >
            {t ? "Reset Clean Sample" : "Muat Sampel Bersih"}
          </button>
          <button
            type="button"
            onClick={loadTamperedLine}
            className="px-3 py-1.5 border border-red-200 bg-red-50 text-red-900 text-xs font-medium flex items-center gap-1"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            {t ? "Inject Line-5 Promotion" : "Suntik Promosi Baris-5"}
          </button>
          <label className="px-3 py-1.5 border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            {t ? "Stream Local File" : "Alirkan File Lokal"}
            <input
              type="file"
              accept=".ndjson,.jsonl,.json,.txt"
              onChange={(e) => void handleFileUpload(e)}
              className="hidden"
            />
          </label>
          <button
            type="button"
            disabled={!receipt}
            onClick={handleDownload}
            className="ml-auto px-3 py-1.5 border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadLabel}
          </button>
        </div>

        <textarea
          rows={7}
          value={payloadText}
          onChange={(e) => setPayloadText(e.target.value)}
          className="w-full p-3 border border-slate-200 font-mono text-[11px]"
          aria-label="NDJSON stream archive payload"
        />
      </div>

      {receipt &&
        (receipt.passed ? (
          <div className="border border-emerald-200 bg-white p-4 text-xs text-emerald-900 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
            <div className="font-mono break-all">
              op-stream-audit/15.0 verified · digest={receipt.contentDigestSha256}
            </div>
          </div>
        ) : (
          <div className="border border-red-200 bg-red-50 p-4 text-xs text-red-900 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-mono font-semibold">
                {receipt.fault?.code} · line {String(receipt.fault?.lineNumber)} · chunk{" "}
                {String(receipt.fault?.chunkIndex)}
              </div>
              <div className="mt-0.5">{receipt.fault?.reason}</div>
            </div>
          </div>
        ))}
    </div>
  );
}
