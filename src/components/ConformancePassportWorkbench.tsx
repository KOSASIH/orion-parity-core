import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, Plus, ShieldAlert, Upload } from "lucide-react";
import {
  type LanguageCode,
  prettyJsonStringify,
} from "../../packages/shared/src/index.ts";
import type { BridgeProfile } from "../../packages/ecosystem-bridge/src/index.ts";
import type { VenueConformanceProfile } from "../../packages/conformance-suite/src/index.ts";
import {
  type ConformancePassportV12,
  issueConformancePassport,
  PASSPORT_REVIEWER_SLOTS,
  verifyConformancePassport,
} from "../../packages/conformance-passport/src/index.ts";
import { ProvenanceBadge } from "./ProvenanceBadge.tsx";

interface Props {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly epoch: number;
  readonly passports: ReadonlyArray<ConformancePassportV12>;
  readonly onUpdatePassports: (next: ReadonlyArray<ConformancePassportV12>) => void;
  readonly downloadLabel: string;
}

export function ConformancePassportWorkbench({
  language,
  auditorMode,
  epoch,
  passports,
  onUpdatePassports,
  downloadLabel,
}: Props) {
  const t = language === "EN";
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [checkEpochInput, setCheckEpochInput] = useState(String(epoch));

  const [slug, setSlug] = useState("partner-wallet-v1");
  const [projectName, setProjectName] = useState("Partner Wallet Adapter");
  const [adapterProfile, setAdapterProfile] = useState<BridgeProfile>("custom");
  const [venueProfile, setVenueProfile] =
    useState<VenueConformanceProfile>("WALLET_PROVIDER_SDK");
  const [validUntilEpoch, setValidUntilEpoch] = useState("150");
  const [selectedReviewers, setSelectedReviewers] = useState<ReadonlyArray<string>>([
    "HW-REV-01",
    "HW-REV-02",
    "HW-REV-03",
  ]);
  const [importJson, setImportJson] = useState("");
  const [statusMessage, setStatusMessage] = useState<{
    readonly ok: boolean;
    readonly text: string;
  } | null>(null);

  const activePassport = passports[selectedIdx] ?? passports[0];
  const parsedCheckEpoch = /^[1-9][0-9]*$/.test(checkEpochInput.trim())
    ? parseInt(checkEpochInput.trim(), 10)
    : epoch;

  const verification = useMemo(
    () =>
      activePassport
        ? verifyConformancePassport(activePassport, {
            currentEpoch: parsedCheckEpoch,
          })
        : null,
    [activePassport, parsedCheckEpoch]
  );

  const toggleReviewer = (slotId: string) => {
    if (auditorMode) return;
    setSelectedReviewers((prev) =>
      prev.includes(slotId)
        ? prev.filter((id) => id !== slotId)
        : [...prev, slotId]
    );
  };

  const handleIssue = () => {
    if (auditorMode) return;
    try {
      const until = /^[1-9][0-9]*$/.test(validUntilEpoch.trim())
        ? parseInt(validUntilEpoch.trim(), 10)
        : epoch + 100;
      const issued = issueConformancePassport({
        projectSlug: slug,
        projectName,
        adapterProfile,
        conformanceVenue: venueProfile,
        approvedReviewerIds: selectedReviewers,
        validFromEpoch: epoch,
        validUntilEpoch: Math.max(epoch, until),
        issuedAtIso: new Date().toISOString(),
        sourceLabel: "SANDBOX_DETERMINISTIC",
      });
      const next = [issued, ...passports];
      onUpdatePassports(next);
      setSelectedIdx(0);
      const check = verifyConformancePassport(issued, { currentEpoch: epoch });
      setStatusMessage({
        ok: check.valid,
        text: check.valid
          ? t
            ? `Issued ${issued.passportId} (${String(issued.approvedCount)}/5 approvals).`
            : `Diterbitkan ${issued.passportId} (${String(issued.approvedCount)}/5 persetujuan).`
          : check.errors.join(" "),
      });
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : "Issuance failed",
      });
    }
  };

  const handleImport = () => {
    if (auditorMode) return;
    try {
      const parsed = JSON.parse(importJson) as ConformancePassportV12;
      const check = verifyConformancePassport(parsed, {
        currentEpoch: parsedCheckEpoch,
      });
      if (!check.valid) {
        setStatusMessage({
          ok: false,
          text: `${t ? "Import rejected:" : "Impor ditolak:"} ${check.errorCodes.join(", ")} — ${check.errors.join(" ")}`,
        });
        return;
      }
      const next = [{ ...parsed, sourceLabel: "USER_IMPORTED_FILE" as const }, ...passports];
      onUpdatePassports(next);
      setSelectedIdx(0);
      setImportJson("");
      setStatusMessage({
        ok: true,
        text: t
          ? `Verified and imported ${parsed.passportId}.`
          : `Diverifikasi dan diimpor ${parsed.passportId}.`,
      });
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : "Invalid passport JSON",
      });
    }
  };

  const handleDownload = () => {
    if (!activePassport) return;
    const blob = new Blob([prettyJsonStringify(activePassport)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activePassport.projectSlug}-op-passport-12.0.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Active Passports" : "Paspor Aktif"}
            </span>
            <ProvenanceBadge label={activePassport?.sourceLabel ?? "SANDBOX_DETERMINISTIC"} />
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {passports.length}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            op-passport/12.0
          </div>
        </div>

        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t ? "Verification Verdict" : "Putusan Verifikasi"}
            </span>
            <label className="text-[11px] text-slate-500 flex items-center gap-1">
              <span>{t ? "Epoch" : "Epoch"}</span>
              <input
                type="text"
                inputMode="numeric"
                value={checkEpochInput}
                onChange={(e) => setCheckEpochInput(e.target.value)}
                className="w-14 px-1.5 py-0.5 border border-slate-200 font-mono text-[11px] text-slate-900"
              />
            </label>
          </div>
          <div
            className={`font-mono text-base font-semibold mt-1 ${
              verification?.valid ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {verification?.valid ? "VERIFIED" : "REJECTED"}
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {verification && verification.errorCodes.length > 0
              ? verification.errorCodes.join(", ")
              : t
                ? "Quorum & digest valid"
                : "Kuorum & digest valid"}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Reviewer Quorum" : "Kuorum Peninjau"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {String(verification?.approvedCount ?? 0)} / 5
          </div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            min 3-of-5 · aiDirectSigning: false
          </div>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`border p-3 text-xs flex items-center gap-2 ${
            statusMessage.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {statusMessage.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 shrink-0" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      <div className="border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">{t ? "Project" : "Proyek"}</th>
              <th className="px-4 py-2.5 font-medium">{t ? "Profile" : "Profil"}</th>
              <th className="px-4 py-2.5 font-medium">{t ? "Score" : "Skor"}</th>
              <th className="px-4 py-2.5 font-medium">{t ? "Window" : "Jendela"}</th>
              <th className="px-4 py-2.5 font-medium">{t ? "Quorum" : "Kuorum"}</th>
              <th className="px-4 py-2.5 font-medium">{t ? "Status" : "Status"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {passports.map((p, idx) => {
              const check = verifyConformancePassport(p, {
                currentEpoch: parsedCheckEpoch,
              });
              const selected = idx === selectedIdx;
              return (
                <tr
                  key={`${p.passportId}-${String(idx)}`}
                  onClick={() => setSelectedIdx(idx)}
                  className={`cursor-pointer ${
                    selected ? "bg-blue-50/70" : "hover:bg-slate-50"
                  }`}
                >
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-slate-900">{p.projectName}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {p.projectSlug}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-700">
                    {p.adapterProfile}
                  </td>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-slate-900">
                    {p.compatibilityScorePercent}%
                  </td>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-slate-700">
                    Ep {String(p.validFromEpoch)}–{String(p.validUntilEpoch)}
                  </td>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-slate-700">
                    {String(p.approvedCount)}/5
                  </td>
                  <td className="px-4 py-2.5 font-mono">
                    {check.valid ? (
                      <span className="text-emerald-700 font-medium">VALID</span>
                    ) : (
                      <span className="text-red-700 font-medium">
                        {check.errorCodes[0] ?? "INVALID"}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {activePassport && (
        <div className="border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {activePassport.passportId}
              </h2>
              <p className="font-mono text-[11px] text-slate-500 mt-0.5 break-all">
                digest: {activePassport.contentDigestSha256}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCheckEpochInput(String(activePassport.validUntilEpoch + 1))}
                className="px-2.5 py-1.5 border border-amber-200 bg-amber-50 text-amber-900 text-xs font-medium flex items-center gap-1"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                {t ? "Test Expiry" : "Uji Kedaluwarsa"}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="px-3 py-1.5 border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                {downloadLabel}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-2 text-[11px]">
            {activePassport.reviewerSlots.map((slot) => (
              <div
                key={slot.slotId}
                className={`border p-2.5 ${
                  slot.approved
                    ? "border-emerald-200 bg-emerald-50"
                    : "border-slate-200 bg-slate-50"
                }`}
              >
                <div className="font-mono font-semibold text-slate-900">
                  {slot.slotId}
                </div>
                <div className="text-slate-600 mt-0.5 leading-snug">
                  {slot.role}
                </div>
                <div
                  className={`font-mono mt-1 font-medium ${
                    slot.approved ? "text-emerald-700" : "text-slate-500"
                  }`}
                >
                  {slot.approved ? "APPROVED" : "PENDING"}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Issue Sandbox Passport" : "Terbitkan Paspor Sandbox"}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-600">{t ? "Project Slug" : "Slug Proyek"}</span>
              <input
                type="text"
                disabled={auditorMode}
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 font-mono disabled:bg-slate-50"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-600">{t ? "Display Name" : "Nama Proyek"}</span>
              <input
                type="text"
                disabled={auditorMode}
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 disabled:bg-slate-50"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-600">{t ? "Adapter Profile" : "Profil Adapter"}</span>
              <select
                disabled={auditorMode}
                value={adapterProfile}
                onChange={(e) => setAdapterProfile(e.target.value as BridgeProfile)}
                className="w-full px-2.5 py-1.5 border border-slate-200 bg-white font-mono disabled:bg-slate-50"
              >
                <option value="pidualtx">pidualtx</option>
                <option value="aether-pi">aether-pi</option>
                <option value="stable-revoluter">stable-revoluter</option>
                <option value="custom">custom</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-600">{t ? "Valid Until Epoch" : "Berlaku Hingga Epoch"}</span>
              <input
                type="text"
                inputMode="numeric"
                disabled={auditorMode}
                value={validUntilEpoch}
                onChange={(e) => setValidUntilEpoch(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 font-mono disabled:bg-slate-50"
              />
            </label>
          </div>
          <div className="space-y-1 text-xs">
            <span className="text-slate-600">
              {t ? "Conformance Venue Profile" : "Profil Venue Konformansi"}
            </span>
            <select
              disabled={auditorMode}
              value={venueProfile}
              onChange={(e) => setVenueProfile(e.target.value as VenueConformanceProfile)}
              className="w-full px-2.5 py-1.5 border border-slate-200 bg-white font-mono disabled:bg-slate-50"
            >
              <option value="WALLET_PROVIDER_SDK">WALLET_PROVIDER_SDK</option>
              <option value="EXCHANGE_DEPOSIT_GATEWAY">EXCHANGE_DEPOSIT_GATEWAY</option>
              <option value="CUSTODIAN_VAULT_ADAPTER">CUSTODIAN_VAULT_ADAPTER</option>
              <option value="DOMESTIC_RAIL_SIMULATOR">DOMESTIC_RAIL_SIMULATOR</option>
            </select>
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="text-slate-600">
              {t ? "Human/Hardware Reviewer Slots (3-of-5 required)" : "Slot Peninjau Manusia/Perangkat Keras (minimal 3-dari-5)"}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PASSPORT_REVIEWER_SLOTS.map((slot) => {
                const active = selectedReviewers.includes(slot.slotId);
                return (
                  <button
                    key={slot.slotId}
                    type="button"
                    disabled={auditorMode}
                    onClick={() => toggleReviewer(slot.slotId)}
                    className={`px-2 py-1 border font-mono text-[11px] disabled:opacity-40 ${
                      active
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-slate-50 text-slate-600 border-slate-200"
                    }`}
                  >
                    {slot.slotId}
                  </button>
                );
              })}
            </div>
          </div>
          <button
            type="button"
            disabled={auditorMode}
            onClick={handleIssue}
            className="px-3.5 py-2 bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-40 flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            {t ? "Issue & Verify Passport" : "Terbitkan & Verifikasi Paspor"}
          </button>
        </div>

        <div className="border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Import & Verify External Passport JSON" : "Impor & Verifikasi JSON Paspor Eksternal"}
          </h3>
          <textarea
            rows={7}
            disabled={auditorMode}
            value={importJson}
            onChange={(e) => setImportJson(e.target.value)}
            placeholder='{"schema":"op-passport/12.0", ...}'
            className="w-full p-2.5 border border-slate-200 font-mono text-[11px] disabled:bg-slate-50"
          />
          <button
            type="button"
            disabled={auditorMode || !importJson.trim()}
            onClick={handleImport}
            className="px-3.5 py-2 border border-slate-200 bg-white text-slate-900 text-xs font-medium hover:bg-slate-50 disabled:opacity-40 flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            {t ? "Verify & Import" : "Verifikasi & Impor"}
          </button>
        </div>
      </div>
    </div>
  );
}
