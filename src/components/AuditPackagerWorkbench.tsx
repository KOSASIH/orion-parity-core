import { useMemo, useState } from "react";
import { AlertTriangle, Download, ShieldCheck } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import type { DualLedgerState } from "../../packages/dual-ledger/src/index.ts";
import type { OpEnvelopeV1 } from "../../packages/pq-attest/src/index.ts";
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
} from "../../packages/proof-archive/src/index.ts";
import { runConformanceSuite } from "../../packages/conformance-suite/src/index.ts";
import { buildZkSolvencyCommitment } from "../../packages/zk-solvency/src/index.ts";
import {
  createSampleAtomicInitialBalances,
  createSampleAtomicLegs,
  executeAtomicCrossEpochNetting,
} from "../../packages/atomic-netting/src/index.ts";
import {
  createSampleWashLoopTransferGraph,
  evaluateArbitragePolicy,
} from "../../packages/arbitrage-guard/src/index.ts";
import {
  buildAuditPackV6,
  verifyAuditPackV6,
} from "../../packages/audit-packager/src/index.ts";
import type { StoredSolvencyAccount } from "../state.ts";

interface AuditPackagerWorkbenchProps {
  readonly language: LanguageCode;
  readonly epoch: number;
  readonly ledger: DualLedgerState;
  readonly activeEnvelope: OpEnvelopeV1;
  readonly chaosSeedString: string;
  readonly verifiedReservesUsdMicro: bigint;
  readonly solvencyAccounts: ReadonlyArray<StoredSolvencyAccount>;
  readonly downloadLabel: string;
}

export function AuditPackagerWorkbench({
  language,
  epoch,
  ledger,
  activeEnvelope,
  chaosSeedString,
  verifiedReservesUsdMicro,
  solvencyAccounts,
  downloadLabel,
}: AuditPackagerWorkbenchProps) {
  const t = language === "EN";

  const [simulateTamper, setSimulateTamper] = useState(false);

  const pack = useMemo(() => {
    const seed = BigInt(chaosSeedString || "20261231");
    const chaos = runChaosSuite(seed);
    const readiness = evaluateReadinessGate({ ledger, envelope: activeEnvelope });
    let cer = prepareCeremonySession({
      batchId: `WEB-AUDIT-CER-${epoch}`,
      epoch,
      currentEpochFloor: epoch,
      canonicalBatchPayload: activeEnvelope.canonicalDigestSha256,
    });
    cer = advanceToCollectStage(cer).state;
    for (const s of ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"]) {
      cer = submitOfflineAttestation(
        cer,
        buildSimulatedOfflineAttestation(cer, s)
      ).state;
    }
    const sealed = sealPilotBatch(cer);
    const archive = sealed.state.seal
      ? appendProofArchiveEntry(createEmptyProofBundle(), {
          envelope: activeEnvelope,
          chaosReport: chaos,
          readinessBundle: readiness,
          ceremonySeal: sealed.state.seal,
          recordedAtIso: "2026-12-31T03:45:00.000Z",
        })
      : createEmptyProofBundle();

    const conformance = runConformanceSuite("EXCHANGE_DEPOSIT_GATEWAY");
    const solvency = buildZkSolvencyCommitment({
      epoch,
      timestampIso: "2026-12-31T03:45:00.000Z",
      accounts: solvencyAccounts.map((a) => ({
        rawAccountId: a.rawAccountId,
        provenanceClass: a.provenanceClass,
        balanceMicroPi: BigInt(a.balanceMicroPi),
      })),
      verifiedReservesUsdMicro,
    });
    const netting = executeAtomicCrossEpochNetting({
      batchId: `WEB-PACK-ATM-${epoch}`,
      initialBalances: createSampleAtomicInitialBalances(),
      legs: createSampleAtomicLegs(),
    });
    const arb = evaluateArbitragePolicy({
      edges: createSampleWashLoopTransferGraph(),
    });

    return buildAuditPackV6({
      packId: `ORION-AUDIT-PACK-EPOCH-${String(epoch).padStart(3, "0")}`,
      epoch,
      generatedAtIso: "2026-12-31T03:45:00.000Z",
      opEnvelopeV1Sha256: activeEnvelope.canonicalDigestSha256,
      opReadinessV2Sha256: readiness.contentDigestSha256,
      opProofBundleV3Sha256: archive.bundleDigestSha256,
      opConformanceV4Sha256: conformance.contentDigestSha256,
      opSolvencyV5Sha256:
        solvency.commitment?.contentDigestSha256 ?? "0".repeat(64),
      atomicNettingTranscript: netting.transcript,
      arbitragePolicyReport: arb,
    });
  }, [
    activeEnvelope,
    chaosSeedString,
    epoch,
    ledger,
    solvencyAccounts,
    verifiedReservesUsdMicro,
  ]);

  const effectivePack = useMemo(
    () => (simulateTamper ? { ...pack, packId: `${pack.packId}-X` } : pack),
    [pack, simulateTamper]
  );

  const verification = useMemo(
    () => verifyAuditPackV6(effectivePack),
    [effectivePack]
  );

  const handleDownload = () => {
    const json = prettyJsonStringify(pack);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `op-audit-pack-6.0-epoch-${epoch}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Manifest Verification" : "Verifikasi Manifes"}
          </div>
          <div
            className={`font-mono text-sm font-semibold mt-1 flex items-center gap-2 ${
              verification.valid ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {verification.valid ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{verification.valid ? "MANIFEST_VALID" : "TAMPER_DETECTED"}</span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {pack.schema} · aiDirectSigning=false
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Jurisdiction Separation" : "Pemisahan Yurisdiksi"}
          </div>
          <div className="font-mono text-xs font-semibold text-slate-900 mt-1.5">
            USD / ISO 20022 · IDR ({pack.jurisdictionSeparation.domesticRails.join(", ")})
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            digitalAssetBookIsolated = true
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Manifest Root (SHA-256)" : "Root Manifes (SHA-256)"}
          </div>
          <div className="font-mono text-xs text-slate-900 mt-1.5 truncate">
            {pack.manifestRootSha256}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {pack.packId}
          </div>
        </div>
      </div>

      {!verification.valid && (
        <div className="border border-red-200 bg-red-50 p-4 text-xs font-mono text-red-900 space-y-1">
          <div className="font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
            <span>MANIFEST VERIFICATION FAILED</span>
          </div>
          {verification.errors.map((err, i) => (
            <div key={i}>- {err}</div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 border border-slate-200 bg-white p-4">
        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={simulateTamper}
            onChange={(e) => setSimulateTamper(e.target.checked)}
          />
          <span>
            {t
              ? "Simulate single-character tamper inside packId"
              : "Simulasikan manipulasi 1 karakter pada packId"}
          </span>
        </label>
        <button
          type="button"
          onClick={handleDownload}
          className="px-4 py-2 bg-blue-900 text-white text-xs font-medium hover:bg-blue-800 flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          {downloadLabel} (op-audit-pack/6.0)
        </button>
      </div>

      <div className="border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Linked V1.0–V6.0 Artifact Digests" : "Digest Artefak Terkait V1.0–V6.0"}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Artifact</th>
                <th className="py-2.5 px-4 font-medium">SHA-256 Digest</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {Object.entries(pack.artifactDigests).map(([key, digest]) => (
                <tr key={key}>
                  <td className="py-2.5 px-4 font-mono text-slate-900 whitespace-nowrap">
                    {key}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 break-all">
                    {digest}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
