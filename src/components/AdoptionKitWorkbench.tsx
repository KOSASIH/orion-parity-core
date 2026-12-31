import { useMemo, useState } from "react";
import { Check, CheckCircle2, Copy } from "lucide-react";
import type { LanguageCode } from "../../packages/shared/src/index.ts";
import {
  type AdoptionTargetStack,
  evaluateAdoptionChecklist,
  generateAdoptionSnippet,
} from "../../packages/adoption-kit/src/index.ts";
import type { VenueConformanceProfile } from "../../packages/conformance-suite/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

const STACKS: ReadonlyArray<{
  readonly id: AdoptionTargetStack;
  readonly label: string;
}> = [
  { id: "typescript-sdk", label: "TypeScript SDK" },
  { id: "rest-webhook", label: "REST Webhook Contract" },
  { id: "soroban-rust", label: "Soroban Rust Spec" },
];

export function AdoptionKitWorkbench({
  language,
  copyLabel,
  copiedLabel,
}: {
  readonly language: LanguageCode;
  readonly copyLabel: string;
  readonly copiedLabel: string;
}) {
  const t = language === "EN";
  const [stack, setStack] = useState<AdoptionTargetStack>("typescript-sdk");
  const [venueProfile, setVenueProfile] =
    useState<VenueConformanceProfile>("WALLET_PROVIDER_SDK");
  const [copied, setCopied] = useState(false);

  const snippet = useMemo(() => generateAdoptionSnippet(stack), [stack]);
  const checklist = useMemo(
    () => evaluateAdoptionChecklist(venueProfile),
    [venueProfile]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(snippet.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {STACKS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStack(s.id)}
                className={`px-3 py-1.5 text-xs font-medium border ${
                  stack === s.id
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="px-3 py-1.5 border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  {copiedLabel}
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  {copyLabel}
                </>
              )}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
          <span>{snippet.filename}</span>
          <span>
            aiDirectSigning={String(snippet.aiDirectSigning)} · sha256=
            {snippet.contentDigestSha256.slice(0, 16)}...
          </span>
        </div>

        <pre className="p-4 bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed">
          <code>{snippet.code}</code>
        </pre>
      </div>

      {/* Executable Compatibility Checklist */}
      <div className="border border-slate-200 bg-white divide-y divide-slate-100">
        <div className="px-5 py-3.5 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {t
                ? "Executable Compatibility Checklist (BigInt Score)"
                : "Daftar Periksa Kompatibilitas Eksekusi (Skor BigInt)"}
            </h2>
            <p className="text-[11px] font-mono text-slate-500 mt-0.5">
              {checklist.passedChecks}/{checklist.totalChecks} vectors · score=
              {checklist.scorePercent}% · {checklist.overallStatus}
            </p>
          </div>
          <select
            value={venueProfile}
            onChange={(e) =>
              setVenueProfile(e.target.value as VenueConformanceProfile)
            }
            className="px-2.5 py-1.5 border border-slate-200 bg-white text-xs font-mono text-slate-800"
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

        <div className="divide-y divide-slate-100">
          {checklist.checks.map((c) => (
            <div
              key={c.vectorId}
              className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2
                  className={`w-3.5 h-3.5 shrink-0 ${
                    c.passed ? "text-emerald-700" : "text-red-700"
                  }`}
                />
                <span className="font-mono text-[11px] text-slate-500 shrink-0">
                  {c.vectorId}
                </span>
                <span className="text-slate-800 truncate">{c.title}</span>
              </div>
              <span className="font-mono text-[11px] text-slate-500 shrink-0">
                {c.errorCode}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
