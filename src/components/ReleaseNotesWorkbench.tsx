/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V19.0 Deterministic Bilingual Release Notes Compiler Workbench (EN / ID).
 */

import { useMemo, useState } from "react";
import { ClipboardCheck, Copy, Download } from "lucide-react";
import {
  type LanguageCode,
  sha256Hex,
} from "../../packages/shared/src/index.ts";
import { compileReleaseNotes } from "../../packages/release-notes-compiler/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

const SCHEMA_MODULES = import.meta.glob("../../schemas/*.json", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const FIXTURE_MODULES = import.meta.glob("../../examples/bridge-*.json", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

function extractFileName(globPath: string): string {
  const parts = globPath.split("/");
  return parts[parts.length - 1] ?? globPath;
}

const SCHEMA_BLOBS = Object.entries(SCHEMA_MODULES)
  .map(([path, raw]) => ({
    path: `schemas/${extractFileName(path)}`,
    sha256: sha256Hex(raw),
  }))
  .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

const FIXTURE_FILES = Object.keys(FIXTURE_MODULES)
  .map(extractFileName)
  .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

interface Props {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly notesLang: LanguageCode;
  readonly onChangeNotesLang: (lang: LanguageCode) => void;
  readonly copyLabel: string;
  readonly copiedLabel: string;
}

export function ReleaseNotesWorkbench({
  language,
  auditorMode,
  notesLang,
  onChangeNotesLang,
  copyLabel,
  copiedLabel,
}: Props) {
  const t = language === "EN";
  const [copied, setCopied] = useState(false);

  const compiledEn = useMemo(
    () =>
      compileReleaseNotes(
        {
          version: "V19.0.0",
          schemaBlobs: SCHEMA_BLOBS,
          fixtureFiles: FIXTURE_FILES,
        },
        "EN"
      ),
    []
  );

  const compiledId = useMemo(
    () =>
      compileReleaseNotes(
        {
          version: "V19.0.0",
          schemaBlobs: SCHEMA_BLOBS,
          fixtureFiles: FIXTURE_FILES,
        },
        "ID"
      ),
    []
  );

  const active = notesLang === "ID" ? compiledId : compiledEn;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(active.markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([active.markdown], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `RELEASE_NOTES_V19.0.0_${active.language}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Inventory Verified" : "Inventaris Terverifikasi"}
            </span>
            <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
          </div>
          <div className="font-mono text-base font-semibold text-slate-900 mt-1">
            {String(active.schemaCount)} {t ? "schemas" : "skema"} · {String(active.fixtureCount)} fixtures
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {active.version} · {active.mode}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "op-capsule/14.0 Digest SHA-256" : "Digest SHA-256 op-capsule/14.0"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {active.capsuleDigestSha256}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            AI_DIRECT_SIGNING: false
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Markdown Digest SHA-256" : "Digest Markdown SHA-256"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {active.contentDigestSha256}
          </div>
          <div className="font-mono text-xs text-emerald-700 mt-0.5">
            {t ? "Byte-identical across repeated runs" : "Identik byte lintas eksekusi ulang"}
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {(["EN", "ID"] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                disabled={auditorMode}
                onClick={() => {
                  if (!auditorMode) onChangeNotesLang(lang);
                }}
                className={`px-3 py-1.5 border text-xs font-semibold disabled:opacity-50 ${
                  notesLang === lang
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {lang === "EN" ? "English (EN)" : "Bahasa Indonesia (ID)"}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void handleCopy();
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
              className="px-3 py-1.5 border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              {t ? "Export Markdown" : "Ekspor Markdown"}
            </button>
          </div>
        </div>

        <pre className="p-4 bg-slate-950 text-slate-100 font-mono text-[11px] leading-relaxed overflow-x-auto max-h-[540px] whitespace-pre-wrap">
          {active.markdown}
        </pre>
      </div>
    </div>
  );
}
