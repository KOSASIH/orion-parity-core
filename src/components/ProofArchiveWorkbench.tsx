import { useMemo, useState } from "react";
import { Download, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import { type DualLedgerState } from "../../packages/dual-ledger/src/index.ts";
import { type OpEnvelopeV1 } from "../../packages/pq-attest/src/index.ts";
import { runChaosSuite } from "../../packages/chaos-lab/src/index.ts";
import { evaluateReadinessGate } from "../../packages/readiness-gate/src/index.ts";
import {
  advanceToCollectStage,
  buildSimulatedOfflineAttestation,
  prepareCeremonySession,
  sealPilotBatch,
  submitOfflineAttestation,
} from "../../packages/cold-ceremony/src/index.ts";
import {
  appendProofArchiveEntry,
  createEmptyProofBundle,
  type ProofBundleV3,
  verifyProofBundleOffline,
} from "../../packages/proof-archive/src/index.ts";

interface ProofArchiveWorkbenchProps {
  readonly language: LanguageCode;
  readonly ledger: DualLedgerState;
  readonly activeEnvelope: OpEnvelopeV1;
  readonly chaosSeedString: string;
}

export function ProofArchiveWorkbench({
  language,
  ledger,
  activeEnvelope,
  chaosSeedString,
}: ProofArchiveWorkbenchProps) {
  const [tamperEntry, setTamperEntry] = useState(false);
  const t = language === "EN";

  const authenticBundle: ProofBundleV3 = useMemo(() => {
    const seed = (() => {
      try {
        return BigInt(chaosSeedString);
      } catch {
        return 20261231n;
      }
    })();

    const chaos = runChaosSuite(seed);
    const readiness = evaluateReadinessGate({ ledger, envelope: activeEnvelope });

    let ceremony = prepareCeremonySession({
      batchId: `ARCHIVE-BATCH-${activeEnvelope.epoch}`,
      epoch: activeEnvelope.epoch,
      currentEpochFloor: activeEnvelope.epoch,
      canonicalBatchPayload: activeEnvelope.canonicalDigestSha256,
    });
    ceremony = advanceToCollectStage(ceremony).state;
    for (const s of ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"]) {
      ceremony = submitOfflineAttestation(
        ceremony,
        buildSimulatedOfflineAttestation(ceremony, s)
      ).state;
    }
    const sealed = sealPilotBatch(ceremony);
    if (!sealed.state.seal) {
      return createEmptyProofBundle();
    }

    let bundle = createEmptyProofBundle();
    bundle = appendProofArchiveEntry(bundle, {
      envelope: activeEnvelope,
      chaosReport: chaos,
      readinessBundle: readiness,
      ceremonySeal: sealed.state.seal,
    });
    return bundle;
  }, [activeEnvelope, chaosSeedString, ledger]);

  const inspectedBundle: ProofBundleV3 = useMemo(() => {
    if (!tamperEntry || authenticBundle.entries.length === 0) {
      return authenticBundle;
    }
    const first = authenticBundle.entries[0]!;
    return {
      ...authenticBundle,
      entries: [
        {
          ...first,
          envelope: {
            ...first.envelope,
            amountMicroPi: `${first.envelope.amountMicroPi}1`,
          },
        },
        ...authenticBundle.entries.slice(1),
      ],
    };
  }, [authenticBundle, tamperEntry]);

  const verifyReport = useMemo(
    () => verifyProofBundleOffline(inspectedBundle),
    [inspectedBundle]
  );

  const handleExport = () => {
    const json = prettyJsonStringify(authenticBundle);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `op-proof-bundle-3.0-epoch-${activeEnvelope.epoch}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="border border-slate-200 bg-white">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5 min-w-0">
            <h3 className="text-sm font-semibold text-slate-900">
              op-proof-bundle/3.0 · {verifyReport.entryCount}{" "}
              {t ? "hash-linked record" : "rekaman berantai hash"}
            </h3>
            <p className="text-xs font-mono text-slate-500 break-all">
              headHash: {inspectedBundle.headHashSha256}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTamperEntry((prev) => !prev)}
              className={`px-3 py-1.5 text-xs font-medium border whitespace-nowrap ${
                tamperEntry
                  ? "bg-red-700 text-white border-red-700"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
              }`}
            >
              {tamperEntry
                ? t
                  ? "Restore Authentic Bundle"
                  : "Pulihkan Bundel Asli"
                : t
                  ? "Simulate Single-Byte Tamper"
                  : "Simulasi Manipulasi 1 Byte"}
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="px-3 py-1.5 bg-blue-900 text-white text-xs font-medium hover:bg-blue-800 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {t ? "Export Archive JSON" : "Ekspor JSON Arsip"}
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div
            className={`p-4 border flex items-start gap-3 text-xs ${
              verifyReport.valid
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-red-50 border-red-200 text-red-900"
            }`}
          >
            {verifyReport.valid ? (
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="font-mono font-bold">
                {verifyReport.valid
                  ? "ARCHIVE_INTEGRITY_VERIFIED"
                  : "ARCHIVE_TAMPER_DETECTED"}
              </div>
              {verifyReport.errors.length > 0 && (
                <ul className="list-disc list-inside space-y-0.5 font-mono text-[11px]">
                  {verifyReport.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            {[
              ["Hash Chain", verifyReport.hashChainValid],
              ["Envelopes", verifyReport.envelopesValid],
              ["Quorum Seals", verifyReport.quorumSealsValid],
              ["Bundle Digest", verifyReport.bundleDigestValid],
              ["AI Sign = false", verifyReport.aiSigningLockedFalse],
            ].map(([label, ok]) => (
              <div
                key={String(label)}
                className="p-3 border border-slate-200 bg-slate-50 flex items-center justify-between"
              >
                <span className="text-slate-600">{String(label)}</span>
                <span
                  className={`font-mono font-semibold ${
                    ok ? "text-emerald-700" : "text-red-700"
                  }`}
                >
                  {ok ? "PASS" : "FAIL"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="border border-slate-200 bg-slate-950 text-slate-100 overflow-hidden">
        <div className="px-5 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs font-mono text-slate-400">
          <span>op-proof-bundle/3.0 JSON</span>
          <span>Draft 2020-12 compliant</span>
        </div>
        <div className="p-5 overflow-x-auto max-h-[380px]">
          <pre className="font-mono text-[11px] leading-relaxed whitespace-pre">
            {prettyJsonStringify(inspectedBundle)}
          </pre>
        </div>
      </div>
    </div>
  );
}
