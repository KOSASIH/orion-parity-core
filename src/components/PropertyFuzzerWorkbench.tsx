import { useMemo, useState } from "react";
import { AlertTriangle, Play, ShieldCheck } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  type FuzzFaultMode,
  runPropertyFuzzer,
} from "../../packages/property-fuzzer/src/index.ts";

interface PropertyFuzzerWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly seedString: string;
  readonly iterations: number;
  readonly onUpdateConfig: (seed: string, iterations: number) => void;
}

const FAULT_MODES: ReadonlyArray<{ readonly id: FuzzFaultMode; readonly label: string }> = [
  { id: "NONE", label: "NONE (Expect 0 violations)" },
  { id: "INJECT_NCB_PROMOTION_LEAK", label: "INJECT_NCB_PROMOTION_LEAK" },
  { id: "INJECT_TAINT_STRIP", label: "INJECT_TAINT_STRIP" },
  { id: "INJECT_BOOK_IMBALANCE", label: "INJECT_BOOK_IMBALANCE" },
  { id: "INJECT_AI_SIGNING_TRUE", label: "INJECT_AI_SIGNING_TRUE" },
];

export function PropertyFuzzerWorkbench({
  language,
  auditorMode,
  seedString,
  iterations,
  onUpdateConfig,
}: PropertyFuzzerWorkbenchProps) {
  const t = language === "EN";
  const [draftSeed, setDraftSeed] = useState(seedString);
  const [draftIterations, setDraftIterations] = useState(String(iterations));
  const [faultMode, setFaultMode] = useState<FuzzFaultMode>("NONE");
  const [inputError, setInputError] = useState<string | null>(null);

  const report = useMemo(() => {
    let parsedSeed = 2026123107n;
    try {
      if (/^(0|[1-9][0-9]*)$/.test(seedString.trim())) {
        parsedSeed = BigInt(seedString.trim());
      }
    } catch {
      parsedSeed = 2026123107n;
    }
    const clampedIter = Math.max(10, Math.min(5000, iterations));
    return runPropertyFuzzer({
      seed: parsedSeed,
      iterations: clampedIter,
      faultMode,
    });
  }, [faultMode, iterations, seedString]);

  const handleRun = () => {
    if (auditorMode) return;
    const cleanSeed = draftSeed.trim();
    if (!/^(0|[1-9][0-9]*)$/.test(cleanSeed)) {
      setInputError(
        t
          ? "Seed must be a non-negative base-10 integer."
          : "Seed harus berupa bilangan bulat non-negatif basis 10."
      );
      return;
    }
    const iterNum = parseInt(draftIterations.trim(), 10);
    if (!/^[1-9][0-9]*$/.test(draftIterations.trim()) || iterNum < 10 || iterNum > 5000) {
      setInputError(
        t
          ? "Iterations must be an integer between 10 and 5000."
          : "Jumlah iterasi harus bilangan bulat antara 10 dan 5000."
      );
      return;
    }
    setInputError(null);
    onUpdateConfig(cleanSeed, iterNum);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Fuzz Run Verdict" : "Putusan Uji Fuzz"}
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 flex items-center gap-2 ${
              report.passed ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {report.passed ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{report.passed ? "PASS (0 VIOLATIONS)" : "COUNTEREXAMPLE FOUND"}</span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {report.iterationsExecuted} / {report.iterationsRequested} cases · aiDirectSigning=false
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Seed & PRNG Engine" : "Seed & Mesin PRNG"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1 truncate">
            {report.seed}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            SplitMix64 (pure BigInt)
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Transcript Digest (SHA-256)" : "Digest Transkrip (SHA-256)"}
          </div>
          <div className="font-mono text-xs text-slate-900 mt-1.5 truncate">
            {report.transcriptDigestSha256}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {report.schema}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Fuzzer Controls" : "Kontrol Fuzzer"}
          </h3>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-600">
              {t ? "BigInt Seed" : "Seed BigInt"}
            </label>
            <input
              type="text"
              disabled={auditorMode}
              value={draftSeed}
              onChange={(e) => setDraftSeed(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-200 font-mono text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-400"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-600">
              {t ? "Iterations (10–5000)" : "Iterasi (10–5000)"}
            </label>
            <input
              type="text"
              disabled={auditorMode}
              value={draftIterations}
              onChange={(e) => setDraftIterations(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-200 font-mono text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-400"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-600">
              {t ? "Fault Injection Mode" : "Mode Injeksi Gangguan"}
            </label>
            <select
              disabled={auditorMode}
              value={faultMode}
              onChange={(e) => setFaultMode(e.target.value as FuzzFaultMode)}
              className="w-full px-3 py-1.5 border border-slate-200 bg-white font-mono text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-400"
            >
              {FAULT_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {inputError && (
            <div className="text-[11px] font-mono text-red-700 bg-red-50 border border-red-200 p-2">
              {inputError}
            </div>
          )}

          <button
            type="button"
            disabled={auditorMode}
            onClick={handleRun}
            className="w-full py-2 px-3 bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" />
            {t ? "Apply Seed & Re-Run" : "Terapkan Seed & Jalankan Ulang"}
          </button>
        </div>

        <div className="xl:col-span-8 space-y-6">
          <div className="border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                {t ? "Observed Operation & Invariant Counters" : "Penghitung Operasi & Invarian"}
              </h3>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 divide-x divide-y divide-slate-100 text-xs">
              {[
                ["Internal CB Clears", report.counters.internalClears],
                ["External Exchange Hops", report.counters.externalHops],
                ["Split Transfers", report.counters.splits],
                ["CB Merges", report.counters.mergesWithCb],
                ["NCB Dust Merges (>= 1n)", report.counters.mergesWithNcbDust],
                ["Promotions Blocked", report.counters.promotionAttemptsBlocked],
                ["Quorum Shortfalls Blocked", report.counters.quorumShortfallsBlocked],
                ["Reserve Checks", report.counters.reserveMutationsChecked],
                ["Circuit Breakers Tripped", report.counters.circuitBreakersTripped],
              ].map(([label, val]) => (
                <div key={String(label)} className="p-3.5">
                  <div className="text-[11px] text-slate-500">{label}</div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-0.5">
                    {String(val)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {report.counterexample ? (
            <div className="border border-red-200 bg-red-50/40 overflow-hidden">
              <div className="px-5 py-3 border-b border-red-200 bg-red-50 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-mono font-semibold text-red-900">
                  [{report.counterexample.invariantName}] {t ? "Minimal Shrunk Counterexample" : "Contoh Balik Minimal"}
                </span>
                <span className="text-[11px] font-mono text-red-800">
                  {report.counterexample.originalStepCount} steps → {report.counterexample.shrunkStepCount} step(s)
                </span>
              </div>
              <pre className="p-4 text-[11px] font-mono text-slate-800 overflow-x-auto max-h-80 leading-relaxed">
                {prettyJsonStringify(report.counterexample)}
              </pre>
            </div>
          ) : (
            <div className="border border-emerald-200 bg-emerald-50/50 p-4 text-xs text-emerald-900">
              {t
                ? "All four core invariants held across every randomized trace: zero NCB → CB promotions, total taint on >= 1n μPI NCB dust, balanced double-entry books, and aiDirectSigning === false. Switch Fault Injection Mode to inspect the delta shrinker."
                : "Keempat invarian inti terpenuhi di seluruh jejak acak: nol promosi NCB → CB, taint penuh saat debu NCB >= 1n μPI masuk, buku ganda seimbang, dan aiDirectSigning === false. Ubah Mode Injeksi Gangguan untuk memeriksa delta shrinker."}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
