import { useMemo } from "react";
import { Download, ShieldCheck } from "lucide-react";
import {
  formatMicroPi,
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import { runSelfHealingSupervisor } from "../../packages/self-healer/src/index.ts";
import {
  buildIncidentReportV9,
  verifyIncidentReportV9,
} from "../../packages/remediation-playbook/src/index.ts";

interface RemediationPlaybookWorkbenchProps {
  readonly language: LanguageCode;
  readonly epoch: number;
  readonly signals: {
    readonly walFault: boolean;
    readonly reserveDrop: boolean;
    readonly federationFork: boolean;
    readonly bftEquivocation: boolean;
    readonly arbitrageCycle: boolean;
  };
  readonly downloadLabel: string;
}

export function RemediationPlaybookWorkbench({
  language,
  epoch,
  signals,
  downloadLabel,
}: RemediationPlaybookWorkbenchProps) {
  const t = language === "EN";

  const report = useMemo(() => {
    const healerResult = runSelfHealingSupervisor({
      epoch,
      injectWalChecksumFault: signals.walFault,
      reserveCoverageBps: signals.reserveDrop ? 9_999n : 10_500n,
      injectFederationFork: signals.federationFork,
      injectBftEquivocation: signals.bftEquivocation,
      injectArbitrageCycle: signals.arbitrageCycle,
    });
    return buildIncidentReportV9({
      reportId: `ORION-INCIDENT-EPOCH-${String(epoch).padStart(3, "0")}`,
      healerResult,
    });
  }, [epoch, signals]);

  const verification = useMemo(() => verifyIncidentReportV9(report), [report]);

  const handleDownload = () => {
    const json = prettyJsonStringify(report);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "op-incident-9.0.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Incident Report Digest" : "Digest Laporan Insiden"}
          </div>
          <div className="font-mono text-base font-semibold text-emerald-700 mt-1 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{verification.valid ? "VERIFIED VALID" : "INVALID"}</span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {report.schema} · aiDirectSigning=false
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Generated Playbooks" : "Playbook Dihasilkan"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {report.playbooks.length} runbooks
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            Exposure: {formatMicroPi(BigInt(report.totalExposureMicroPi), 2)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "SHA-256 Digest" : "Digest SHA-256"}
          </div>
          <div className="font-mono text-xs text-slate-900 mt-1.5 truncate">
            {report.contentDigestSha256}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {report.reportId}
          </div>
        </div>
      </div>

      <div>
        <button
          type="button"
          onClick={handleDownload}
          className="px-3 py-1.5 bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          {downloadLabel} (op-incident/9.0)
        </button>
      </div>

      <div className="space-y-4">
        {report.playbooks.map((pb) => (
          <div
            key={pb.incidentId}
            className="border border-slate-200 bg-white overflow-hidden"
          >
            <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-xs">
                <span className="font-semibold text-slate-900">{pb.incidentId}</span>
                <span className="mx-2 text-slate-300">|</span>
                <span className="text-red-700">{pb.faultCode}</span>
                <span className="mx-2 text-slate-300">|</span>
                <span className="text-slate-600">{pb.laneId}</span>
              </div>
              <span className="font-mono text-[11px] text-slate-600">
                Dry-run: {pb.dryRunCommand}
              </span>
            </div>
            <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
              <div className="space-y-2">
                <div className="font-semibold text-slate-900">
                  {t ? "Ordered Recovery Steps" : "Langkah Pemulihan Terurut"}
                </div>
                <ol className="list-decimal list-inside space-y-1 text-slate-700">
                  {pb.orderedSteps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>
              <div className="space-y-2">
                <div className="font-semibold text-slate-900">
                  {t ? "Rollback Diff & 3-of-5 Sign-off" : "Diff Rollback & Persetujuan 3-dari-5"}
                </div>
                <pre className="p-3 bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto">
                  {pb.rollbackDiffPreview}
                </pre>
                <div className="text-[11px] font-mono text-slate-500">
                  Quorum: {pb.humanQuorumChecklist.threshold}/{pb.humanQuorumChecklist.totalSigners} human/hardware · aiDirectSigning={String(pb.humanQuorumChecklist.aiDirectSigning)}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
