import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, ShieldAlert } from "lucide-react";
import type { LanguageCode } from "../../packages/shared/src/index.ts";
import {
  createInitialClockGuardState,
  verifyMonotonicEpochEvent,
} from "../../packages/epoch-clock-guard/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface Props {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly maxBackwardSkewSec: string;
  readonly onUpdateSkew: (skew: string) => void;
}

type EventScenario = "ADVANCE_OK" | "CLOCK_ROLLBACK" | "STALE_EPOCH" | "OUT_OF_ORDER_SEQ";

export function EpochClockGuardWorkbench({
  language,
  auditorMode,
  maxBackwardSkewSec,
  onUpdateSkew,
}: Props) {
  const t = language === "EN";
  const [scenario, setScenario] = useState<EventScenario>("ADVANCE_OK");

  const outcome = useMemo(() => {
    let skew = 0n;
    try {
      skew = BigInt(maxBackwardSkewSec);
    } catch {
      skew = 0n;
    }

    const base = verifyMonotonicEpochEvent(
      createInitialClockGuardState({
        epoch: 16,
        sequence: 0,
        wallUnixSec: 1_798_800_000n,
        logical: 0n,
        maxBackwardSkewSec: skew,
      }),
      {
        eventId: "EVT-BASELINE-01",
        epoch: 16,
        sequence: 1,
        wallUnixSec: 1_798_800_100n,
        logical: 0n,
      }
    );

    try {
      const next =
        scenario === "ADVANCE_OK"
          ? verifyMonotonicEpochEvent(base, {
              eventId: "EVT-NEXT-02",
              epoch: 16,
              sequence: 2,
              wallUnixSec: 1_798_800_120n,
              logical: 0n,
            })
          : scenario === "CLOCK_ROLLBACK"
            ? verifyMonotonicEpochEvent(base, {
                eventId: "EVT-ROLLBACK-02",
                epoch: 16,
                sequence: 2,
                wallUnixSec: 1_798_799_900n,
                logical: 0n,
              })
            : scenario === "STALE_EPOCH"
              ? verifyMonotonicEpochEvent(base, {
                  eventId: "EVT-STALE-EPOCH-02",
                  epoch: 15,
                  sequence: 99,
                  wallUnixSec: 1_798_800_200n,
                  logical: 0n,
                })
              : verifyMonotonicEpochEvent(base, {
                  eventId: "EVT-OOO-SEQ-02",
                  epoch: 16,
                  sequence: 1,
                  wallUnixSec: 1_798_800_150n,
                  logical: 0n,
                });

      return { ok: true as const, state: next };
    } catch (err) {
      return {
        ok: false as const,
        state: base,
        errorCode:
          err instanceof Error && "code" in err
            ? String((err as { code?: string }).code)
            : "ERR_CLOCK",
        message: err instanceof Error ? err.message : "Clock event rejected",
      };
    }
  }, [maxBackwardSkewSec, scenario]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Clock Guard Verdict" : "Putusan Penjaga Jam"}
            </span>
            <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 ${
              outcome.ok ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {outcome.ok ? "MONOTONIC OK" : "BLOCKED"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {outcome.ok ? `accepted=${String(outcome.state.acceptedCount)}` : outcome.errorCode}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Accepted HLC (BigInt)" : "HLC Diterima (BigInt)"}
          </div>
          <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-1">
            {outcome.state.hlc.wallUnixSec.toString(10)}s · l=
            {outcome.state.hlc.logical.toString(10)}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            epoch {String(outcome.state.epoch)} · seq {String(outcome.state.sequence)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Max Backward Skew (s)" : "Toleransi Mundur Maks (d)"}
          </div>
          <input
            disabled={auditorMode}
            value={maxBackwardSkewSec}
            onChange={(e) => onUpdateSkew(e.target.value)}
            className="w-full mt-1 px-2.5 py-1 border border-slate-200 font-mono text-xs disabled:bg-slate-50"
          />
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-5 flex flex-wrap gap-2">
        {(
          [
            ["ADVANCE_OK", t ? "Advance Monotonic Event" : "Majukan Event Monotonik"],
            ["CLOCK_ROLLBACK", t ? "Inject Wall-Clock Rollback" : "Suntik Mundur Jam Dinding"],
            ["STALE_EPOCH", t ? "Inject Stale Epoch (15)" : "Suntik Epoch Usang (15)"],
            ["OUT_OF_ORDER_SEQ", t ? "Inject Duplicate Seq (1)" : "Suntik Seq Duplikat (1)"],
          ] as const
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            onClick={() => setScenario(mode)}
            className={`px-3 py-1.5 border text-xs font-medium flex items-center gap-1.5 ${
              scenario === mode
                ? mode === "ADVANCE_OK"
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-red-700 bg-red-700 text-white"
                : mode === "ADVANCE_OK"
                  ? "border-slate-200 bg-slate-50 text-slate-800"
                  : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            {mode === "ADVANCE_OK" ? (
              <Clock className="w-3.5 h-3.5" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5" />
            )}
            {label}
          </button>
        ))}
      </div>

      {outcome.ok ? (
        <div className="border border-emerald-200 bg-white p-4 text-xs text-emerald-900 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <div className="font-mono break-all">
            Event accepted · digest={outcome.state.lastEventDigestSha256}
          </div>
        </div>
      ) : (
        <div className="border border-red-200 bg-red-50 p-4 text-xs text-red-900 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-mono font-semibold">{outcome.errorCode}</div>
            <div className="mt-0.5">{outcome.message}</div>
          </div>
        </div>
      )}
    </div>
  );
}
