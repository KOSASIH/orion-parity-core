/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V20.0 Canonical Repository Catalog Index Workbench (op-index/20.0).
 */

import { useMemo, useState } from "react";
import { ClipboardCheck, Copy, Download, Search } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import { buildCanonicalCatalogIndex } from "../../packages/catalog-indexer/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

const PACKAGE_MANIFEST_MODULES = import.meta.glob(
  "../../packages/*/package.json",
  { query: "?raw", import: "default", eager: true }
) as Record<string, string>;

const SCHEMA_MODULES = import.meta.glob("../../schemas/op-*.schema.json", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const FIXTURE_MODULES = import.meta.glob("../../examples/bridge-*.json", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

function fileNameFromGlob(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 1] ?? path;
}

function dirNameFromPkgGlob(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 2] ?? path;
}

const INDEX_INPUT = {
  packages: Object.entries(PACKAGE_MANIFEST_MODULES).map(([p, rawManifestJson]) => ({
    dirName: dirNameFromPkgGlob(p),
    rawManifestJson,
  })),
  schemas: Object.entries(SCHEMA_MODULES).map(([p, rawContent]) => {
    const fileName = fileNameFromGlob(p);
    return { fileName, path: `schemas/${fileName}`, rawContent };
  }),
  fixtures: Object.entries(FIXTURE_MODULES).map(([p, rawContent]) => {
    const fileName = fileNameFromGlob(p);
    return { fileName, path: `examples/${fileName}`, rawContent };
  }),
};

interface Props {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly searchQuery: string;
  readonly onChangeQuery: (query: string) => void;
  readonly copyLabel: string;
  readonly copiedLabel: string;
  readonly downloadLabel: string;
}

export function CatalogIndexWorkbench({
  language,
  auditorMode,
  searchQuery,
  onChangeQuery,
  copyLabel,
  copiedLabel,
  downloadLabel,
}: Props) {
  const t = language === "EN";
  const [copied, setCopied] = useState(false);

  const index = useMemo(() => buildCanonicalCatalogIndex(INDEX_INPUT), []);
  const q = searchQuery.trim().toLowerCase();

  const filteredPackages = useMemo(
    () =>
      q.length === 0
        ? index.packages
        : index.packages.filter(
            (p) =>
              p.name.toLowerCase().includes(q) ||
              p.dirName.toLowerCase().includes(q)
          ),
    [index.packages, q]
  );

  const filteredSchemas = useMemo(
    () =>
      q.length === 0
        ? index.schemas
        : index.schemas.filter((s) => s.path.toLowerCase().includes(q)),
    [index.schemas, q]
  );

  const filteredFixtures = useMemo(
    () =>
      q.length === 0
        ? index.fixtures
        : index.fixtures.filter((f) => f.path.toLowerCase().includes(q)),
    [index.fixtures, q]
  );

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(prettyJsonStringify(index));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([`${prettyJsonStringify(index)}\n`], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-index-20.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-4 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Packages Indexed" : "Paket Terindeks"}
            </span>
            <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
          </div>
          <div className="font-mono text-base font-semibold text-slate-900 mt-1">
            {String(index.packageCount)}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {index.schema}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Schemas / Fixtures" : "Skema / Fixture"}
          </div>
          <div className="font-mono text-base font-semibold text-slate-900 mt-1">
            {String(index.schemaCount)} / {String(index.fixtureCount)}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            Draft 2020-12 · bridge-*.json
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Capsule Digest SHA-256" : "Digest Kapsul SHA-256"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {index.capsuleDigestSha256}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            op-capsule/14.0
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Index Digest SHA-256" : "Digest Indeks SHA-256"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {index.contentDigestSha256}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            AI_DIRECT_SIGNING: false
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            disabled={auditorMode}
            onChange={(e) => {
              if (!auditorMode) onChangeQuery(e.target.value);
            }}
            placeholder={
              t
                ? "Filter packages, schemas, or bridge fixtures..."
                : "Saring paket, skema, atau fixture jembatan..."
            }
            className="w-full pl-8 pr-3 py-1.5 border border-slate-200 text-xs disabled:opacity-60"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void handleCopyJson();
            }}
            className="px-3 py-1.5 border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 flex items-center gap-1.5"
          >
            {copied ? (
              <ClipboardCheck className="w-3.5 h-3.5 text-emerald-700" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copied ? copiedLabel : copyLabel}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="px-3 py-1.5 border border-slate-900 bg-slate-900 text-white text-xs font-medium flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadLabel}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="border border-slate-200 bg-white p-4 space-y-2 max-h-96 overflow-y-auto">
          <div className="text-xs font-semibold text-slate-800">
            {t ? "Packages" : "Paket"} ({String(filteredPackages.length)})
          </div>
          {filteredPackages.map((p) => (
            <div key={p.dirName} className="border border-slate-100 px-2.5 py-1.5 text-[11px]">
              <div className="font-mono font-semibold text-slate-900 truncate">
                {p.name}
              </div>
              <div className="font-mono text-slate-500">
                v{p.version} · {p.manifestSha256.slice(0, 12)}...
              </div>
            </div>
          ))}
        </div>

        <div className="border border-slate-200 bg-white p-4 space-y-2 max-h-96 overflow-y-auto">
          <div className="text-xs font-semibold text-slate-800">
            {t ? "JSON Schemas" : "Skema JSON"} ({String(filteredSchemas.length)})
          </div>
          {filteredSchemas.map((s) => (
            <div key={s.path} className="border border-slate-100 px-2.5 py-1.5 text-[11px]">
              <div className="font-mono font-semibold text-slate-900 truncate">
                {s.fileName}
              </div>
              <div className="font-mono text-slate-500">
                {s.sha256.slice(0, 16)}...
              </div>
            </div>
          ))}
        </div>

        <div className="border border-slate-200 bg-white p-4 space-y-2 max-h-96 overflow-y-auto">
          <div className="text-xs font-semibold text-slate-800">
            {t ? "Bridge Fixtures" : "Fixture Jembatan"} ({String(filteredFixtures.length)})
          </div>
          {filteredFixtures.map((f) => (
            <div key={f.path} className="border border-slate-100 px-2.5 py-1.5 text-[11px]">
              <div className="font-mono font-semibold text-slate-900 truncate">
                {f.fileName}
              </div>
              <div className="font-mono text-slate-500">
                {f.sha256.slice(0, 16)}...
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
