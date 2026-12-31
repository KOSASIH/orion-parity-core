import { useMemo, useState } from "react";
import { AlertTriangle, Download, ShieldCheck } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  buildReproManifestV8,
  compareReproManifests,
  createSampleReproSourceFiles,
} from "../../packages/repro-attest/src/index.ts";

interface ReproManifestWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly downloadLabel: string;
}

export function ReproManifestWorkbench({
  language,
  auditorMode,
  downloadLabel,
}: ReproManifestWorkbenchProps) {
  const t = language === "EN";
  const [injectTamperInBuildB, setInjectTamperInBuildB] = useState(false);

  const sourcesA = useMemo(() => createSampleReproSourceFiles(), []);
  const sourcesB = useMemo(() => {
    if (!injectTamperInBuildB) return sourcesA;
    return sourcesA.map((f) =>
      f.path === "packages/shared/src/constants.ts"
        ? { ...f, content: f.content + "// non-reproducible build byte\n" }
        : f
    );
  }, [injectTamperInBuildB, sourcesA]);

  const manifestA = useMemo(() => buildReproManifestV8(sourcesA), [sourcesA]);
  const manifestB = useMemo(() => buildReproManifestV8(sourcesB), [sourcesB]);
  const diff = useMemo(
    () => compareReproManifests(manifestA, manifestB),
    [manifestA, manifestB]
  );

  const handleDownload = () => {
    const json = prettyJsonStringify(manifestA);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-release-8.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Build A vs. Build B" : "Build A vs. Build B"}
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 flex items-center gap-2 ${
              diff.reproducible ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {diff.reproducible ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{diff.reproducible ? "REPRODUCIBLE MATCH" : "HASH MISMATCH"}</span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            Mismatched artifacts: {diff.mismatchedCount} · aiDirectSigning=false
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Build A Root (SHA-256)" : "Root Build A (SHA-256)"}
          </div>
          <div className="font-mono text-xs text-slate-900 mt-1.5 truncate">
            {manifestA.manifestRootSha256}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            LF normalized · {manifestA.artifactCount} artifacts
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Build B Root (SHA-256)" : "Root Build B (SHA-256)"}
          </div>
          <div
            className={`font-mono text-xs mt-1.5 truncate ${
              diff.rootMatch ? "text-slate-900" : "text-red-700 font-semibold"
            }`}
          >
            {manifestB.manifestRootSha256}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {manifestB.schema}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            disabled={auditorMode}
            checked={injectTamperInBuildB}
            onChange={(e) => {
              if (!auditorMode) setInjectTamperInBuildB(e.target.checked);
            }}
          />
          <span>
            {t
              ? "Simulate 1-line drift in Build B (packages/shared/src/constants.ts)"
              : "Simulasi perbedaan 1 baris pada Build B (packages/shared/src/constants.ts)"}
          </span>
        </label>

        <button
          type="button"
          onClick={handleDownload}
          className="px-3 py-1.5 bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          {downloadLabel} (op-release/8.0)
        </button>
      </div>

      <div className="border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Artifact Hash Tree Comparison" : "Perbandingan Pohon Hash Artefak"}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Artifact Path</th>
                <th className="py-2.5 px-3 font-medium">Build A (SHA-256)</th>
                <th className="py-2.5 px-3 font-medium">Build B (SHA-256)</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {diff.diffs.map((d) => (
                <tr
                  key={d.path}
                  className={d.status !== "MATCH" ? "bg-red-50/60" : ""}
                >
                  <td className="py-2 px-4 font-mono text-[11px] text-slate-900 whitespace-nowrap">
                    {d.path}
                  </td>
                  <td className="py-2 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                    {d.sha256A ? `${d.sha256A.slice(0, 16)}…` : "—"}
                  </td>
                  <td className="py-2 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                    {d.sha256B ? `${d.sha256B.slice(0, 16)}…` : "—"}
                  </td>
                  <td
                    className={`py-2 px-4 font-mono text-[11px] font-semibold whitespace-nowrap ${
                      d.status === "MATCH" ? "text-emerald-700" : "text-red-700"
                    }`}
                  >
                    {d.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
