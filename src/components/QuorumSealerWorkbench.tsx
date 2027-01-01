import { useMemo, useState } from "react";
import { Download, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import {
  type OpEnvelopeV1,
  verifyOpEnvelopeReadOnly,
} from "../../packages/pq-attest/src/index.ts";

interface QuorumSealerWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly envelope: OpEnvelopeV1;
  readonly onToggleSigner: (signerId: string) => void;
  readonly onIncrementEpoch: () => void;
  readonly downloadLabel: string;
}

export function QuorumSealerWorkbench({
  language,
  auditorMode,
  envelope,
  onToggleSigner,
  onIncrementEpoch,
  downloadLabel,
}: QuorumSealerWorkbenchProps) {
  const [simulateTamperedJson, setSimulateTamperedJson] = useState(false);
  const t = language === "EN";

  const auditTarget = useMemo(() => {
    if (!simulateTamperedJson) return envelope;
    const negativeFlagKey = "aiDirectSigning";
    const forgedBool = Boolean(1);
    return {
      ...envelope,
      quorum: {
        ...envelope.quorum,
        [negativeFlagKey]: forgedBool as unknown as false,
      },
    };
  }, [envelope, simulateTamperedJson]);

  const auditReport = useMemo(
    () => verifyOpEnvelopeReadOnly(auditTarget),
    [auditTarget]
  );

  const handleDownloadJson = () => {
    const json = prettyJsonStringify(envelope);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `op-envelope-epoch-${envelope.epoch}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="border border-slate-200 bg-white">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "op-envelope/1.0 Quorum Signers (3-of-5)" : "Penandatangan Kuorum op-envelope/1.0 (3-dari-5)"}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 font-mono">
              Epoch {envelope.epoch} · {envelope.quorum.scheme} · aiDirectSigning:{" "}
              <span className="font-semibold text-slate-900">false</span> (locked)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={auditorMode}
              onClick={() => {
                if (auditorMode) return;
                onIncrementEpoch();
              }}
              className="px-3 py-1.5 border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              {t ? "Advance Epoch" : "Majukan Epoch"}
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="px-3 py-1.5 bg-blue-900 text-white text-xs font-medium hover:bg-blue-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {downloadLabel}
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {envelope.quorum.approvals.map((approval) => (
            <div
              key={approval.signerId}
              className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-slate-900">
                    {approval.signerId}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="text-slate-600">{approval.role}</span>
                </div>
                <div className="font-mono text-[11px] text-slate-500 mt-0.5 truncate">
                  HW FP: {approval.hardwareKeyFingerprint}
                  {approval.approved
                    ? ` · Sig: ${approval.signatureHex.slice(0, 18)}...`
                    : ""}
                </div>
              </div>
              <button
                type="button"
                disabled={auditorMode}
                onClick={() => {
                  if (auditorMode) return;
                  onToggleSigner(approval.signerId);
                }}
                className={`px-3 py-1.5 text-xs font-mono font-medium border transition-colors whitespace-nowrap shrink-0 disabled:cursor-not-allowed ${
                  approval.approved
                    ? "bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                    : "bg-white border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                }`}
              >
                {approval.approved
                  ? t
                    ? "APPROVED (Revoke)"
                    : "DISETUJUI (Cabut)"
                  : t
                    ? "Approve (HSM)"
                    : "Setujui (HSM)"}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-5 border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              {t ? "Read-Only Auditor Helper" : "Verifikator Auditor Baca-Saja"}
            </h3>
            <button
              type="button"
              onClick={() => setSimulateTamperedJson((prev) => !prev)}
              className="text-xs font-medium text-blue-900 hover:underline whitespace-nowrap"
            >
              {simulateTamperedJson
                ? t
                  ? "Restore Valid"
                  : "Pulihkan Valid"
                : t
                  ? "Test AI Sign Tamper"
                  : "Uji Manipulasi AI"}
            </button>
          </div>

          <div
            className={`p-3.5 border flex items-start gap-2.5 text-xs ${
              auditReport.valid
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-red-50 border-red-200 text-red-900"
            }`}
          >
            {auditReport.valid ? (
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-semibold">
                {auditReport.valid
                  ? t
                    ? "ENVELOPE_INTEGRITY_VERIFIED"
                    : "INTEGRITAS_AMPLOP_TERVERIFIKASI"
                  : t
                    ? "AUDITOR_VERIFICATION_FAILED"
                    : "VERIFIKASI_AUDITOR_GAGAL"}
              </div>
              {auditReport.errors.length > 0 && (
                <ul className="mt-1 space-y-0.5 list-disc list-inside">
                  {auditReport.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="space-y-2 text-xs">
            {[
              ["aiDirectSigning === false", auditReport.aiSigningLockedFalse],
              ["Canonical SHA-256 Digest", auditReport.digestValid],
              ["BigInt Valuation Consistency", auditReport.valuationValid],
              ["Quorum Count & Threshold (3/5)", auditReport.quorumValid],
              ["Signer HMAC Signatures", auditReport.signaturesValid],
              ["Reserve Breaker Gate", auditReport.reserveGateConsistent],
            ].map(([label, ok]) => (
              <div
                key={String(label)}
                className="flex items-center justify-between border-b border-slate-100 pb-1.5"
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

        <div className="xl:col-span-7 border border-slate-200 bg-slate-950 text-slate-100 overflow-hidden">
          <div className="px-5 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs font-mono text-slate-400">
            <span>op-envelope/1.0 JSON</span>
            <span className="tabular-nums">
              {envelope.quorum.approvedCount}/{envelope.quorum.totalSigners} ·{" "}
              {envelope.quorum.quorumSatisfied ? "QUORUM_MET" : "QUORUM_PENDING"}
            </span>
          </div>
          <div className="p-5 overflow-x-auto max-h-[420px]">
            <pre className="font-mono text-[11px] leading-relaxed whitespace-pre">
              {prettyJsonStringify(auditTarget)}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
