import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, ShieldAlert } from "lucide-react";
import {
  formatMicroPi,
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  createInitialProofBridgeState,
  createSampleBridgeClaims,
  verifyCrossBookInclusionProof,
} from "../../packages/proof-bridge/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface Props {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly replayAttempted: boolean;
  readonly onToggleReplay: (next: boolean) => void;
  readonly downloadLabel: string;
}

type BridgeScenario =
  | "CLEAN"
  | "REPLAY_NULLIFIER"
  | "SUPPLY_MISMATCH"
  | "PROMOTE_NCB_TO_CB"
  | "FORGED_AI";

export function ProofBridgeWorkbench({
  language,
  auditorMode,
  replayAttempted,
  onToggleReplay,
  downloadLabel,
}: Props) {
  const t = language === "EN";
  const [scenario, setScenario] = useState<BridgeScenario>(
    replayAttempted ? "REPLAY_NULLIFIER" : "CLEAN"
  );

  const handleSelectScenario = (next: BridgeScenario) => {
    setScenario(next);
    if (!auditorMode) {
      onToggleReplay(next === "REPLAY_NULLIFIER");
    }
  };

  const outcome = useMemo(() => {
    const { committedRootSha256, cbClaim, ncbClaim } = createSampleBridgeClaims();
    let state = createInitialProofBridgeState();
    const receipts = [];
    try {
      const r1 = verifyCrossBookInclusionProof(state, cbClaim);
      state = r1.nextState;
      receipts.push(r1.receipt);

      const r2 = verifyCrossBookInclusionProof(state, ncbClaim);
      state = r2.nextState;
      receipts.push(r2.receipt);

      if (scenario === "REPLAY_NULLIFIER") {
        verifyCrossBookInclusionProof(state, cbClaim);
      } else if (scenario === "SUPPLY_MISMATCH") {
        verifyCrossBookInclusionProof(createInitialProofBridgeState(), {
          ...cbClaim,
          claimedAmountMicroPi: "1500001",
        });
      } else if (scenario === "PROMOTE_NCB_TO_CB") {
        verifyCrossBookInclusionProof(createInitialProofBridgeState(), {
          ...ncbClaim,
          claimedProvenance: "CB",
        });
      } else if (scenario === "FORGED_AI") {
        const negativeFlagKey = "aiDirectSigning";
        const forgedBool = Boolean(1);
        verifyCrossBookInclusionProof(createInitialProofBridgeState(), {
          ...cbClaim,
          [negativeFlagKey]: forgedBool,
        });
      }

      return { ok: true as const, committedRootSha256, state, receipts };
    } catch (err) {
      return {
        ok: false as const,
        committedRootSha256,
        state,
        receipts,
        errorCode:
          err instanceof Error && "code" in err
            ? String((err as { code?: string }).code)
            : "ERR_BRIDGE",
        message: err instanceof Error ? err.message : "Bridge proof rejected",
      };
    }
  }, [scenario]);

  const handleDownload = () => {
    const blob = new Blob([prettyJsonStringify(outcome.receipts)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-proof-bridge-17.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Inclusion Proof Verdict" : "Putusan Bukti Inklusi"}
            </span>
            <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 ${
              outcome.ok ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {outcome.ok ? "VERIFIED (2 books isolated)" : "REJECTED"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {outcome.ok ? "doubleCountPrevented: true" : outcome.errorCode}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Verified CB / NCB Volume" : "Volume CB / NCB Terverifikasi"}
          </div>
          <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-1">
            {formatMicroPi(outcome.state.cbVerifiedVolumeMicroPi, 6)} /{" "}
            {formatMicroPi(outcome.state.ncbVerifiedVolumeMicroPi, 6)}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            nullifiers: {String(outcome.state.spentNullifiers.length)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Committed Merkle Root" : "Root Merkle Berkomitmen"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {outcome.committedRootSha256}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            AI_DIRECT_SIGNING: false
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-5 flex flex-wrap items-center gap-2">
        {(
          [
            ["CLEAN", t ? "Clean Proofs" : "Bukti Bersih"],
            ["REPLAY_NULLIFIER", t ? "Replay Nullifier" : "Replay Nullifier"],
            ["SUPPLY_MISMATCH", t ? "Supply Mismatch (+1 μPI)" : "Selisih Pasokan (+1 μPI)"],
            ["PROMOTE_NCB_TO_CB", t ? "Attempt NCB → CB" : "Coba NCB → CB"],
            ["FORGED_AI", t ? "Test Forged AI Signing" : "Uji AI Signing Palsu"],
          ] as const
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            onClick={() => handleSelectScenario(mode)}
            className={`px-3 py-1.5 border text-xs font-medium flex items-center gap-1 ${
              scenario === mode
                ? mode === "CLEAN"
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-red-700 bg-red-700 text-white"
                : mode === "CLEAN"
                  ? "border-slate-200 bg-slate-50 text-slate-800"
                  : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            {mode !== "CLEAN" && <AlertTriangle className="w-3.5 h-3.5" />}
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={handleDownload}
          className="ml-auto px-3 py-1.5 border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          {downloadLabel}
        </button>
      </div>

      {!outcome.ok && (
        <div className="border border-red-200 bg-red-50 p-4 text-xs text-red-900 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-mono font-semibold">{outcome.errorCode}</div>
            <div className="mt-0.5">{outcome.message}</div>
          </div>
        </div>
      )}

      <div className="border border-slate-200 bg-white divide-y divide-slate-100 text-xs">
        {outcome.receipts.map((r) => (
          <div key={r.claimId} className="p-4 space-y-1">
            <div className="flex flex-wrap items-center gap-2 font-mono font-semibold text-slate-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>{r.claimId}</span>
              <span className="text-slate-500 font-normal">
                {r.sourceProject} · {r.verifiedProvenance} · {r.amountMicroPi} μPI
              </span>
            </div>
            <div className="font-mono text-[11px] text-slate-600 truncate">
              nullifier: {r.nullifierHex}
            </div>
            <div className="font-mono text-[11px] text-slate-600 truncate">
              receipt: {r.receiptDigestSha256}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
