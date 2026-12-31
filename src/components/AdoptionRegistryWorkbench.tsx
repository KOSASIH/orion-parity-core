import { useMemo, useState } from "react";
import { Download, Plus } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import type { BridgeProfile } from "../../packages/ecosystem-bridge/src/index.ts";
import type { VenueConformanceProfile } from "../../packages/conformance-suite/src/index.ts";
import {
  type AdoptionProfileEntry,
  appendAdoptionProfile,
  buildEcosystemBundleV11,
  verifyEcosystemBundleV11,
} from "../../packages/adoption-registry/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface AdoptionRegistryWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly registry: ReadonlyArray<AdoptionProfileEntry>;
  readonly onUpdateRegistry: (next: ReadonlyArray<AdoptionProfileEntry>) => void;
  readonly downloadLabel: string;
}

export function AdoptionRegistryWorkbench({
  language,
  auditorMode,
  registry,
  onUpdateRegistry,
  downloadLabel,
}: AdoptionRegistryWorkbenchProps) {
  const t = language === "EN";
  const [slug, setSlug] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [adapterProfile, setAdapterProfile] = useState<BridgeProfile>("custom");
  const [conformanceVenue, setConformanceVenue] =
    useState<VenueConformanceProfile>("WALLET_PROVIDER_SDK");

  const bundle = useMemo(() => buildEcosystemBundleV11(registry), [registry]);
  const bundleValid = useMemo(() => verifyEcosystemBundleV11(bundle), [bundle]);

  const handleAdd = () => {
    if (auditorMode) return;
    if (!slug.trim() || !displayName.trim()) return;
    const next = appendAdoptionProfile(registry, {
      slug,
      displayName,
      adapterProfile,
      conformanceVenue,
      status: "USER_IMPORTED",
      verifiedAtIso: new Date().toISOString(),
    });
    onUpdateRegistry(next);
    setSlug("");
    setDisplayName("");
  };

  const handleExport = () => {
    const blob = new Blob([prettyJsonStringify(bundle)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-ecosystem-11.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200 text-xs">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Registered Profiles" : "Profil Terdaftar"}
            </span>
            <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {bundle.profileCount}
          </div>
          <div className="font-mono text-[11px] text-slate-500 mt-0.5">
            SANDBOX_VERIFIED: {bundle.sandboxVerifiedCount} · Zero fake TVL claims
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Avg Conformance Score" : "Skor Konformansi Rata-Rata"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-emerald-700 mt-1">
            {bundle.compatibilityScorePercent}%
          </div>
          <div className="font-mono text-[11px] text-slate-500 mt-0.5">
            chainIntegrityValid={String(bundle.chainIntegrityValid)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            op-ecosystem/11.0 Digest
          </div>
          <div
            className={`font-mono text-sm font-semibold mt-1 ${
              bundleValid ? "text-emerald-700" : "text-red-700"
            }`}
          >
            verified={String(bundleValid)}
          </div>
          <div className="font-mono text-[11px] text-slate-500 mt-0.5 truncate">
            {bundle.contentDigestSha256}
          </div>
        </div>
      </div>

      {/* Register Profile Form */}
      <div className="border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">
            {t
              ? "Register Local Community Adapter Profile"
              : "Daftarkan Profil Adapter Komunitas Lokal"}
          </h2>
          <button
            type="button"
            onClick={handleExport}
            className="px-3 py-1.5 border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadLabel}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <input
            type="text"
            value={slug}
            disabled={auditorMode}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="project-slug"
            className="px-2.5 py-1.5 border border-slate-200 bg-slate-50 font-mono text-slate-900 disabled:opacity-60"
          />
          <input
            type="text"
            value={displayName}
            disabled={auditorMode}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder={t ? "Display Name" : "Nama Proyek"}
            className="px-2.5 py-1.5 border border-slate-200 bg-slate-50 text-slate-900 disabled:opacity-60"
          />
          <select
            value={adapterProfile}
            disabled={auditorMode}
            onChange={(e) => setAdapterProfile(e.target.value as BridgeProfile)}
            className="px-2.5 py-1.5 border border-slate-200 bg-slate-50 font-mono text-slate-900 disabled:opacity-60"
          >
            <option value="pidualtx">pidualtx</option>
            <option value="aether-pi">aether-pi</option>
            <option value="stable-revoluter">stable-revoluter</option>
            <option value="custom">custom</option>
          </select>
          <select
            value={conformanceVenue}
            disabled={auditorMode}
            onChange={(e) =>
              setConformanceVenue(e.target.value as VenueConformanceProfile)
            }
            className="px-2.5 py-1.5 border border-slate-200 bg-slate-50 font-mono text-slate-900 disabled:opacity-60"
          >
            <option value="WALLET_PROVIDER_SDK">WALLET_PROVIDER_SDK</option>
            <option value="EXCHANGE_DEPOSIT_GATEWAY">
              EXCHANGE_DEPOSIT_GATEWAY
            </option>
            <option value="CUSTODIAN_VAULT_ADAPTER">
              CUSTODIAN_VAULT_ADAPTER
            </option>
            <option value="DOMESTIC_RAIL_SIMULATOR">
              DOMESTIC_RAIL_SIMULATOR
            </option>
          </select>
        </div>

        <button
          type="button"
          disabled={auditorMode || !slug.trim() || !displayName.trim()}
          onClick={handleAdd}
          className="px-3.5 py-1.5 bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          {t
            ? "Verify & Append Profile"
            : "Verifikasi & Tambah Profil"}
        </button>
      </div>

      {/* Hash-Chained Registry Table */}
      <div className="border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
            <tr>
              <th className="px-3 py-2 font-medium">#</th>
              <th className="px-3 py-2 font-medium">Slug / Name</th>
              <th className="px-3 py-2 font-medium">Adapter</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Score</th>
              <th className="px-3 py-2 font-medium">Conformance SHA-256</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
            {registry.map((entry) => (
              <tr key={entry.entrySha256} className="hover:bg-slate-50">
                <td className="px-3 py-2 text-slate-500">{entry.seqId}</td>
                <td className="px-3 py-2">
                  <div className="text-slate-900 font-semibold">{entry.slug}</div>
                  <div className="font-sans text-[11px] text-slate-500">
                    {entry.displayName}
                  </div>
                </td>
                <td className="px-3 py-2 text-slate-600">{entry.adapterProfile}</td>
                <td className="px-3 py-2 text-slate-800">{entry.status}</td>
                <td className="px-3 py-2 text-emerald-700 font-semibold">
                  {entry.compatibilityScorePercent}%
                </td>
                <td className="px-3 py-2 text-slate-500">
                  {entry.conformanceDigestSha256.slice(0, 16)}...
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
