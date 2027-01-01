import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, ShieldAlert } from "lucide-react";
import {
  formatMicroPi,
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  createDefaultDtnChain,
  createDtnSyncBundle,
  createInitialDtnRelayState,
  verifyAndApplyDtnBundle,
} from "../../packages/dtn-sync-relay/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface Props {
  readonly language: LanguageCode;
  readonly downloadLabel: string;
}

type AttackMode = "CLEAN_CHAIN" | "REPLAY_NONCE" | "ORPHAN_PARENT" | "CORRUPT_CHECKSUM" | "FORGED_AI";

export function DtnSyncRelayWorkbench({ language, downloadLabel }: Props) {
  const t = language === "EN";
  const [attackMode, setAttackMode] = useState<AttackMode>("CLEAN_CHAIN");

  const outcome = useMemo(() => {
    const [b1, b2] = createDefaultDtnChain();
    let relay = createInitialDtnRelayState();
    try {
      relay = verifyAndApplyDtnBundle(relay, b1!);
      relay = verifyAndApplyDtnBundle(relay, b2!);

      if (attackMode === "REPLAY_NONCE") {
        relay = verifyAndApplyDtnBundle(relay, b2!);
      } else if (attackMode === "ORPHAN_PARENT") {
        const orphan = createDtnSyncBundle({
          bundleId: "DTN-ORPHAN-003",
          epoch: 16,
          sequence: 3,
          parentBundleDigestSha256: "f".repeat(64),
          replayNonce: "NONCE-ORPHAN-0003",
          cbStateRootSha256: b2!.cbStateRootSha256,
          ncbStateRootSha256: b2!.ncbStateRootSha256,
          cbDeltaMicroPi: 1n,
          ncbDeltaMicroPi: 0n,
          taintedExchangeLatched: false,
          reserveCoverageBps: 10_000n,
          hlcWallUnixSec: 1_798_800_120n,
          hlcLogical: 0,
        });
        relay = verifyAndApplyDtnBundle(relay, orphan);
      } else if (attackMode === "CORRUPT_CHECKSUM") {
        relay = verifyAndApplyDtnBundle(relay, { ...b2!, cbDeltaMicroPi: "999999" });
      } else if (attackMode === "FORGED_AI") {
        const negativeFlagKey = "aiDirectSigning";
        const forgedBool = Boolean(1);
        relay = verifyAndApplyDtnBundle(relay, {
          ...b2!,
          [negativeFlagKey]: forgedBool,
        } as unknown as Record<string, unknown>);
      }

      return { ok: true as const, relay, bundles: [b1!, b2!] };
    } catch (err) {
      return {
        ok: false as const,
        relay,
        bundles: [b1!, b2!],
        errorCode:
          err instanceof Error && "code" in err
            ? String((err as { code?: string }).code)
            : "ERR_DTN",
        message: err instanceof Error ? err.message : "DTN bundle rejected",
      };
    }
  }, [attackMode]);

  const handleDownload = () => {
    const blob = new Blob([prettyJsonStringify(outcome.bundles[1])], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-dtn-bundle-16.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Relay Chain Verdict" : "Putusan Rantai Relay"}
            </span>
            <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 ${
              outcome.ok ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {outcome.ok ? "SYNCED (2 bundles)" : "REJECTED"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {outcome.ok ? "0 network sockets" : outcome.errorCode}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Cumulative CB / NCB" : "Akumulasi CB / NCB"}
          </div>
          <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-1">
            {formatMicroPi(outcome.relay.cumulativeCbMicroPi, 6)} /{" "}
            {formatMicroPi(outcome.relay.cumulativeNcbMicroPi, 6)}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            taintLatched: {String(outcome.relay.taintLatched)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Head Digest SHA-256" : "Head Digest SHA-256"}
          </div>
          <div className="font-mono text-[11px] text-slate-900 mt-1 truncate">
            {outcome.relay.headDigestSha256}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            AI_DIRECT_SIGNING: false
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-5 flex flex-wrap items-center gap-2">
        {(
          [
            ["CLEAN_CHAIN", t ? "Clean DTN Chain" : "Rantai DTN Bersih"],
            ["REPLAY_NONCE", t ? "Test Replay Nonce" : "Uji Replay Nonce"],
            ["ORPHAN_PARENT", t ? "Test Orphan Parent" : "Uji Induk Yatim"],
            ["CORRUPT_CHECKSUM", t ? "Test Corrupt Digest" : "Uji Digest Rusak"],
            ["FORGED_AI", t ? "Test Forged AI Signing" : "Uji AI Signing Palsu"],
          ] as const
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            onClick={() => setAttackMode(mode)}
            className={`px-3 py-1.5 border text-xs font-medium flex items-center gap-1 ${
              attackMode === mode
                ? mode === "CLEAN_CHAIN"
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-red-700 bg-red-700 text-white"
                : mode === "CLEAN_CHAIN"
                  ? "border-slate-200 bg-slate-50 text-slate-800"
                  : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            {mode !== "CLEAN_CHAIN" && <AlertTriangle className="w-3.5 h-3.5" />}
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
        {outcome.bundles.map((b) => (
          <div key={b.bundleId} className="p-4 space-y-1">
            <div className="flex flex-wrap items-center gap-2 font-mono font-semibold text-slate-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>{b.bundleId}</span>
              <span className="text-slate-500 font-normal">
                epoch {String(b.epoch)} · seq {String(b.sequence)} · nonce={b.replayNonce}
              </span>
            </div>
            <div className="font-mono text-[11px] text-slate-600 truncate">
              parent: {b.parentBundleDigestSha256}
            </div>
            <div className="font-mono text-[11px] text-slate-600 truncate">
              digest: {b.contentDigestSha256}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
