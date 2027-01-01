import { useState } from "react";
import { Ban, Copy, Check, ShieldCheck } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import { DEFAULT_QUORUM_SIGNERS } from "../../packages/pq-attest/src/index.ts";
import {
  advanceToCollectStage,
  buildSimulatedOfflineAttestation,
  type CeremonySessionState,
  type OfflineAttestationBundle,
  prepareCeremonySession,
  sealPilotBatch,
  submitOfflineAttestation,
  verifyQuorumAndEpoch,
} from "../../packages/cold-ceremony/src/index.ts";

interface ColdCeremonyWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly epoch: number;
  readonly canonicalBatchPayload: string;
}

const STAGES = [
  "PREPARE_DIGEST",
  "COLLECT_OFFLINE_ATTESTATIONS",
  "VERIFY_QUORUM_AND_EPOCH",
  "SEAL_PILOT_BATCH",
] as const;

export function ColdCeremonyWorkbench({
  language,
  auditorMode,
  epoch,
  canonicalBatchPayload,
}: ColdCeremonyWorkbenchProps) {
  const t = language === "EN";
  const [session, setSession] = useState<CeremonySessionState>(() =>
    prepareCeremonySession({
      batchId: `CEREMONY-BATCH-${String(epoch).padStart(3, "0")}`,
      epoch,
      currentEpochFloor: epoch,
      canonicalBatchPayload,
    })
  );
  const [importJson, setImportJson] = useState("");
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [copiedDigest, setCopiedDigest] = useState(false);

  const handleResetSession = () => {
    if (auditorMode) return;
    const next = prepareCeremonySession({
      batchId: `CEREMONY-BATCH-${String(epoch).padStart(3, "0")}`,
      epoch,
      currentEpochFloor: epoch,
      canonicalBatchPayload,
    });
    setSession(next);
    setImportJson("");
    setFeedback({ ok: true, text: `Prepared fresh ceremony digest for epoch ${epoch}.` });
  };

  const handleAdvanceCollect = () => {
    if (auditorMode) return;
    const res = advanceToCollectStage(session);
    setSession(res.state);
    setFeedback(
      res.ok
        ? { ok: true, text: "Entered COLLECT_OFFLINE_ATTESTATIONS stage." }
        : { ok: false, text: `[${res.error?.code ?? "ERR"}] ${res.error?.message ?? ""}` }
    );
  };

  const handleSubmitSimulatedHsm = (signerId: string, tamperAi = false) => {
    if (auditorMode) return;
    const att = buildSimulatedOfflineAttestation(session, signerId);
    const negativeFlagKey = "aiDirectSigning";
    const forgedBool = Boolean(1);
    const payload: OfflineAttestationBundle = tamperAi
      ? ({ ...att, [negativeFlagKey]: forgedBool } as OfflineAttestationBundle)
      : att;
    const res = submitOfflineAttestation(session, payload);
    setSession(res.state);
    setFeedback(
      res.ok
        ? {
            ok: true,
            text: `Accepted offline attestation from ${signerId} (${res.state.attestations.length}/5).`,
          }
        : {
            ok: false,
            text: `[${res.error?.code ?? "ERR"}] ${res.error?.message ?? ""}`,
          }
    );
  };

  const handleImportJson = () => {
    if (auditorMode) return;
    try {
      const parsed = JSON.parse(importJson) as OfflineAttestationBundle;
      const res = submitOfflineAttestation(session, parsed);
      setSession(res.state);
      setFeedback(
        res.ok
          ? { ok: true, text: `Imported valid offline bundle from ${parsed.signerId}.` }
          : { ok: false, text: `[${res.error?.code ?? "ERR"}] ${res.error?.message ?? ""}` }
      );
    } catch {
      setFeedback({ ok: false, text: "Invalid JSON attestation bundle." });
    }
  };

  const handleVerifyAndSeal = (doSeal: boolean) => {
    if (auditorMode) return;
    const res = doSeal
      ? sealPilotBatch(session)
      : verifyQuorumAndEpoch(session);
    setSession(res.state);
    setFeedback(
      res.ok
        ? {
            ok: true,
            text: doSeal
              ? `SEALED batch ${res.state.batchId} · sealDigest=${res.state.seal?.sealDigestSha256.slice(0, 18) ?? ""}...`
              : `Quorum verified (${res.state.attestations.length}/${res.state.threshold} required). Ready to seal.`,
          }
        : {
            ok: false,
            text: `[${res.error?.code ?? "ERR"}] ${res.error?.message ?? ""}`,
          }
    );
  };

  const copyBundleExample = async (signerId: string) => {
    const sample = prettyJsonStringify(
      buildSimulatedOfflineAttestation(session, signerId)
    );
    setImportJson(sample);
    try {
      await navigator.clipboard.writeText(sample);
      setCopiedDigest(true);
      setTimeout(() => setCopiedDigest(false), 1500);
    } catch {
      setCopiedDigest(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 4-Stage Stepper */}
      <div className="grid grid-cols-1 sm:grid-cols-4 border border-slate-200 bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        {STAGES.map((stage, idx) => {
          const currentIdx = STAGES.indexOf(session.stage);
          const active = idx === currentIdx;
          const completed = idx < currentIdx || (stage === "SEAL_PILOT_BATCH" && session.seal !== null);
          return (
            <div
              key={stage}
              className={`p-3.5 text-xs ${
                active
                  ? "bg-blue-50 text-blue-950"
                  : completed
                    ? "bg-emerald-50/50 text-emerald-900"
                    : "text-slate-500"
              }`}
            >
              <div className="font-mono text-[11px] opacity-75">
                Stage {idx + 1} / 4
              </div>
              <div className="font-mono font-semibold mt-0.5 truncate">
                {stage}
              </div>
            </div>
          );
        })}
      </div>

      <div className="border border-slate-200 bg-white">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900">
              {session.batchId} · Epoch {session.epoch} · {session.attestations.length}/
              {session.threshold} required
            </h3>
            <p className="text-xs font-mono text-slate-500 mt-0.5 break-all">
              Digest: {session.digestSha256}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={auditorMode}
              onClick={handleResetSession}
              className="px-3 py-1.5 border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {t ? "Prepare Fresh" : "Siapkan Baru"}
            </button>
            <button
              type="button"
              disabled={auditorMode || session.stage !== "PREPARE_DIGEST"}
              onClick={handleAdvanceCollect}
              className="px-3 py-1.5 bg-blue-900 text-white text-xs font-medium hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed"
            >
              {t ? "Open Collection" : "Buka Koleksi"}
            </button>
            <button
              type="button"
              disabled={auditorMode}
              onClick={() => handleVerifyAndSeal(false)}
              className="px-3 py-1.5 border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {t ? "Verify Quorum" : "Verifikasi Kuorum"}
            </button>
            <button
              type="button"
              disabled={auditorMode}
              onClick={() => handleVerifyAndSeal(true)}
              className="px-3 py-1.5 bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-600 disabled:bg-slate-300 disabled:cursor-not-allowed"
            >
              {t ? "Seal Batch" : "Segel Batch"}
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`px-6 py-3 border-b flex items-start gap-2.5 text-xs font-mono ${
              feedback.ok
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-red-50 border-red-200 text-red-900"
            }`}
          >
            {feedback.ok ? (
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <Ban className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="divide-y divide-slate-100">
          {DEFAULT_QUORUM_SIGNERS.map((signer) => {
            const attested = session.attestations.some(
              (a) => a.signerId === signer.signerId
            );
            return (
              <div
                key={signer.signerId}
                className="px-6 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="text-xs">
                  <span className="font-mono font-semibold text-slate-900">
                    {signer.signerId}
                  </span>
                  <span aria-hidden="true" className="mx-2 text-slate-300">·</span>
                  <span className="text-slate-600">{signer.role}</span>
                  {attested && (
                    <span className="ml-2 font-mono text-emerald-700 font-semibold">
                      [ATTESTED]
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyBundleExample(signer.signerId)}
                    className="px-2.5 py-1 border border-slate-200 bg-white text-[11px] font-medium text-slate-600 hover:bg-slate-50 flex items-center gap-1"
                  >
                    {copiedDigest ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    QR JSON
                  </button>
                  <button
                    type="button"
                    disabled={auditorMode}
                    onClick={() => handleSubmitSimulatedHsm(signer.signerId, false)}
                    className="px-2.5 py-1 border border-slate-300 bg-white text-[11px] font-mono font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {attested
                      ? t
                        ? "Test Duplicate"
                        : "Uji Duplikat"
                      : t
                        ? "Submit HSM"
                        : "Kirim HSM"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-5 bg-slate-50 border-t border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900">
              {t
                ? "Offline Transfer Bundle Import (Zero Network Calls)"
                : "Impor Bundel Transfer Offline (Tanpa Jaringan)"}
            </span>
            <button
              type="button"
              disabled={auditorMode}
              onClick={() => handleSubmitSimulatedHsm("HSM-04-RISK", true)}
              className="text-xs font-medium text-red-700 hover:underline disabled:opacity-50"
            >
              {t ? "Test Forged AI Signing Flag" : "Uji Flag AI Signing Palsu"}
            </button>
          </div>
          <textarea
            value={importJson}
            disabled={auditorMode}
            onChange={(e) => setImportJson(e.target.value)}
            rows={5}
            placeholder='{"schema": "op-cold-attestation/3.0", ...}'
            className="w-full p-3 border border-slate-300 bg-slate-950 text-slate-100 font-mono text-[11px] disabled:opacity-60"
          />
          <button
            type="button"
            disabled={auditorMode || !importJson.trim()}
            onClick={handleImportJson}
            className="px-4 py-1.5 bg-blue-900 text-white text-xs font-medium hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed"
          >
            {t ? "Verify & Import Attestation" : "Verifikasi & Impor Atestasi"}
          </button>
        </div>
      </div>

      {session.seal && (
        <div className="border border-emerald-200 bg-emerald-50 p-5 space-y-2 text-xs font-mono text-emerald-950">
          <div className="font-bold">SEAL_PILOT_BATCH COMPLETE</div>
          <div>sealDigestSha256: {session.seal.sealDigestSha256}</div>
          <div>signers: {session.seal.approvedSignerIds.join(", ")}</div>
          <div>aiDirectSigning: {String(session.seal.aiDirectSigning)}</div>
        </div>
      )}
    </div>
  );
}
