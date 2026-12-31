/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * ORION-PARITY Command Center V2.0 — Sovereign Dual-Clearing Substrate (SDCS-Ω)
 * Interactive Sandbox Dashboard connected directly to all V1.0 & V2.0 packages.
 */

import { useEffect, useMemo, useState } from "react";
import { Download, Lock, Menu, RotateCcw, X } from "lucide-react";
import {
  AI_DIRECT_SIGNING,
  computeIdrMicroFromUsdMicro,
  computeUsdMicroFromMicroPi,
  type CurrencyDisplay,
  EXECUTION_MODE,
  formatBpsPercent,
  formatMicroIdr,
  formatMicroPi,
  formatMicroUsd,
  type HopType,
  type LanguageCode,
  OrionParityError,
  type ProvenanceClass,
  type RailFormat,
} from "../packages/shared/src/index.ts";
import { buildLineageMerkleTree } from "../packages/zk-lineage/src/index.ts";
import {
  createDiodeToken,
  evaluateDiodeHop,
} from "../packages/parity-diode/src/index.ts";
import { postJournalEntry } from "../packages/dual-ledger/src/index.ts";
import { evaluateReserveVault } from "../packages/reserve-vault/src/index.ts";
import { serializeOmniRail } from "../packages/omni-rail/src/index.ts";
import { buildOpEnvelopeV1 } from "../packages/pq-attest/src/index.ts";
import { COPY } from "./i18n.ts";
import {
  createDefaultPersistedStateV2,
  exportV1RollbackSnapshot,
  hydrateDiodeToken,
  loadPersistedStateV2,
  type PersistedOrionStateV2,
  savePersistedStateV2,
  serializeDiodeToken,
} from "./state.ts";
import { ZkLineageWorkbench } from "./components/ZkLineageWorkbench.tsx";
import { ParityDiodeWorkbench } from "./components/ParityDiodeWorkbench.tsx";
import { DualLedgerWorkbench } from "./components/DualLedgerWorkbench.tsx";
import { ReserveVaultWorkbench } from "./components/ReserveVaultWorkbench.tsx";
import { OmniRailWorkbench } from "./components/OmniRailWorkbench.tsx";
import { QuorumSealerWorkbench } from "./components/QuorumSealerWorkbench.tsx";
import { VerifierSdkWorkbench } from "./components/VerifierSdkWorkbench.tsx";
import { ChaosLabWorkbench } from "./components/ChaosLabWorkbench.tsx";
import { ReadinessGateWorkbench } from "./components/ReadinessGateWorkbench.tsx";

export default function App() {
  const [state, setState] = useState<PersistedOrionStateV2>(() =>
    loadPersistedStateV2()
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    savePersistedStateV2(state);
  }, [state]);

  const copy = COPY[state.language];

  const pegUsdMicro = BigInt(state.pegUsdMicro);
  const fxUsdIdr = BigInt(state.fxUsdIdr);
  const activeAmountMicroPi = BigInt(state.activeAmountMicroPi);
  const verifiedReservesUsdMicro = BigInt(state.verifiedReservesUsdMicro);
  const circulatingCbLiabilitiesUsdMicro = BigInt(
    state.circulatingCbLiabilitiesUsdMicro
  );

  // Layer 1: ZK-MLN Merkle tree
  const lineageTree = useMemo(() => {
    return buildLineageMerkleTree(
      state.lineageEvents.map((ev) => ({
        eventId: ev.eventId,
        rawSubjectId: ev.opaqueAlias,
        originClass: ev.originClass,
        amountMicroPi: BigInt(ev.amountMicroPi),
        epoch: ev.epoch,
        channelTag: ev.channelTag,
      }))
    );
  }, [state.lineageEvents]);

  // Layer 2: Parity Diode token
  const diodeToken = useMemo(
    () => hydrateDiodeToken(state.diodeToken),
    [state.diodeToken]
  );

  // Layer 4: Reserve Vault evaluation
  const reserveEvaluation = useMemo(
    () =>
      evaluateReserveVault({
        verifiedReservesUsdMicro,
        circulatingCbLiabilitiesUsdMicro,
      }),
    [verifiedReservesUsdMicro, circulatingCbLiabilitiesUsdMicro]
  );

  // Layer 5: Omni-Rail payload (preview mode; blocked status surfaced in UI)
  const railPayload = useMemo(
    () =>
      serializeOmniRail(
        state.selectedRail,
        {
          messageId: `ORION-WEB-${String(state.epoch).padStart(3, "0")}`,
          epoch: state.epoch,
          timestampIso: "2026-12-31T02:23:06.000Z",
          provenanceClass: diodeToken.provenanceClass,
          diodeState: diodeToken.diodeState,
          amountMicroPi: activeAmountMicroPi,
          pegUsdMicro,
          fxUsdIdr,
          reserveCoverageBps: reserveEvaluation.reserveCoverageBps,
          circuitBreakerState: reserveEvaluation.circuitBreakerState,
          zkLineageRoot: lineageTree.root,
          debtorRef: "SANDBOX-TREASURY-01",
          creditorRef: "SANDBOX-MERCHANT-ID",
        },
        { enforceReserveGate: false }
      ),
    [
      activeAmountMicroPi,
      diodeToken.diodeState,
      diodeToken.provenanceClass,
      fxUsdIdr,
      lineageTree.root,
      pegUsdMicro,
      reserveEvaluation.circuitBreakerState,
      reserveEvaluation.reserveCoverageBps,
      state.epoch,
      state.selectedRail,
    ]
  );

  // Layer 6: Hybrid attestation envelope (aiDirectSigning locked to false)
  const opEnvelope = useMemo(
    () =>
      buildOpEnvelopeV1({
        epoch: state.epoch,
        timestampIso: "2026-12-31T02:23:06.000Z",
        provenanceClass: diodeToken.provenanceClass,
        diodeState: diodeToken.diodeState,
        amountMicroPi: activeAmountMicroPi,
        pegUsdMicro,
        fxUsdIdr,
        zkLineageRoot: lineageTree.root,
        reserveCoverageBps: reserveEvaluation.reserveCoverageBps,
        circuitBreakerState: reserveEvaluation.circuitBreakerState,
        railFormat: state.selectedRail,
        payloadDigestSha256: railPayload.payloadDigestSha256,
        approvedSignerIds: state.approvedSignerIds,
      }),
    [
      activeAmountMicroPi,
      diodeToken.diodeState,
      diodeToken.provenanceClass,
      fxUsdIdr,
      lineageTree.root,
      pegUsdMicro,
      railPayload.payloadDigestSha256,
      reserveEvaluation.circuitBreakerState,
      reserveEvaluation.reserveCoverageBps,
      state.approvedSignerIds,
      state.epoch,
      state.selectedRail,
    ]
  );

  // Display conversions (100% pure BigInt math)
  const activeUsdMicro = computeUsdMicroFromMicroPi(
    activeAmountMicroPi,
    pegUsdMicro
  );
  const activeFiatFormatted =
    state.currency === "IDR"
      ? formatMicroIdr(computeIdrMicroFromUsdMicro(activeUsdMicro, fxUsdIdr))
      : formatMicroUsd(activeUsdMicro, 2);

  const pegFormatted =
    state.currency === "IDR"
      ? formatMicroIdr(computeIdrMicroFromUsdMicro(pegUsdMicro, fxUsdIdr))
      : formatMicroUsd(pegUsdMicro, 2);

  // --- Read-only preference & export handlers ---
  const setLanguage = (language: LanguageCode) => {
    setState((prev) => ({ ...prev, language }));
  };

  const setCurrency = (currency: CurrencyDisplay) => {
    setState((prev) => ({ ...prev, currency }));
  };

  const setAuditorMode = (auditorMode: boolean) => {
    setState((prev) => ({ ...prev, auditorMode }));
  };

  const setActiveTab = (activeTab: number) => {
    setState((prev) => ({ ...prev, activeTab }));
    setMobileNavOpen(false);
  };

  const handleExportV1Rollback = () => {
    const v1Snapshot =
      state.lastV1SnapshotJson ??
      JSON.stringify(exportV1RollbackSnapshot(state), null, 2);
    const blob = new Blob([v1Snapshot], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "orion-parity-state-v1-rollback.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  // --- State-mutating handlers (ALL guarded internally when auditorMode is true) ---
  const handleResetSandbox = () => {
    if (state.auditorMode) return;
    const fresh = createDefaultPersistedStateV2();
    setState({
      ...fresh,
      language: state.language,
      currency: state.currency,
      activeTab: state.activeTab,
    });
  };

  const handleAddLineageEvent = (input: {
    readonly originClass: ProvenanceClass;
    readonly amountMicroPi: bigint;
    readonly channelTag: string;
    readonly rawSubjectId: string;
  }) => {
    if (state.auditorMode) return;
    const nextNum = state.lineageEvents.length + 1;
    const eventId = `EVT-${String(nextNum).padStart(4, "0")}`;
    setState((prev) => ({
      ...prev,
      lineageEvents: [
        ...prev.lineageEvents,
        {
          eventId,
          originClass: input.originClass,
          amountMicroPi: input.amountMicroPi.toString(10),
          epoch: prev.epoch,
          channelTag: input.channelTag,
          opaqueAlias: input.rawSubjectId,
        },
      ],
    }));
  };

  const handleExecuteDiodeHop = (
    hopType: HopType,
    requestedTargetClass?: ProvenanceClass
  ) => {
    if (state.auditorMode) return;
    const currentToken = hydrateDiodeToken(state.diodeToken);
    const outcome = evaluateDiodeHop(
      currentToken,
      hopType,
      requestedTargetClass
    );
    setState((prev) => ({
      ...prev,
      diodeToken: serializeDiodeToken(outcome.token),
    }));
  };

  const handleResetDiodeToken = (initialClass: ProvenanceClass) => {
    if (state.auditorMode) return;
    const freshToken = createDiodeToken(
      `ORION-UNIT-${String(state.epoch).padStart(3, "0")}`,
      initialClass,
      activeAmountMicroPi
    );
    setState((prev) => ({
      ...prev,
      diodeToken: serializeDiodeToken(freshToken),
    }));
  };

  const handlePostLedgerEntry = (input: {
    readonly book: ProvenanceClass;
    readonly memo: string;
    readonly debitAccount: string;
    readonly creditAccount: string;
    readonly debitAmountMicroPi: bigint;
    readonly creditAmountMicroPi: bigint;
    readonly creditBook: ProvenanceClass;
  }): { ok: boolean; error?: string } => {
    if (state.auditorMode) {
      return { ok: false, error: "Blocked: AUDITOR read-only mode is active." };
    }
    try {
      const nextLedger = postJournalEntry(state.ledger, {
        book: input.book,
        epoch: state.epoch,
        memo: input.memo,
        lines: [
          {
            accountCode: input.debitAccount,
            book: input.book,
            side: "DEBIT",
            amountMicroPi: input.debitAmountMicroPi,
          },
          {
            accountCode: input.creditAccount,
            book: input.creditBook,
            side: "CREDIT",
            amountMicroPi: input.creditAmountMicroPi,
          },
        ],
      });
      setState((prev) => ({ ...prev, ledger: nextLedger }));
      return { ok: true };
    } catch (err) {
      if (err instanceof OrionParityError) {
        return { ok: false, error: err.message };
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Unknown ledger error",
      };
    }
  };

  const handleUpdateReserves = (
    reservesUsdMicro: bigint,
    liabilitiesUsdMicro: bigint
  ) => {
    if (state.auditorMode) return;
    setState((prev) => ({
      ...prev,
      verifiedReservesUsdMicro: reservesUsdMicro.toString(10),
      circulatingCbLiabilitiesUsdMicro: liabilitiesUsdMicro.toString(10),
    }));
  };

  const handleSelectRail = (selectedRail: RailFormat) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, selectedRail }));
  };

  const handleToggleSigner = (signerId: string) => {
    if (state.auditorMode) return;
    setState((prev) => {
      const exists = prev.approvedSignerIds.includes(signerId);
      const nextSigners = exists
        ? prev.approvedSignerIds.filter((id) => id !== signerId)
        : [...prev.approvedSignerIds, signerId];
      return { ...prev, approvedSignerIds: nextSigners };
    });
  };

  const handleIncrementEpoch = () => {
    if (state.auditorMode) return;
    setState((prev) => ({
      ...prev,
      epoch: prev.epoch + 1,
      approvedSignerIds: [],
    }));
  };

  const handleUpdateChaosSeed = (chaosSeed: string) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, chaosSeed }));
  };

  const activeLayerMeta = [
    { title: copy.layer1Title, desc: copy.layer1Desc },
    { title: copy.layer2Title, desc: copy.layer2Desc },
    { title: copy.layer3Title, desc: copy.layer3Desc },
    { title: copy.layer4Title, desc: copy.layer4Desc },
    { title: copy.layer5Title, desc: copy.layer5Desc },
    { title: copy.layer6Title, desc: copy.layer6Desc },
    { title: copy.layer7Title, desc: copy.layer7Desc },
    { title: copy.layer8Title, desc: copy.layer8Desc },
    { title: copy.layer9Title, desc: copy.layer9Desc },
  ][state.activeTab] ?? { title: copy.layer1Title, desc: copy.layer1Desc };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="px-5 py-5 border-b border-slate-200">
        <div className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
          ORION-PARITY
        </div>
        <div className="text-xs text-slate-500 mt-0.5">{copy.brandSubtitle}</div>
      </div>

      <nav
        className="flex-1 px-3 py-4 space-y-5 overflow-y-auto"
        aria-label="Architecture layers"
      >
        <div className="space-y-1">
          <div className="px-2.5 pb-1 text-[11px] font-medium text-slate-400">
            {copy.navTitleV1}
          </div>
          {copy.navSections.slice(0, 6).map((label, idx) => {
            const active = state.activeTab === idx;
            return (
              <button
                key={label}
                type="button"
                onClick={() => setActiveTab(idx)}
                className={`w-full text-left px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap truncate ${
                  active
                    ? "bg-blue-50 text-blue-900 font-semibold"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="space-y-1 pt-2 border-t border-slate-100">
          <div className="px-2.5 pb-1 text-[11px] font-medium text-slate-400">
            {copy.navTitleV2}
          </div>
          {copy.navSections.slice(6).map((label, offset) => {
            const idx = offset + 6;
            const active = state.activeTab === idx;
            return (
              <button
                key={label}
                type="button"
                onClick={() => setActiveTab(idx)}
                className={`w-full text-left px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap truncate ${
                  active
                    ? "bg-blue-50 text-blue-900 font-semibold"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </nav>

      <div className="px-4 py-4 border-t border-slate-200 space-y-2.5 text-[11px] text-slate-500">
        {state.migratedFromV1 && (
          <div className="text-emerald-700 font-medium">
            {copy.migratedBadge}
          </div>
        )}
        <button
          type="button"
          onClick={handleExportV1Rollback}
          className="w-full py-1.5 px-2.5 border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 text-[11px] font-medium flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          <Download className="w-3 h-3" />
          {copy.rollbackV1}
        </button>
        <div className="font-mono text-slate-700 pt-0.5">{EXECUTION_MODE}</div>
        <div>{copy.footerNote}</div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Persistent Non-Dismissible Execution Mode & Safety Banner */}
      <div
        role="region"
        aria-label="Sandbox execution mode notice"
        className="bg-slate-900 text-slate-100 px-4 lg:px-6 py-2 border-b border-slate-800"
      >
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-[11px]">
          <span className="font-mono font-semibold text-amber-300 whitespace-nowrap shrink-0">
            {copy.bannerTitle}
          </span>
          <span className="text-slate-300 leading-snug sm:text-right">
            {copy.bannerDisclaimer}
          </span>
        </div>
      </div>

      {state.auditorMode && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 lg:px-6 py-2">
          <div className="max-w-[1440px] mx-auto flex items-center gap-2 text-xs text-amber-900 font-medium">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>{copy.auditorBanner}</span>
          </div>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-[calc(100vh-37px)]">
          {sidebarContent}
        </aside>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-slate-900/40"
              onClick={() => setMobileNavOpen(false)}
            />
            <div className="relative w-64 max-w-[80vw] h-full bg-white shadow-xl">
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileNavOpen(false)}
                className="absolute top-4 right-4 p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
              {sidebarContent}
            </div>
          </div>
        )}

        {/* Main Content Viewport */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="bg-white border-b border-slate-200 px-4 lg:px-8 py-3.5">
            <div className="max-w-[1160px] mx-auto flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  aria-label="Open navigation"
                  onClick={() => setMobileNavOpen(true)}
                  className="lg:hidden p-1.5 border border-slate-200 text-slate-700"
                >
                  <Menu className="w-4 h-4" />
                </button>
                <div className="text-xs text-slate-500 truncate whitespace-nowrap">
                  <span>SDCS-Ω</span>
                  <span aria-hidden="true" className="mx-2 text-slate-300">/</span>
                  <span className="font-medium text-slate-900">
                    {copy.navSections[state.activeTab]}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                {/* Currency Switcher */}
                <div
                  role="group"
                  aria-label="Currency display toggle"
                  className="inline-flex border border-slate-200 bg-slate-50 p-0.5"
                >
                  {(["USD", "IDR"] as const).map((ccy) => (
                    <button
                      key={ccy}
                      type="button"
                      onClick={() => setCurrency(ccy)}
                      className={`px-2.5 py-1 text-xs font-mono font-medium transition-colors whitespace-nowrap shrink-0 ${
                        state.currency === ccy
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-500 hover:text-slate-900"
                      }`}
                    >
                      {ccy}
                    </button>
                  ))}
                </div>

                {/* Language Switcher */}
                <div
                  role="group"
                  aria-label="Language toggle"
                  className="inline-flex border border-slate-200 bg-slate-50 p-0.5"
                >
                  {(["EN", "ID"] as const).map((lng) => (
                    <button
                      key={lng}
                      type="button"
                      onClick={() => setLanguage(lng)}
                      className={`px-2.5 py-1 text-xs font-mono font-medium transition-colors whitespace-nowrap shrink-0 ${
                        state.language === lng
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-500 hover:text-slate-900"
                      }`}
                    >
                      {lng}
                    </button>
                  ))}
                </div>

                {/* Role Switcher (OPERATOR / AUDITOR) */}
                <div
                  role="group"
                  aria-label="Role access toggle"
                  className="inline-flex border border-slate-200 bg-slate-50 p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => setAuditorMode(false)}
                    className={`px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      !state.auditorMode
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    {copy.roleOperator}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuditorMode(true)}
                    className={`px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      state.auditorMode
                        ? "bg-amber-600 text-white"
                        : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    {copy.roleAuditor}
                  </button>
                </div>

                <button
                  type="button"
                  disabled={state.auditorMode}
                  onClick={handleResetSandbox}
                  className="px-2.5 py-1.5 border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  {copy.resetSandbox}
                </button>
              </div>
            </div>
          </header>

          <main className="flex-1 px-4 lg:px-8 py-6">
            <div className="max-w-[1160px] mx-auto space-y-6">
              {/* Compact 4-Column Summary Strip (pure BigInt formatted) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-slate-200 bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                <div className="p-4">
                  <div className="text-[11px] text-slate-500">
                    {copy.summaryAmountLabel}
                  </div>
                  <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
                    {formatMicroPi(activeAmountMicroPi, 6)}
                  </div>
                  <div className="font-mono tabular-nums text-xs text-slate-500 mt-0.5 truncate">
                    {activeFiatFormatted}
                  </div>
                </div>

                <div className="p-4">
                  <div className="text-[11px] text-slate-500">
                    {copy.summaryPegLabel}
                  </div>
                  <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
                    {pegFormatted}
                  </div>
                  <div className="font-mono tabular-nums text-xs text-slate-500 mt-0.5">
                    1 USD = Rp{state.fxUsdIdr} · 1n μPI = 314,159 μUSD
                  </div>
                </div>

                <div className="p-4">
                  <div className="text-[11px] text-slate-500">
                    {copy.summaryCoverageLabel}
                  </div>
                  <div
                    className={`font-mono tabular-nums text-base font-semibold mt-1 ${
                      reserveEvaluation.circuitBreakerState === "CLOSED"
                        ? "text-emerald-700"
                        : "text-red-700"
                    }`}
                  >
                    {formatBpsPercent(reserveEvaluation.reserveCoverageBps)}
                  </div>
                  <div className="font-mono text-xs text-slate-500 mt-0.5">
                    {reserveEvaluation.circuitBreakerState}
                  </div>
                </div>

                <div className="p-4">
                  <div className="text-[11px] text-slate-500">
                    {copy.summaryQuorumLabel}
                  </div>
                  <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
                    {opEnvelope.quorum.approvedCount} / {opEnvelope.quorum.totalSigners}
                  </div>
                  <div className="font-mono text-xs text-slate-500 mt-0.5">
                    aiDirectSigning: {String(AI_DIRECT_SIGNING)} · Epoch {state.epoch}
                  </div>
                </div>
              </div>

              {/* Active Workbench Heading */}
              <div className="space-y-1">
                <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                  {activeLayerMeta.title}
                </h1>
                <p className="text-sm text-slate-600 max-w-3xl">
                  {activeLayerMeta.desc}
                </p>
              </div>

              {/* Active Layer Workbench */}
              {state.activeTab === 0 && (
                <ZkLineageWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  tree={lineageTree}
                  events={state.lineageEvents}
                  epoch={state.epoch}
                  onAddEvent={handleAddLineageEvent}
                />
              )}

              {state.activeTab === 1 && (
                <ParityDiodeWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  token={diodeToken}
                  onExecuteHop={handleExecuteDiodeHop}
                  onResetToken={handleResetDiodeToken}
                />
              )}

              {state.activeTab === 2 && (
                <DualLedgerWorkbench
                  language={state.language}
                  currency={state.currency}
                  auditorMode={state.auditorMode}
                  ledger={state.ledger}
                  pegUsdMicro={pegUsdMicro}
                  fxUsdIdr={fxUsdIdr}
                  onPostEntry={handlePostLedgerEntry}
                />
              )}

              {state.activeTab === 3 && (
                <ReserveVaultWorkbench
                  language={state.language}
                  currency={state.currency}
                  auditorMode={state.auditorMode}
                  fxUsdIdr={fxUsdIdr}
                  evaluation={reserveEvaluation}
                  onUpdateReserves={handleUpdateReserves}
                />
              )}

              {state.activeTab === 4 && (
                <OmniRailWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  selectedRail={state.selectedRail}
                  onSelectRail={handleSelectRail}
                  railPayload={railPayload}
                  circuitBreakerOpen={
                    reserveEvaluation.circuitBreakerState === "CIRCUIT_BREAKER_OPEN"
                  }
                  copyLabel={copy.copyPayload}
                  copiedLabel={copy.copied}
                />
              )}

              {state.activeTab === 5 && (
                <QuorumSealerWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  envelope={opEnvelope}
                  onToggleSigner={handleToggleSigner}
                  onIncrementEpoch={handleIncrementEpoch}
                  downloadLabel={copy.downloadJson}
                />
              )}

              {state.activeTab === 6 && (
                <VerifierSdkWorkbench
                  language={state.language}
                  ledger={state.ledger}
                  activeEnvelope={opEnvelope}
                  activeZkRoot={lineageTree.root}
                />
              )}

              {state.activeTab === 7 && (
                <ChaosLabWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  seedString={state.chaosSeed}
                  onUpdateSeed={handleUpdateChaosSeed}
                />
              )}

              {state.activeTab === 8 && (
                <ReadinessGateWorkbench
                  language={state.language}
                  ledger={state.ledger}
                  activeEnvelope={opEnvelope}
                />
              )}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
