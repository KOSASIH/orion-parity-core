import { useMemo, useState } from "react";
import { AlertTriangle, Lock, ShieldAlert, Unlock } from "lucide-react";
import type { LanguageCode } from "../../packages/shared/src/index.ts";
import {
  completeUnfreeze,
  createInitialFreezeGovernorState,
  startTimelockCooldown,
  triggerEmergencyFreeze,
} from "../../packages/freeze-governor/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface Props {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly timelockDurationEpochs: number;
  readonly reserveBps: string;
  readonly onUpdateConfig: (next: {
    readonly timelockDurationEpochs: number;
    readonly reserveBps: string;
  }) => void;
}

type GovernorAction =
  | "NORMAL_RECOVERY"
  | "QUORUM_SHORTFALL"
  | "EARLY_UNFREEZE"
  | "LOW_RESERVE_BLOCK"
  | "FORGED_AI";

export function FreezeGovernorWorkbench({
  language,
  auditorMode,
  timelockDurationEpochs,
  reserveBps,
  onUpdateConfig,
}: Props) {
  const t = language === "EN";
  const [action, setAction] = useState<GovernorAction>("EARLY_UNFREEZE");
  const [durationDraft, setDurationDraft] = useState(String(timelockDurationEpochs));
  const [reserveDraft, setReserveDraft] = useState(reserveBps);

  const handleApply = () => {
    if (auditorMode) return;
    const parsedDuration = Math.max(1, Number.parseInt(durationDraft, 10) || 3);
    const cleanedReserve = reserveDraft.replace(/[^0-9]/g, "") || "10250";
    onUpdateConfig({
      timelockDurationEpochs: parsedDuration,
      reserveBps: cleanedReserve,
    });
  };

  const outcome = useMemo(() => {
    const approvers = ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"];
    let state = createInitialFreezeGovernorState({
      epoch: 17,
      timelockDurationEpochs,
      wallUnixSec: 1_798_900_000n,
    });
    const history: string[] = [
      `ep 17 seq 0 → ${state.phase} (timelock=${String(timelockDurationEpochs)} epochs)`,
    ];
    try {
      state = triggerEmergencyFreeze(state, {
        reason: "RESERVE_BREACH",
        epoch: 17,
        sequence: 1,
        wallUnixSec: 1_798_900_010n,
      });
      history.push(`ep 17 seq 1 → ${state.phase} (reason=RESERVE_BREACH)`);

      if (action === "QUORUM_SHORTFALL") {
        startTimelockCooldown(state, {
          approverIds: ["HSM-01-TREASURY", "HSM-02-CLEARING"],
          epoch: 17,
          sequence: 2,
          wallUnixSec: 1_798_900_020n,
        });
      }

      state = startTimelockCooldown(state, {
        approverIds: approvers,
        epoch: 17,
        sequence: 2,
        wallUnixSec: 1_798_900_020n,
      });
      history.push(
        `ep 17 seq 2 → ${state.phase} (unlockEligible=ep ${String(state.unlockEligibleEpoch)})`
      );

      if (action === "EARLY_UNFREEZE") {
        completeUnfreeze(state, {
          approverIds: approvers,
          reserveCoverageBps: reserveBps,
          epoch: 17 + Math.max(0, timelockDurationEpochs - 1),
          sequence: 1,
          wallUnixSec: 1_798_900_120n,
        });
      } else if (action === "LOW_RESERVE_BLOCK") {
        completeUnfreeze(state, {
          approverIds: approvers,
          reserveCoverageBps: "9999",
          epoch: 17 + timelockDurationEpochs,
          sequence: 1,
          wallUnixSec: 1_798_900_220n,
        });
      } else if (action === "FORGED_AI") {
        const negativeFlagKey = "aiDirectSigning";
        const forgedBool = Boolean(1);
        completeUnfreeze(state, {
          approverIds: approvers,
          reserveCoverageBps: reserveBps,
          epoch: 17 + timelockDurationEpochs,
          sequence: 1,
          wallUnixSec: 1_798_900_220n,
          [negativeFlagKey]: forgedBool,
        });
      }

      state = completeUnfreeze(state, {
        approverIds: approvers,
        reserveCoverageBps: reserveBps,
        epoch: 17 + timelockDurationEpochs,
        sequence: 1,
        wallUnixSec: 1_798_900_220n,
      });
      history.push(
        `ep ${String(state.clock.epoch)} seq 1 → ${state.phase} (reserve=${reserveBps} bps)`
      );

      return { ok: true as const, state, history };
    } catch (err) {
      return {
        ok: false as const,
        state,
        history,
        errorCode:
          err instanceof Error && "code" in err
            ? String((err as { code?: string }).code)
            : "ERR_FREEZE",
        message: err instanceof Error ? err.message : "Freeze transition rejected",
      };
    }
  }, [action, reserveBps, timelockDurationEpochs]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Governor Phase" : "Fase Gubernur"}
            </span>
            <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 flex items-center gap-1.5 ${
              outcome.ok ? "text-emerald-700" : "text-amber-800"
            }`}
          >
            {outcome.ok ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            {outcome.state.phase}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {outcome.ok ? "3-of-5 human/hardware quorum" : outcome.errorCode}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Timelock & Reserve Gate" : "Timelock & Gerbang Cadangan"}
          </div>
          <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-1">
            +{String(timelockDurationEpochs)} epochs · {reserveBps} bps
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            MIN_RESERVE_BPS: 10000
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "State Digest SHA-256" : "Digest Status SHA-256"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {outcome.state.stateDigestSha256}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            AI_DIRECT_SIGNING: false
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["NORMAL_RECOVERY", t ? "Full Recovery Cycle" : "Siklus Pemulihan Penuh"],
              ["QUORUM_SHORTFALL", t ? "Test 2-of-5 Shortfall" : "Uji Kurang 2-dari-5"],
              ["EARLY_UNFREEZE", t ? "Test Early Unfreeze" : "Uji Pencairan Dini"],
              ["LOW_RESERVE_BLOCK", t ? "Test 9,999 bps Block" : "Uji Blokir 9.999 bps"],
              ["FORGED_AI", t ? "Test Forged AI Signing" : "Uji AI Signing Palsu"],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setAction(mode)}
              className={`px-3 py-1.5 border text-xs font-medium flex items-center gap-1 ${
                action === mode
                  ? mode === "NORMAL_RECOVERY"
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-red-700 bg-red-700 text-white"
                  : mode === "NORMAL_RECOVERY"
                    ? "border-slate-200 bg-slate-50 text-slate-800"
                    : "border-amber-200 bg-amber-50 text-amber-900"
              }`}
            >
              {mode !== "NORMAL_RECOVERY" && <AlertTriangle className="w-3.5 h-3.5" />}
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-slate-100">
          <label className="text-xs text-slate-600 space-y-1">
            <span className="block">{t ? "Timelock Epochs" : "Durasi Timelock (Epoch)"}</span>
            <input
              type="number"
              min={1}
              max={100}
              disabled={auditorMode}
              value={durationDraft}
              onChange={(e) => setDurationDraft(e.target.value)}
              className="w-28 px-2.5 py-1.5 border border-slate-300 font-mono text-xs disabled:bg-slate-100"
            />
          </label>
          <label className="text-xs text-slate-600 space-y-1">
            <span className="block">{t ? "Recovery Reserve (bps)" : "Cadangan Pemulihan (bps)"}</span>
            <input
              type="text"
              disabled={auditorMode}
              value={reserveDraft}
              onChange={(e) => setReserveDraft(e.target.value)}
              className="w-32 px-2.5 py-1.5 border border-slate-300 font-mono text-xs disabled:bg-slate-100"
            />
          </label>
          <button
            type="button"
            disabled={auditorMode}
            onClick={handleApply}
            className="px-3 py-1.5 border border-slate-900 bg-slate-900 text-white text-xs font-medium disabled:opacity-40"
          >
            {t ? "Apply Parameters" : "Terapkan Parameter"}
          </button>
        </div>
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

      <div className="border border-slate-200 bg-white divide-y divide-slate-100 text-xs font-mono">
        {outcome.history.map((line, i) => (
          <div key={i} className="px-4 py-2.5 text-slate-700">
            {line}
          </div>
        ))}
      </div>
    </div>
  );
}
