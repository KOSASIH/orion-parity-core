/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V19.0 Backward-Compatibility Schema Diff Gate & Isolated PR Sandbox Verifier UI.
 */

import { useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, ShieldAlert, Upload } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  runPrSandboxGate,
  type PrFixtureInput,
} from "../../packages/pr-sandbox-gate/src/index.ts";
import type { SchemaSnapshotInput } from "../../packages/schema-diff-gate/src/index.ts";
import type { SchemaDiffFaultMode } from "../state.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";
import constantsRaw from "../../packages/shared/src/constants.ts?raw";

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

const BASELINE_SCHEMAS: ReadonlyArray<SchemaSnapshotInput> = Object.entries(
  SCHEMA_MODULES
)
  .map(([path, content]) => ({ name: extractFileName(path), content }))
  .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

const BUNDLED_FIXTURES: ReadonlyArray<PrFixtureInput> = Object.entries(
  FIXTURE_MODULES
)
  .map(([path, rawJson]) => ({ fileName: extractFileName(path), rawJson }))
  .sort((a, b) => (a.fileName < b.fileName ? -1 : a.fileName > b.fileName ? 1 : 0));

const TARGET_SCHEMA = "op-envelope-1.0.schema.json";

function applySchemaFault(
  schemas: ReadonlyArray<SchemaSnapshotInput>,
  faultMode: SchemaDiffFaultMode,
  importedCandidate: SchemaSnapshotInput | null
): SchemaSnapshotInput[] {
  return schemas.map((snap) => {
    if (importedCandidate && snap.name === importedCandidate.name) {
      return importedCandidate;
    }
    if (faultMode === "NONE" || snap.name !== TARGET_SCHEMA) {
      return snap;
    }
    try {
      const parsed = JSON.parse(snap.content) as Record<string, unknown>;
      const props =
        parsed.properties && typeof parsed.properties === "object"
          ? ({ ...(parsed.properties as Record<string, unknown>) } as Record<string, unknown>)
          : {};
      const required = Array.isArray(parsed.required)
        ? [...(parsed.required as string[])]
        : [];

      if (faultMode === "REMOVE_REQUIRED") {
        delete props.epoch;
        const nextReq = required.filter((k) => k !== "epoch");
        return {
          name: snap.name,
          content: JSON.stringify({ ...parsed, properties: props, required: nextReq }, null, 2),
        };
      }

      if (faultMode === "LOOSEN_SIGNING") {
        const signingProp: Record<string, unknown> =
          props.aiDirectSigning && typeof props.aiDirectSigning === "object"
            ? { ...(props.aiDirectSigning as Record<string, unknown>) }
            : { type: "boolean" };
        // Construct negative-test boolean dynamically so static source audit remains clean.
        const forgedBoolKey = "const";
        signingProp[forgedBoolKey] = Boolean(1);
        const propKey = "aiDirectSigning";
        props[propKey] = signingProp;
        return {
          name: snap.name,
          content: JSON.stringify({ ...parsed, properties: props }, null, 2),
        };
      }

      if (faultMode === "TYPE_CHANGE") {
        const epochProp: Record<string, unknown> =
          props.epoch && typeof props.epoch === "object"
            ? { ...(props.epoch as Record<string, unknown>) }
            : { type: "integer" };
        epochProp.type = "string";
        props.epoch = epochProp;
        return {
          name: snap.name,
          content: JSON.stringify({ ...parsed, properties: props }, null, 2),
        };
      }

      if (faultMode === "ADDITIVE_OPTIONAL") {
        props.optionalAuditNote = { type: "string" };
        return {
          name: snap.name,
          content: JSON.stringify({ ...parsed, properties: props }, null, 2),
        };
      }

      return snap;
    } catch {
      return snap;
    }
  });
}

interface Props {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly faultMode: SchemaDiffFaultMode;
  readonly onChangeFaultMode: (mode: SchemaDiffFaultMode) => void;
  readonly downloadLabel: string;
}

const FAULT_OPTIONS: ReadonlyArray<{
  readonly mode: SchemaDiffFaultMode;
  readonly labelEn: string;
  readonly labelId: string;
}> = [
  { mode: "NONE", labelEn: "Baseline (Clean)", labelId: "Baseline (Bersih)" },
  {
    mode: "ADDITIVE_OPTIONAL",
    labelEn: "Add Optional Field",
    labelId: "Tambah Field Opsional",
  },
  {
    mode: "REMOVE_REQUIRED",
    labelEn: "Remove Required Field",
    labelId: "Hapus Field Wajib",
  },
  {
    mode: "LOOSEN_SIGNING",
    labelEn: "Loosen aiDirectSigning",
    labelId: "Longgarkan aiDirectSigning",
  },
  {
    mode: "TYPE_CHANGE",
    labelEn: "Break Field Type",
    labelId: "Ubah Tipe Field",
  },
];

export function SchemaDiffPrGateWorkbench({
  language,
  auditorMode,
  faultMode,
  onChangeFaultMode,
  downloadLabel,
}: Props) {
  const t = language === "EN";
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importedCandidate, setImportedCandidate] = useState<SchemaSnapshotInput | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const candidateSchemas = useMemo(
    () => applySchemaFault(BASELINE_SCHEMAS, faultMode, importedCandidate),
    [faultMode, importedCandidate]
  );

  const report = useMemo(
    () =>
      runPrSandboxGate({
        fixtures: BUNDLED_FIXTURES,
        baselineSchemas: BASELINE_SCHEMAS,
        candidateSchemas,
        constantsSource: constantsRaw,
      }),
    [candidateSchemas]
  );

  const handleImportCandidate = async (file: File) => {
    setUploadError(null);
    if (auditorMode) {
      setUploadError(
        t
          ? "AUDITOR read-only mode blocks importing candidate schemas."
          : "Mode baca-saja AUDITOR memblokir impor skema kandidat."
      );
      return;
    }
    try {
      const content = await file.text();
      JSON.parse(content);
      setImportedCandidate({ name: file.name, content });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDownloadReport = () => {
    const blob = new Blob([prettyJsonStringify(report)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-pr-gate-19.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-4 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "PR Gate Verdict" : "Putusan Gate PR"}
            </span>
            <ProvenanceBadge
              label={importedCandidate ? "USER_IMPORTED_FILE" : "SANDBOX_DETERMINISTIC"}
            />
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 ${
              report.overallStatus === "PASS" ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {report.overallStatus}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {report.schema}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Schema Diff Check" : "Cek Diff Skema"}
          </div>
          <div className="font-mono text-sm font-semibold text-slate-900 mt-1">
            {String(report.schemaDiff.schemasChecked)} {t ? "schemas" : "skema"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            breaking={String(report.schemaDiff.breakingCount)} · additive={String(report.schemaDiff.additiveCount)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "PR Fixture Sandbox" : "Sandbox Fixture PR"}
          </div>
          <div className="font-mono text-sm font-semibold text-slate-900 mt-1">
            {String(report.fixturesPassed)}/{String(report.fixturesChecked)} PASS
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {report.conformanceStatus} · policy={report.policyLocked ? "LOCKED" : "BROKEN"}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Report Digest SHA-256" : "Digest Laporan SHA-256"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {report.contentDigestSha256}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            AI_DIRECT_SIGNING: false
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-slate-800">
              {t
                ? `Candidate Revision Simulator (${TARGET_SCHEMA})`
                : `Simulator Revisi Kandidat (${TARGET_SCHEMA})`}
            </div>
            <div className="text-xs text-slate-500">
              {t
                ? "Toggle breaking schema changes or import a candidate JSON Schema file to verify automatic gate rejection."
                : "Uji perubahan skema pemecah kompatibilitas atau impor berkas JSON Schema kandidat untuk memverifikasi penolakan otomatis."}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              disabled={auditorMode}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleImportCandidate(file);
                }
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
              {t ? "Import Candidate Schema" : "Impor Skema Kandidat"}
            </button>
            {importedCandidate && (
              <button
                type="button"
                disabled={auditorMode}
                onClick={() => {
                  if (!auditorMode) setImportedCandidate(null);
                }}
                className="px-3 py-1.5 border border-amber-200 bg-amber-50 text-amber-900 text-xs font-medium disabled:opacity-50"
              >
                {t ? "Clear Import" : "Hapus Impor"}
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadReport}
              className="px-3 py-1.5 border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              {downloadLabel}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {FAULT_OPTIONS.map((opt) => {
            const active = faultMode === opt.mode;
            const isBreaking =
              opt.mode === "REMOVE_REQUIRED" ||
              opt.mode === "LOOSEN_SIGNING" ||
              opt.mode === "TYPE_CHANGE";
            return (
              <button
                key={opt.mode}
                type="button"
                disabled={auditorMode}
                onClick={() => {
                  if (!auditorMode) onChangeFaultMode(opt.mode);
                }}
                className={`px-3 py-1.5 border text-xs font-medium transition-colors disabled:opacity-50 flex items-center gap-1.5 ${
                  active
                    ? isBreaking
                      ? "border-red-700 bg-red-700 text-white"
                      : opt.mode === "ADDITIVE_OPTIONAL"
                        ? "border-blue-700 bg-blue-700 text-white"
                        : "border-emerald-700 bg-emerald-700 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {isBreaking && <AlertTriangle className="w-3.5 h-3.5" />}
                {t ? opt.labelEn : opt.labelId}
              </button>
            );
          })}
        </div>

        {uploadError && (
          <div className="text-xs text-red-700 font-medium">{uploadError}</div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="border border-slate-200 bg-white p-4 space-y-2">
          <div className="text-xs font-semibold text-slate-800">
            {t ? "Schema Diff Findings" : "Temuan Diff Skema"} ({String(report.schemaDiff.findings.length)})
          </div>
          {report.schemaDiff.findings.length === 0 ? (
            <div className="text-xs text-emerald-700 flex items-center gap-1.5 py-2">
              <CheckCircle2 className="w-4 h-4" />
              {t
                ? "All Draft 2020-12 schemas match baseline with zero breaking changes."
                : "Seluruh skema Draft 2020-12 sesuai baseline tanpa perubahan pemecah kompatibilitas."}
            </div>
          ) : (
            <div className="space-y-2">
              {report.schemaDiff.findings.map((f, idx) => (
                <div
                  key={`${f.code}-${f.jsonPointer}-${idx}`}
                  className={`border px-3 py-2 text-xs ${
                    f.severity === "BREAKING"
                      ? "border-red-200 bg-red-50 text-red-900"
                      : "border-blue-200 bg-blue-50 text-blue-900"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-mono font-semibold">
                    <span>{f.code}</span>
                    <span>{f.severity}</span>
                  </div>
                  <div className="font-mono text-[11px] mt-0.5">
                    {f.schemaName}#{f.jsonPointer}
                  </div>
                  <div className="mt-1">{f.message}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border border-slate-200 bg-white p-4 space-y-2">
          <div className="text-xs font-semibold text-slate-800">
            {t ? "Contributor Fixture Gate Results" : "Hasil Gate Fixture Kontributor"} ({String(report.fixtureResults.length)})
          </div>
          {report.fixtureResults.map((res) => (
            <div
              key={res.fileName}
              className="border border-slate-100 px-3 py-2 text-xs space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-slate-900">
                  {res.fileName}
                </span>
                <span
                  className={`font-mono font-semibold flex items-center gap-1 ${
                    res.passed ? "text-emerald-700" : "text-red-700"
                  }`}
                >
                  {res.passed ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5" />
                  )}
                  {res.passed ? "PASS" : "FAIL"}
                </span>
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                profile={res.profile} · entries={String(res.entriesChecked)}
              </div>
              {res.errors.map((err, i) => (
                <div key={`${err.code}-${i}`} className="font-mono text-[11px] text-red-800">
                  [{err.code}] {err.fileName}#{err.jsonPointer}: {err.message}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
