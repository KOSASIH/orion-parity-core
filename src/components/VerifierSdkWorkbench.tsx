import { useMemo, useState } from "react";
import { Ban, Play, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  type DualLedgerState,
} from "../../packages/dual-ledger/src/index.ts";
import {
  type OpEnvelopeV1,
} from "../../packages/pq-attest/src/index.ts";
import {
  type DepositTagInput,
  reconcileDualBooks,
  type SdkVerificationResult,
  verifyDepositTag,
  verifyEnvelopeDigest,
} from "../../packages/verifier-sdk/src/index.ts";

interface VerifierSdkWorkbenchProps {
  readonly language: LanguageCode;
  readonly ledger: DualLedgerState;
  readonly activeEnvelope: OpEnvelopeV1;
  readonly activeZkRoot: string;
}

type FixturePresetKey =
  | "CB_CLEAN"
  | "MIXED_1_MICRO_NCB"
  | "NCB_PROMOTION_ATTACK"
  | "RESERVE_CLIFF_9999"
  | "ACTIVE_ENVELOPE"
  | "FORGED_AI_ENVELOPE";

export function VerifierSdkWorkbench({
  language,
  ledger,
  activeEnvelope,
  activeZkRoot,
}: VerifierSdkWorkbenchProps) {
  const t = language === "EN";

  const makePresetPayload = (key: FixturePresetKey): string => {
    switch (key) {
      case "CB_CLEAN":
        return prettyJsonStringify({
          mode: "SIMULATION / SANDBOX",
          schema: "op-envelope/1.0",
          epoch: activeEnvelope.epoch,
          provenanceClass: "CB",
          diodeState: "LOCKED_INTERNAL",
          amountMicroPi: "1000000",
          ncbComponentMicroPi: "0",
          reserveCoverageBps: "10500",
          circuitBreakerState: "CLOSED",
          zkLineageRoot: activeZkRoot,
          aiDirectSigning: false,
        });
      case "MIXED_1_MICRO_NCB":
        return prettyJsonStringify({
          mode: "SIMULATION / SANDBOX",
          schema: "op-envelope/1.0",
          epoch: activeEnvelope.epoch,
          provenanceClass: "CB",
          diodeState: "LOCKED_INTERNAL",
          amountMicroPi: "1000000",
          ncbComponentMicroPi: "1",
          reserveCoverageBps: "10500",
          circuitBreakerState: "CLOSED",
          zkLineageRoot: activeZkRoot,
          aiDirectSigning: false,
        });
      case "NCB_PROMOTION_ATTACK":
        return prettyJsonStringify({
          mode: "SIMULATION / SANDBOX",
          schema: "op-envelope/1.0",
          epoch: activeEnvelope.epoch,
          provenanceClass: "NCB",
          diodeState: "TAINTED_EXCHANGE",
          requestedTargetClass: "CB",
          amountMicroPi: "5000000",
          ncbComponentMicroPi: "5000000",
          reserveCoverageBps: "11000",
          circuitBreakerState: "CLOSED",
          zkLineageRoot: activeZkRoot,
          aiDirectSigning: false,
        });
      case "RESERVE_CLIFF_9999":
        return prettyJsonStringify({
          mode: "SIMULATION / SANDBOX",
          schema: "op-envelope/1.0",
          epoch: activeEnvelope.epoch,
          provenanceClass: "CB",
          diodeState: "LOCKED_INTERNAL",
          amountMicroPi: "1000000",
          ncbComponentMicroPi: "0",
          reserveCoverageBps: "9999",
          circuitBreakerState: "CIRCUIT_BREAKER_OPEN",
          zkLineageRoot: activeZkRoot,
          aiDirectSigning: false,
        });
      case "ACTIVE_ENVELOPE":
        return prettyJsonStringify(activeEnvelope);
      case "FORGED_AI_ENVELOPE": {
        const negativeFlagKey = "aiDirectSigning";
        const forgedBool = Boolean(1);
        return prettyJsonStringify({
          ...activeEnvelope,
          quorum: {
            ...activeEnvelope.quorum,
            [negativeFlagKey]: forgedBool,
          },
        });
      }
    }
  };

  const [selectedPreset, setSelectedPreset] = useState<FixturePresetKey>("MIXED_1_MICRO_NCB");
  const [payloadText, setPayloadText] = useState<string>(() =>
    makePresetPayload("MIXED_1_MICRO_NCB")
  );
  const [runCounter, setRunCounter] = useState(0);

  const verdict: SdkVerificationResult = useMemo(() => {
    void runCounter;
    const trimmed = payloadText.trim();
    if (trimmed.toLowerCase().startsWith("x-orion-")) {
      return verifyDepositTag(trimmed);
    }
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (parsed && parsed.schema === "op-envelope/1.0" && parsed.quorum) {
        return verifyEnvelopeDigest(parsed as unknown as OpEnvelopeV1);
      }
      return verifyDepositTag(parsed as unknown as DepositTagInput);
    } catch {
      return verifyEnvelopeDigest(trimmed);
    }
  }, [payloadText, runCounter]);

  const bookRecon = useMemo(() => reconcileDualBooks(ledger), [ledger]);

  const verdictStyle =
    verdict.verdict === "ALLOW_INTERNAL_CB"
      ? "bg-emerald-50 border-emerald-300 text-emerald-900"
      : verdict.verdict === "ROUTE_MARKET_NCB"
        ? "bg-amber-50 border-amber-300 text-amber-900"
        : "bg-red-50 border-red-300 text-red-900";

  const VerdictIcon =
    verdict.verdict === "ALLOW_INTERNAL_CB"
      ? ShieldCheck
      : verdict.verdict === "ROUTE_MARKET_NCB"
        ? ShieldAlert
        : Ban;

  const presets: ReadonlyArray<{ key: FixturePresetKey; label: string }> = [
    { key: "CB_CLEAN", label: "Clean CB" },
    { key: "MIXED_1_MICRO_NCB", label: "CB + 1n μPI NCB" },
    { key: "NCB_PROMOTION_ATTACK", label: "NCB→CB Attack" },
    { key: "RESERVE_CLIFF_9999", label: "9,999 bps Deficit" },
    { key: "ACTIVE_ENVELOPE", label: "Active op-envelope" },
    { key: "FORGED_AI_ENVELOPE", label: "Forged AI Sign" },
  ];

  return (
    <div className="space-y-6">
      <div className="border border-slate-200 bg-white">
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center gap-1.5">
          {presets.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => {
                setSelectedPreset(p.key);
                setPayloadText(makePresetPayload(p.key));
              }}
              className={`px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                selectedPreset === p.key
                  ? "bg-blue-900 text-white"
                  : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-slate-200">
          <div className="xl:col-span-7 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-900">
                {t
                  ? "Deposit Tag / op-envelope/1.0 JSON or Header Input"
                  : "Input Tag Deposit / JSON op-envelope/1.0 atau Header"}
              </label>
              <button
                type="button"
                onClick={() => setRunCounter((c) => c + 1)}
                className="px-3 py-1 bg-blue-900 text-white text-xs font-medium flex items-center gap-1.5 hover:bg-blue-800 whitespace-nowrap"
              >
                <Play className="w-3 h-3" />
                {t ? "Verify" : "Verifikasi"}
              </button>
            </div>
            <textarea
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              rows={13}
              spellCheck={false}
              className="w-full p-3 border border-slate-300 bg-slate-950 text-slate-100 font-mono text-[11px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-900"
            />
          </div>

          <div className="xl:col-span-5 p-5 space-y-4">
            <div className={`p-4 border flex items-start gap-3 ${verdictStyle}`}>
              <VerdictIcon className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-1">
                <div className="font-mono text-xs font-bold break-all">
                  {verdict.verdict}
                </div>
                <p className="text-xs opacity-90">{verdict.reason}</p>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between gap-3 border-b border-slate-100 pb-1.5">
                <span className="text-slate-500">allowed</span>
                <span className="font-mono font-semibold text-slate-900">
                  {String(verdict.allowed)}
                </span>
              </div>
              <div className="flex justify-between gap-3 border-b border-slate-100 pb-1.5">
                <span className="text-slate-500">aiDirectSigning</span>
                <span className="font-mono font-semibold text-slate-900">
                  {String(verdict.aiDirectSigning)}
                </span>
              </div>
              <div className="flex justify-between gap-3 border-b border-slate-100 pb-1.5">
                <span className="text-slate-500">elapsedMs</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {verdict.elapsedMs} ms
                </span>
              </div>
              <div className="border-b border-slate-100 pb-2">
                <div className="text-slate-500 mb-1">
                  verificationDigestSha256
                </div>
                <div className="font-mono text-[11px] text-slate-900 break-all">
                  {verdict.verificationDigestSha256}
                </div>
              </div>
            </div>

            <div className="pt-1 space-y-1.5">
              <div className="text-xs font-semibold text-slate-900">
                {t ? "Verdict Details" : "Detail Putusan"}
              </div>
              {Object.entries(verdict.details).map(([k, v]) => (
                <div
                  key={k}
                  className="flex justify-between gap-3 text-[11px] font-mono border-b border-slate-50 pb-1"
                >
                  <span className="text-slate-500 shrink-0">{k}</span>
                  <span className="text-slate-900 truncate">{v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-slate-900">
            reconcileDualBooks() — {t ? "Live Ledger Check" : "Pemeriksaan Buku Besar Aktif"}
          </div>
          <p className="text-xs text-slate-500 mt-0.5 font-mono">
            {bookRecon.verdict} · entries={bookRecon.details.entryCount ?? "0"} · chainValid=
            {bookRecon.details.chainValid ?? "false"}
          </p>
        </div>
        <span className="font-mono text-xs font-semibold text-emerald-700">
          {bookRecon.allowed ? "RECONCILED" : "FAILED"}
        </span>
      </div>
    </div>
  );
}
