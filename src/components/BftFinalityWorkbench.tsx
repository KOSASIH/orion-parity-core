import { useMemo, useState } from "react";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import {
  type LanguageCode,
  sha256Hex,
} from "../../packages/shared/src/index.ts";
import {
  BFT_QUORUM_SIZE,
  BFT_VALIDATOR_COUNT,
  type BftCheckpointRecord,
  createValidatorVote,
  DEFAULT_BFT_VALIDATORS,
  runBftFinalityRound,
} from "../../packages/bft-finality/src/index.ts";

interface BftFinalityWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly epoch: number;
  readonly zkLineageRoot: string;
  readonly onlineValidators: ReadonlyArray<string>;
  readonly onToggleValidator: (validatorId: string) => void;
}

export function BftFinalityWorkbench({
  language,
  auditorMode,
  epoch,
  zkLineageRoot,
  onlineValidators,
  onToggleValidator,
}: BftFinalityWorkbenchProps) {
  const t = language === "EN";

  const [view, setView] = useState(1);
  const [injectEquivocation, setInjectEquivocation] = useState(false);
  const [taintPriorCheckpoint, setTaintPriorCheckpoint] = useState(false);
  const [attemptRevertToCb, setAttemptRevertToCb] = useState(false);
  const [injectAiVote, setInjectAiVote] = useState(false);

  const priorCheckpoint: BftCheckpointRecord | undefined = useMemo(() => {
    if (!taintPriorCheckpoint) return undefined;
    const baseVotes = DEFAULT_BFT_VALIDATORS.slice(0, 4).map((v) =>
      createValidatorVote({
        validatorId: v.validatorId,
        epoch: Math.max(0, epoch - 1),
        view: 0,
        proposedRootSha256: sha256Hex(`PRIOR-TAINTED-${epoch}`),
        provenanceClass: "NCB",
        diodeState: "TAINTED_EXCHANGE",
      })
    );
    return runBftFinalityRound({
      epoch: Math.max(0, epoch - 1),
      view: 0,
      votes: baseVotes,
    }).checkpoint;
  }, [epoch, taintPriorCheckpoint]);

  const round = useMemo(() => {
    const proposedClass =
      taintPriorCheckpoint && !attemptRevertToCb ? "NCB" : "CB";
    const proposedDiode =
      taintPriorCheckpoint && !attemptRevertToCb
        ? "TAINTED_EXCHANGE"
        : "LOCKED_INTERNAL";

    const votes: Array<Parameters<typeof runBftFinalityRound>[0]["votes"][number]> =
      onlineValidators.map((validatorId) =>
        createValidatorVote({
          validatorId,
          epoch,
          view,
          proposedRootSha256: zkLineageRoot,
          provenanceClass: proposedClass,
          diodeState: proposedDiode,
        })
      );

    if (injectEquivocation && onlineValidators.length > 0) {
      const targetId = onlineValidators[0] ?? "VAL-01-TREASURY";
      votes.push(
        createValidatorVote({
          validatorId: targetId,
          epoch,
          view,
          proposedRootSha256: sha256Hex(`CONFLICTING-ROOT-${epoch}-${view}`),
          provenanceClass: proposedClass,
          diodeState: proposedDiode,
        })
      );
    }

    if (injectAiVote) {
      const negativeFlagKey = "aiDirectSigning";
      const forgedBool = Boolean(1);
      votes.push({
        validatorId: "VAL-05-MERCHANT",
        epoch,
        view,
        proposedRootSha256: zkLineageRoot,
        provenanceClass: proposedClass,
        diodeState: proposedDiode,
        voteDigestSha256: "0".repeat(64),
        [negativeFlagKey]: forgedBool,
      } as (typeof votes)[number]);
    }

    return runBftFinalityRound({
      epoch,
      view,
      votes,
      priorCheckpoint,
    });
  }, [
    attemptRevertToCb,
    epoch,
    injectAiVote,
    injectEquivocation,
    onlineValidators,
    priorCheckpoint,
    taintPriorCheckpoint,
    view,
    zkLineageRoot,
  ]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Consensus Round Status" : "Status Putaran Konsensus"}
          </div>
          <div
            className={`font-mono text-sm font-semibold mt-1 flex items-center gap-2 ${
              round.ok ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {round.ok ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{round.status}</span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            Epoch {epoch} · View {view}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Active Honest Quorum (2f + 1)" : "Kuorum Jujur Aktif (2f + 1)"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {onlineValidators.length} / {BFT_VALIDATOR_COUNT}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {t ? `Required: ${BFT_QUORUM_SIZE} (f = 1)` : `Wajib: ${BFT_QUORUM_SIZE} (f = 1)`}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Finalized Root / Diode" : "Root Final / Dioda"}
          </div>
          <div className="font-mono text-xs text-slate-900 mt-1.5 truncate">
            {round.checkpoint
              ? round.checkpoint.finalizedRootSha256
              : round.error?.code ?? "HALTED"}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {round.checkpoint
              ? `${round.checkpoint.provenanceClass} · ${round.checkpoint.diodeState}`
              : "aiDirectSigning = false"}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-5 border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "Human / HSM Validator Slots" : "Slot Validator Manusia / HSM"}
            </h3>
            <button
              type="button"
              onClick={() => setView((v) => v + 1)}
              className="px-2.5 py-1 border border-slate-300 bg-white text-[11px] font-mono text-slate-700 hover:bg-slate-50"
            >
              {t ? "Next View" : "View Berikutnya"} ({view + 1})
            </button>
          </div>
          <div className="space-y-2">
            {DEFAULT_BFT_VALIDATORS.map((val) => {
              const online = onlineValidators.includes(val.validatorId);
              return (
                <button
                  key={val.validatorId}
                  type="button"
                  disabled={auditorMode}
                  onClick={() => onToggleValidator(val.validatorId)}
                  className={`w-full px-3 py-2.5 border text-left flex items-center justify-between text-xs transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                    online
                      ? "border-emerald-300 bg-emerald-50/50 text-slate-900"
                      : "border-slate-200 bg-slate-50 text-slate-500"
                  }`}
                >
                  <div>
                    <div className="font-mono font-medium">{val.validatorId}</div>
                    <div className="text-[11px] text-slate-500">{val.custodianRole}</div>
                  </div>
                  <span
                    className={`font-mono text-[11px] font-semibold ${
                      online ? "text-emerald-700" : "text-slate-400"
                    }`}
                  >
                    {online ? "ONLINE" : "OFFLINE"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="xl:col-span-7 space-y-4">
          <div className="border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "Fault & Equivocation Scenarios" : "Skenario Gangguan & Equivocation"}
            </h3>
            <div className="space-y-2.5 text-xs text-slate-700">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={injectEquivocation}
                  onChange={(e) => setInjectEquivocation(e.target.checked)}
                />
                <span>
                  {t
                    ? "Inject double-vote equivocation (ERR_BFT_EQUIVOCATION_DETECTED)"
                    : "Suntik equivocation suara ganda (ERR_BFT_EQUIVOCATION_DETECTED)"}
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={taintPriorCheckpoint}
                  onChange={(e) => setTaintPriorCheckpoint(e.target.checked)}
                />
                <span>
                  {t
                    ? "Prior finalized checkpoint carried TAINTED_EXCHANGE (NCB)"
                    : "Checkpoint final sebelumnya berstatus TAINTED_EXCHANGE (NCB)"}
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  disabled={!taintPriorCheckpoint}
                  checked={attemptRevertToCb}
                  onChange={(e) => setAttemptRevertToCb(e.target.checked)}
                />
                <span>
                  {t
                    ? "Attempt to revert tainted checkpoint back to CB (ERR_BFT_TAINT_REVERSION_BLOCKED)"
                    : "Coba kembalikan checkpoint tainted ke CB (ERR_BFT_TAINT_REVERSION_BLOCKED)"}
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={injectAiVote}
                  onChange={(e) => setInjectAiVote(e.target.checked)}
                />
                <span>
                  {t
                    ? "Inject forged AI-signed vote (aiDirectSigning=true -> ERR_AI_SIGNING_FORBIDDEN)"
                    : "Suntik suara AI palsu (aiDirectSigning=true -> ERR_AI_SIGNING_FORBIDDEN)"}
                </span>
              </label>
            </div>
          </div>

          {!round.ok && round.error ? (
            <div className="border border-red-200 bg-red-50 p-5 text-xs font-mono text-red-900 space-y-1.5">
              <div className="font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                <span>[{round.error.code}]</span>
              </div>
              <p className="leading-relaxed">{round.error.message}</p>
            </div>
          ) : (
            round.checkpoint && (
              <div className="border border-emerald-200 bg-emerald-50/70 p-5 text-xs font-mono text-emerald-950 space-y-2">
                <div className="font-semibold flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    {round.checkpoint.schema} · FINALIZED ({round.checkpoint.honestVotesCount}/5)
                  </span>
                </div>
                <div className="text-[11px] break-all text-emerald-900">
                  Digest: {round.checkpoint.checkpointDigestSha256}
                </div>
                <div className="text-[11px] text-emerald-800">
                  Signers: {round.checkpoint.signingValidators.join(", ")}
                </div>
                <div className="text-[11px] text-emerald-800">
                  Provenance: {round.checkpoint.provenanceClass} · {round.checkpoint.diodeState} · permanentlyTainted={String(round.checkpoint.permanentlyTainted)}
                </div>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
