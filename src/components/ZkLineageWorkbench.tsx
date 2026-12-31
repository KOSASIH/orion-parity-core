import { useMemo, useState } from "react";
import { ShieldAlert, ShieldCheck, Plus } from "lucide-react";
import {
  formatMicroPi,
  type LanguageCode,
  parseDecimalToMicro,
  type ProvenanceClass,
} from "../../packages/shared/src/index.ts";
import {
  generateLineageProof,
  type LineageMerkleTree,
  verifyLineageProof,
} from "../../packages/zk-lineage/src/index.ts";
import type { StoredLineageEvent } from "../state.ts";

interface ZkLineageWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly tree: LineageMerkleTree;
  readonly events: ReadonlyArray<StoredLineageEvent>;
  readonly epoch: number;
  readonly onAddEvent: (event: {
    readonly originClass: ProvenanceClass;
    readonly amountMicroPi: bigint;
    readonly channelTag: string;
    readonly rawSubjectId: string;
  }) => void;
}

export function ZkLineageWorkbench({
  language,
  auditorMode,
  tree,
  events,
  onAddEvent,
}: ZkLineageWorkbenchProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [simulateTamper, setSimulateTamper] = useState(false);
  const [newOrigin, setNewOrigin] = useState<ProvenanceClass>("CB");
  const [newAmountPi, setNewAmountPi] = useState("1.500000");
  const [newChannel, setNewChannel] = useState("INTERNAL_MERCHANT");
  const [newRawId, setNewRawId] = useState("raw-pii-demo-node-99");
  const [formError, setFormError] = useState<string | null>(null);

  const safeIndex = selectedIndex < tree.leaves.length ? selectedIndex : 0;
  const activeLeaf = tree.leaves[safeIndex];

  const proof = useMemo(() => {
    return generateLineageProof(tree, safeIndex);
  }, [tree, safeIndex]);

  const verification = useMemo(() => {
    if (!activeLeaf) {
      return {
        valid: false,
        computedRoot: "",
        expectedRoot: tree.root,
        reason: "No leaf selected",
      };
    }
    if (simulateTamper) {
      const flippedOrigin: ProvenanceClass =
        activeLeaf.originClass === "CB" ? "NCB" : "CB";
      return verifyLineageProof(proof, tree.root, {
        eventId: activeLeaf.eventId,
        channelTag: activeLeaf.channelTag,
        originClass: flippedOrigin,
        amountMicroPi: activeLeaf.amountMicroPi,
        epoch: activeLeaf.epoch,
        blindedSubjectCommitment: activeLeaf.blindedSubjectCommitment,
      });
    }
    return verifyLineageProof(proof, tree.root, activeLeaf);
  }, [activeLeaf, proof, simulateTamper, tree.root]);

  const handleAppend = (e: React.FormEvent) => {
    e.preventDefault();
    if (auditorMode) return;
    setFormError(null);
    try {
      const amountMicroPi = parseDecimalToMicro(newAmountPi, "amountPi");
      if (amountMicroPi <= 0n) {
        setFormError(
          language === "EN"
            ? "Amount must be strictly greater than 0."
            : "Nominal harus lebih besar dari 0."
        );
        return;
      }
      if (!newRawId.trim()) {
        setFormError(
          language === "EN"
            ? "Raw identifier input is required to compute a blinded hash commitment."
            : "Identitas input diperlukan untuk menghitung komitmen hash tersamar."
        );
        return;
      }
      onAddEvent({
        originClass: newOrigin,
        amountMicroPi,
        channelTag: newChannel,
        rawSubjectId: newRawId.trim(),
      });
      setSelectedIndex(events.length);
      setSimulateTamper(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Invalid input");
    }
  };

  const t = language === "EN";

  return (
    <div className="space-y-6">
      <div className="border border-slate-200 bg-white">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "Anchored ZK-MLN Merkle Root" : "Akar Merkle ZK-MLN Terjangkar"}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {tree.leaves.length} {t ? "blinded leaves" : "daun tersamar"} · SHA-256{" "}
              {t ? "domain-separated" : "terpisah domain"} ·{" "}
              {t ? "Raw user IDs excluded from leaves" : "ID asli pengguna tidak disimpan di daun"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSimulateTamper((prev) => !prev)}
              className={`px-3 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                simulateTamper
                  ? "bg-red-700 text-white border-red-700"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
              }`}
            >
              {simulateTamper
                ? t
                  ? "Restore Authentic Proof"
                  : "Pulihkan Bukti Asli"
                : t
                  ? "Simulate Origin Tamper"
                  : "Simulasi Manipulasi Asal"}
            </button>
          </div>
        </div>
        <div className="px-6 py-4 bg-slate-50/70">
          <div className="font-mono text-xs text-slate-900 break-all select-all">
            {tree.root}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "Blinded Lineage Leaves" : "Daftar Daun Silsilah Tersamar"}
            </h3>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {tree.leaves.length} {t ? "records" : "entri"}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">Event</th>
                  <th className="py-2.5 px-3 font-medium">Origin</th>
                  <th className="py-2.5 px-3 font-medium text-right">Amount</th>
                  <th className="py-2.5 px-3 font-medium">Blinded Commitment</th>
                  <th className="py-2.5 px-4 font-medium">Channel</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tree.leaves.map((leaf) => {
                  const isSelected = leaf.index === safeIndex;
                  return (
                    <tr
                      key={leaf.eventId}
                      onClick={() => {
                        setSelectedIndex(leaf.index);
                        setSimulateTamper(false);
                      }}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? "bg-blue-50/70" : "hover:bg-slate-50"
                      }`}
                    >
                      <td className="py-2.5 px-4 font-mono text-slate-900 whitespace-nowrap">
                        {leaf.eventId}
                      </td>
                      <td
                        className={`py-2.5 px-3 font-mono font-medium whitespace-nowrap ${
                          leaf.originClass === "CB"
                            ? "text-emerald-700"
                            : "text-red-700"
                        }`}
                      >
                        {leaf.originClass}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-900 whitespace-nowrap">
                        {formatMicroPi(BigInt(leaf.amountMicroPi))}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-500 whitespace-nowrap">
                        {leaf.blindedSubjectCommitment.slice(0, 14)}...
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                        {leaf.channelTag}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 space-y-6">
          <div className="border border-slate-200 bg-white">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {t ? "Merkle Inclusion Proof" : "Bukti Inklusi Merkle"}
              </h3>
              <span className="text-xs font-mono text-slate-500">
                Leaf #{safeIndex}
              </span>
            </div>
            <div className="p-5 space-y-4">
              <div
                className={`p-3.5 border flex items-start gap-3 ${
                  verification.valid
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-red-50 border-red-200 text-red-900"
                }`}
              >
                {verification.valid ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                )}
                <div className="text-xs space-y-1 min-w-0">
                  <div className="font-semibold">
                    {verification.valid
                      ? t
                        ? "VERIFIED — Root matches anchored commitment"
                        : "TERVERIFIKASI — Akar sesuai komitmen"
                      : `REJECTED — ${verification.errorCode ?? "TAMPER_DETECTED"}`}
                  </div>
                  <p className="text-xs opacity-90">{verification.reason}</p>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                  <span className="text-slate-500">
                    {t ? "Leaf hash" : "Hash daun"}
                  </span>
                  <span className="font-mono text-slate-900 truncate max-w-[230px]">
                    {proof.leafHash}
                  </span>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                  <span className="text-slate-500">
                    {t ? "Provenance class" : "Kelas provenans"}
                  </span>
                  <span
                    className={`font-mono font-semibold ${
                      proof.originClass === "CB"
                        ? "text-emerald-700"
                        : "text-red-700"
                    }`}
                  >
                    {proof.originClass}
                    {simulateTamper
                      ? ` → ${proof.originClass === "CB" ? "NCB" : "CB"} (tampered)`
                      : ""}
                  </span>
                </div>
                <div className="pt-1">
                  <div className="text-slate-500 mb-2">
                    {t ? "Sibling path steps" : "Langkah jalur saudara"} ({proof.path.length})
                  </div>
                  <div className="space-y-1.5">
                    {proof.path.map((step, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-3 py-1.5 px-2.5 bg-slate-50 border border-slate-100 font-mono text-[11px]"
                      >
                        <span className="text-slate-500 uppercase shrink-0">
                          L{i} · {step.position}
                        </span>
                        <span className="text-slate-800 truncate">
                          {step.siblingHash}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleAppend}
            className="border border-slate-200 bg-white p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {t ? "Append Blinded Event" : "Tambah Entri Tersamar"}
              </h3>
              {auditorMode && (
                <span className="text-xs text-amber-700 font-medium">
                  {t ? "Locked (Auditor)" : "Terkunci (Auditor)"}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs">
                <span className="text-slate-600 block mb-1">
                  {t ? "Origin Class" : "Kelas Asal"}
                </span>
                <select
                  value={newOrigin}
                  disabled={auditorMode}
                  onChange={(e) => {
                    const val = e.target.value as ProvenanceClass;
                    setNewOrigin(val);
                    setNewChannel(
                      val === "NCB" ? "EXTERNAL_EXCHANGE" : "INTERNAL_MERCHANT"
                    );
                  }}
                  className="w-full px-2.5 py-2 border border-slate-300 bg-white text-slate-900 text-xs disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <option value="CB">CB (Internal)</option>
                  <option value="NCB">NCB (Exchange)</option>
                </select>
              </label>

              <label className="block text-xs">
                <span className="text-slate-600 block mb-1">
                  {t ? "Amount (PI)" : "Nominal (PI)"}
                </span>
                <input
                  type="text"
                  value={newAmountPi}
                  disabled={auditorMode}
                  onChange={(e) => setNewAmountPi(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-300 bg-white font-mono tabular-nums text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                />
              </label>
            </div>

            <label className="block text-xs">
              <span className="text-slate-600 block mb-1">
                {t
                  ? "Raw User ID (hashed locally, never stored in leaves)"
                  : "ID Pengguna Mentah (di-hash lokal, tidak disimpan di daun)"}
              </span>
              <input
                type="text"
                value={newRawId}
                disabled={auditorMode}
                onChange={(e) => setNewRawId(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 bg-white font-mono text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
              />
            </label>

            {formError && (
              <p className="text-xs text-red-700 font-medium">{formError}</p>
            )}

            <button
              type="submit"
              disabled={auditorMode}
              className="w-full py-2 px-4 bg-blue-900 text-white text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-blue-800 transition-colors disabled:bg-slate-300 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {t ? "Hash & Append to Tree" : "Hash & Tambahkan ke Pohon"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
