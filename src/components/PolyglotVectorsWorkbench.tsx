import { useMemo, useState } from "react";
import { Check, Copy, Download, ShieldCheck } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  generatePolyglotVectorsV7,
  type VerifierTargetLanguage,
  verifyPolyglotVectorsDigest,
} from "../../packages/polyglot-vectors/src/index.ts";

interface PolyglotVectorsWorkbenchProps {
  readonly language: LanguageCode;
  readonly copyLabel: string;
  readonly copiedLabel: string;
  readonly downloadLabel: string;
}

export function PolyglotVectorsWorkbench({
  language,
  copyLabel,
  copiedLabel,
  downloadLabel,
}: PolyglotVectorsWorkbenchProps) {
  const t = language === "EN";
  const [activeSpecLang, setActiveSpecLang] =
    useState<VerifierTargetLanguage>("rust");
  const [copied, setCopied] = useState(false);

  const bundle = useMemo(() => generatePolyglotVectorsV7(), []);
  const verification = useMemo(
    () => verifyPolyglotVectorsDigest(bundle),
    [bundle]
  );

  const activeSpec =
    bundle.languageSpecs.find((s) => s.language === activeSpecLang) ??
    bundle.languageSpecs[0];

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(prettyJsonStringify(bundle));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const handleExportJson = () => {
    const json = prettyJsonStringify(bundle);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-vectors-7.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Bundle Digest Verification" : "Verifikasi Digest Bundel"}
          </div>
          <div className="font-mono text-base font-semibold text-emerald-700 mt-1 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{verification.valid ? "DETERMINISTIC VALID" : "INVALID"}</span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {bundle.schema} · aiDirectSigning=false
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Exported Fixtures" : "Fixture yang Diekspor"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {bundle.lineageVectors.length +
              bundle.mathVectors.length +
              bundle.envelopeVectors.length}{" "}
            vectors
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            Rust · Go · Python · Kotlin
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Canonical SHA-256 Digest" : "Digest SHA-256 Kanonis"}
          </div>
          <div className="font-mono text-xs text-slate-900 mt-1.5 truncate">
            {bundle.contentDigestSha256}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {bundle.canonicalTimestampIso}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleExportJson}
          className="px-3 py-1.5 bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          {downloadLabel} (op-vectors/7.0)
        </button>
        <button
          type="button"
          onClick={() => void handleCopyJson()}
          className="px-3 py-1.5 border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 flex items-center gap-1.5"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? copiedLabel : copyLabel}
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-6 border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "Reference Verifier Pseudocode" : "Pseudocode Verifier Referensi"}
            </h3>
            <div className="inline-flex border border-slate-200 bg-slate-50 p-0.5">
              {bundle.languageSpecs.map((spec) => (
                <button
                  key={spec.language}
                  type="button"
                  onClick={() => setActiveSpecLang(spec.language)}
                  className={`px-2 py-1 text-[11px] font-mono ${
                    activeSpecLang === spec.language
                      ? "bg-white text-slate-900 font-semibold shadow-xs"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {spec.displayName}
                </button>
              ))}
            </div>
          </div>
          {activeSpec && (
            <div className="p-4 space-y-2">
              <div className="text-[11px] font-mono text-slate-500">
                BigInt: {activeSpec.bigIntType} · SHA-256: {activeSpec.sha256CrateOrStdlib}
              </div>
              <pre className="p-3.5 bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed">
                {activeSpec.pseudocodeSpec}
              </pre>
            </div>
          )}
        </div>

        <div className="xl:col-span-6 space-y-6">
          <div className="border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                {t ? "Lineage Tag Vectors" : "Vektor Tag Silsilah"}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2 px-4 font-medium">ID</th>
                    <th className="py-2 px-3 font-medium">Origin / Dust</th>
                    <th className="py-2 px-4 font-medium">Expected Verdict</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bundle.lineageVectors.map((v) => (
                    <tr key={v.id}>
                      <td className="py-2 px-4 font-mono text-[11px] text-slate-900 whitespace-nowrap">
                        {v.id}
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {v.originClass} / +{v.mixedNcbDustMicroPi}n
                      </td>
                      <td className="py-2 px-4 font-mono text-[11px] font-semibold text-slate-800 whitespace-nowrap">
                        {v.expectedVerdict}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                {t ? "BigInt Micro-Unit Math Vectors" : "Vektor Matematika Unit Mikro BigInt"}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2 px-4 font-medium">ID</th>
                    <th className="py-2 px-3 font-medium text-right">μPI → μUSD</th>
                    <th className="py-2 px-4 font-medium">BPS / Breaker</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bundle.mathVectors.map((v) => (
                    <tr key={v.id}>
                      <td className="py-2 px-4 font-mono text-[11px] text-slate-900 whitespace-nowrap">
                        {v.id}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-[11px] text-right text-slate-700 whitespace-nowrap">
                        {v.amountMicroPi} → {v.expectedUsdMicro}
                      </td>
                      <td
                        className={`py-2 px-4 font-mono text-[11px] font-semibold whitespace-nowrap ${
                          v.expectedFiatPayoutAllowed
                            ? "text-emerald-700"
                            : "text-red-700"
                        }`}
                      >
                        {v.reserveCoverageBps} · {v.expectedCircuitBreakerState}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
