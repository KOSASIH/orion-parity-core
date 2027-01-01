/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V20.0 Supply-Chain & Client Bundle Hygiene Auditor Workbench.
 */

import { useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, ShieldAlert, Upload } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  auditLockfileSupplyChain,
  type WorkspaceManifestInput,
} from "../../packages/lockfile-auditor/src/index.ts";
import {
  auditClientBundle,
  type BundleAssetInput,
  formatBytesBigInt,
} from "../../packages/bundle-auditor/src/index.ts";
import type { SupplyChainPreset } from "../state.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";
import rootPackageRaw from "../../package.json?raw";

const PACKAGE_MANIFEST_MODULES = import.meta.glob(
  "../../packages/*/package.json",
  { query: "?raw", import: "default", eager: true }
) as Record<string, string>;

function normalizeManifestPath(globPath: string): string {
  return globPath.replace(/^\.\.\/\.\.\//, "");
}

const WORKSPACE_MANIFESTS: ReadonlyArray<WorkspaceManifestInput> = [
  { path: "package.json", rawJson: rootPackageRaw },
  ...Object.entries(PACKAGE_MANIFEST_MODULES)
    .map(([p, rawJson]) => ({ path: normalizeManifestPath(p), rawJson }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
];

const CLEAN_LOCKFILE_SAMPLE = [
  "lockfileVersion: '9.0'",
  "importers:",
  "  .:",
  "    dependencies:",
  "      react:",
  "        specifier: ^19.0.1",
  "        version: 19.0.1",
  "packages:",
  "  react@19.0.1:",
  "    resolution: {integrity: sha512-sample}",
].join("\n");

const INSECURE_HTTP_SAMPLE = [
  "lockfileVersion: '9.0'",
  "packages:",
  "  rogue-pkg@1.0.0:",
  "    resolution:",
  "      tarball: http://unverified-mirror.example/rogue-pkg-1.0.0.tgz",
].join("\n");

const WILDCARD_SAMPLE = [
  "lockfileVersion: '9.0'",
  "importers:",
  "  .:",
  "    dependencies:",
  "      floating-lib:",
  "        specifier: '*'",
  "        version: 1.0.0",
].join("\n");

function buildPresetAssets(preset: SupplyChainPreset): BundleAssetInput[] {
  const baseAssets: BundleAssetInput[] = [
    {
      path: "index.html",
      content: "<title>ORION-PARITY Command Center</title>",
    },
    {
      path: "assets/app.js",
      content: 'const MODE="SIMULATION / SANDBOX"; const AI_SIGN=false;',
    },
  ];
  if (preset === "LEAKED_KEY_BUNDLE") {
    // Construct synthetic leaked token dynamically so static pre-publication audit remains green.
    const syntheticKey = ["gh", "p_", "X".repeat(24)].join("");
    return [
      ...baseAssets,
      {
        path: "assets/leaked-sample.js",
        content: `const leaked="${syntheticKey}";`,
      },
    ];
  }
  return baseAssets;
}

interface Props {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly preset: SupplyChainPreset;
  readonly onChangePreset: (preset: SupplyChainPreset) => void;
  readonly downloadLabel: string;
}

const PRESET_OPTIONS: ReadonlyArray<{
  readonly id: SupplyChainPreset;
  readonly labelEn: string;
  readonly labelId: string;
  readonly fault: boolean;
}> = [
  { id: "WORKSPACE_CLEAN", labelEn: "Clean Baseline", labelId: "Baseline Bersih", fault: false },
  { id: "INSECURE_HTTP", labelEn: "Test http:// Source", labelId: "Uji Sumber http://", fault: true },
  { id: "WILDCARD_RANGE", labelEn: "Test '*' Range", labelId: "Uji Rentang '*'", fault: true },
  { id: "LEAKED_KEY_BUNDLE", labelEn: "Test Leaked Key", labelId: "Uji Kunci Bocor", fault: true },
];

export function SupplyChainAuditorWorkbench({
  language,
  auditorMode,
  preset,
  onChangePreset,
  downloadLabel,
}: Props) {
  const t = language === "EN";
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [customLockfile, setCustomLockfile] = useState<string | null>(null);
  const [customFileName, setCustomFileName] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const effectiveLockfileText =
    customLockfile !== null
      ? customLockfile
      : preset === "INSECURE_HTTP"
        ? INSECURE_HTTP_SAMPLE
        : preset === "WILDCARD_RANGE"
          ? WILDCARD_SAMPLE
          : CLEAN_LOCKFILE_SAMPLE;

  const lockfileReport = useMemo(
    () =>
      auditLockfileSupplyChain({
        lockfileText: effectiveLockfileText,
        lockfileName: customFileName ?? "pnpm-lock.yaml",
        manifests: WORKSPACE_MANIFESTS,
      }),
    [customFileName, effectiveLockfileText]
  );

  const bundleReport = useMemo(
    () => auditClientBundle(buildPresetAssets(preset)),
    [preset]
  );

  const overallPassed = lockfileReport.passed && bundleReport.passed;

  const handleLoadFile = async (file: File) => {
    setUploadError(null);
    if (auditorMode) {
      setUploadError(
        t
          ? "AUDITOR read-only mode blocks loading external lockfiles."
          : "Mode baca-saja AUDITOR memblokir pemuatan lockfile eksternal."
      );
      return;
    }
    try {
      const text = await file.text();
      setCustomLockfile(text);
      setCustomFileName(file.name);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExport = () => {
    const payload = {
      lockfileAudit: lockfileReport,
      bundleAudit: bundleReport,
    };
    const blob = new Blob([prettyJsonStringify(payload)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-supply-chain-audit-20.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-4 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Overall Hygiene" : "Kebersihan Menyeluruh"}
            </span>
            <ProvenanceBadge
              label={customLockfile !== null ? "USER_IMPORTED_FILE" : "SANDBOX_DETERMINISTIC"}
            />
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 ${
              overallPassed ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {overallPassed ? "PASS" : "FAIL"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            AI_DIRECT_SIGNING: false
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Lockfile & Manifests" : "Lockfile & Manifes"}
          </div>
          <div className="font-mono text-sm font-semibold text-slate-900 mt-1">
            {String(lockfileReport.manifestsChecked)} {t ? "manifests" : "manifes"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            errors={String(lockfileReport.errorCount)} · lines={String(lockfileReport.linesScanned)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Bundle Byte Accounting" : "Akuntansi Byte Bundel"}
          </div>
          <div className="font-mono text-sm font-semibold text-slate-900 mt-1">
            {formatBytesBigInt(BigInt(bundleReport.totalBytes))}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            assets={String(bundleReport.assetsScanned)} · errors={String(bundleReport.errorCount)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Lockfile Digest SHA-256" : "Digest Lockfile SHA-256"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {lockfileReport.contentDigestSha256}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            op-lockfile-audit/20.0
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            {PRESET_OPTIONS.map((opt) => {
              const active = customLockfile === null && preset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={auditorMode}
                  onClick={() => {
                    if (auditorMode) return;
                    setCustomLockfile(null);
                    setCustomFileName(null);
                    onChangePreset(opt.id);
                  }}
                  className={`px-3 py-1.5 border text-xs font-medium disabled:opacity-50 flex items-center gap-1.5 ${
                    active
                      ? opt.fault
                        ? "border-red-700 bg-red-700 text-white"
                        : "border-emerald-700 bg-emerald-700 text-white"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {opt.fault && <AlertTriangle className="w-3.5 h-3.5" />}
                  {t ? opt.labelEn : opt.labelId}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".yaml,.yml,.txt"
              className="hidden"
              disabled={auditorMode}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleLoadFile(file);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              disabled={auditorMode}
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 border border-slate-900 bg-slate-900 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              {t ? "Load pnpm-lock.yaml" : "Muat pnpm-lock.yaml"}
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="px-3 py-1.5 border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              {downloadLabel}
            </button>
          </div>
        </div>

        <label className="block text-[11px] font-semibold text-slate-600">
          {t ? "Lockfile Input (pnpm-lock.yaml)" : "Input Lockfile (pnpm-lock.yaml)"}
        </label>
        <textarea
          value={effectiveLockfileText}
          disabled={auditorMode}
          onChange={(e) => {
            if (auditorMode) return;
            setCustomLockfile(e.target.value);
            setCustomFileName("pasted-pnpm-lock.yaml");
          }}
          rows={6}
          className="w-full p-3 border border-slate-200 bg-slate-950 text-slate-100 font-mono text-[11px] disabled:opacity-60"
        />
        {uploadError && (
          <div className="text-xs text-red-700 font-medium">{uploadError}</div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="border border-slate-200 bg-white p-4 space-y-2">
          <div className="text-xs font-semibold text-slate-800">
            {t ? "Lockfile & Manifest Findings" : "Temuan Lockfile & Manifes"} ({String(lockfileReport.findings.length)})
          </div>
          {lockfileReport.findings.length === 0 ? (
            <div className="text-xs text-emerald-700 flex items-center gap-1.5 py-2">
              <CheckCircle2 className="w-4 h-4" />
              {t
                ? "Zero insecure URLs, wildcard ranges, or unexpected lifecycle scripts found."
                : "Nol URL tidak aman, rentang wildcard, atau skrip lifecycle tak terduga."}
            </div>
          ) : (
            lockfileReport.findings.map((f, idx) => (
              <div
                key={`${f.code}-${idx}`}
                className={`border px-3 py-2 text-xs ${
                  f.severity === "ERROR"
                    ? "border-red-200 bg-red-50 text-red-900"
                    : "border-blue-200 bg-blue-50 text-blue-900"
                }`}
              >
                <div className="flex items-center justify-between font-mono font-semibold">
                  <span className="flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    {f.code}
                  </span>
                  <span>
                    {f.source}:{String(f.line)}
                  </span>
                </div>
                <div className="mt-1">{f.message}</div>
              </div>
            ))
          )}
        </div>

        <div className="border border-slate-200 bg-white p-4 space-y-2">
          <div className="text-xs font-semibold text-slate-800">
            {t ? "Bundle Hygiene Findings" : "Temuan Kebersihan Bundel"} ({String(bundleReport.findings.length)})
          </div>
          {bundleReport.findings.length === 0 ? (
            <div className="text-xs text-emerald-700 flex items-center gap-1.5 py-2">
              <CheckCircle2 className="w-4 h-4" />
              {t
                ? "Zero leaked keys, .env copies, or float leaks detected in scanned assets."
                : "Nol kunci bocor, salinan .env, atau panggilan float pada aset yang dipindai."}
            </div>
          ) : (
            bundleReport.findings.map((f, idx) => (
              <div
                key={`${f.code}-${idx}`}
                className={`border px-3 py-2 text-xs ${
                  f.severity === "ERROR"
                    ? "border-red-200 bg-red-50 text-red-900"
                    : "border-amber-200 bg-amber-50 text-amber-900"
                }`}
              >
                <div className="flex items-center justify-between font-mono font-semibold">
                  <span>{f.code}</span>
                  <span>{f.assetPath}</span>
                </div>
                <div className="mt-1">{f.message}</div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
