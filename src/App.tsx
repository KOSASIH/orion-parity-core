/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * ORION-PARITY Command Center V20.0 — Sovereign Dual-Clearing Substrate (SDCS-Ω)
 * Connects all V1.0–V20.0 pure-TypeScript packages into one unified web app.
 */

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Download, Lock, Menu, RotateCcw, X } from "lucide-react";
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
import type { VenueConformanceProfile } from "../packages/conformance-suite/src/index.ts";
import type {
  JurisdictionCode,
  JurisdictionRouteFormat,
} from "../packages/jurisdiction-router/src/index.ts";
import type { LiveFeedSnapshotV10 } from "../packages/live-feed-adapter/src/index.ts";
import type { ImportedDatasetReport } from "../packages/dataset-importer/src/index.ts";
import type { AdoptionProfileEntry } from "../packages/adoption-registry/src/index.ts";
import type { ConformancePassportV12 } from "../packages/conformance-passport/src/index.ts";
import type { MerchantCatalogItemInput } from "../packages/merchant-catalog/src/index.ts";
import {
  migrateEnvelopeToV13,
  type PqAlgorithmSuite,
} from "../packages/pq-migrator/src/index.ts";
import { executeTranscriptReplay } from "../packages/transcript-replay/src/index.ts";
import { COPY } from "./i18n.ts";
import {
  createDefaultPersistedStateV20,
  exportV19RollbackSnapshot,
  hydrateDiodeToken,
  loadPersistedStateV20,
  type PersistedOrionStateV20,
  savePersistedStateV20,
  type SchemaDiffFaultMode,
  serializeDiodeToken,
  type SupplyChainPreset,
  type StoredFederationLeg,
  type StoredPilotConfig,
  type StoredPilotState,
  type StoredSolvencyAccount,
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
import { PilotCapWorkbench } from "./components/PilotCapWorkbench.tsx";
import { ColdCeremonyWorkbench } from "./components/ColdCeremonyWorkbench.tsx";
import { ProofArchiveWorkbench } from "./components/ProofArchiveWorkbench.tsx";
import { FederationMeshWorkbench } from "./components/FederationMeshWorkbench.tsx";
import { ConformanceSuiteWorkbench } from "./components/ConformanceSuiteWorkbench.tsx";
import { JurisdictionRouterWorkbench } from "./components/JurisdictionRouterWorkbench.tsx";
import { BftFinalityWorkbench } from "./components/BftFinalityWorkbench.tsx";
import { ZkSolvencyWorkbench } from "./components/ZkSolvencyWorkbench.tsx";
import { ShadowGatewayWorkbench } from "./components/ShadowGatewayWorkbench.tsx";
import { AtomicNettingWorkbench } from "./components/AtomicNettingWorkbench.tsx";
import { ArbitrageGuardWorkbench } from "./components/ArbitrageGuardWorkbench.tsx";
import { AuditPackagerWorkbench } from "./components/AuditPackagerWorkbench.tsx";
import { PropertyFuzzerWorkbench } from "./components/PropertyFuzzerWorkbench.tsx";
import { FxStressWorkbench } from "./components/FxStressWorkbench.tsx";
import { PolyglotVectorsWorkbench } from "./components/PolyglotVectorsWorkbench.tsx";
import { WalRecoveryWorkbench } from "./components/WalRecoveryWorkbench.tsx";
import { EpochCompactorWorkbench } from "./components/EpochCompactorWorkbench.tsx";
import { ReproManifestWorkbench } from "./components/ReproManifestWorkbench.tsx";
import { SelfHealerWorkbench } from "./components/SelfHealerWorkbench.tsx";
import { QuarantineRegistryWorkbench } from "./components/QuarantineRegistryWorkbench.tsx";
import { RemediationPlaybookWorkbench } from "./components/RemediationPlaybookWorkbench.tsx";
import { LiveFeedWorkbench } from "./components/LiveFeedWorkbench.tsx";
import { DatasetImporterWorkbench } from "./components/DatasetImporterWorkbench.tsx";
import { SystemExplorerWorkbench } from "./components/SystemExplorerWorkbench.tsx";
import { EcosystemBridgeWorkbench } from "./components/EcosystemBridgeWorkbench.tsx";
import { AdoptionKitWorkbench } from "./components/AdoptionKitWorkbench.tsx";
import { AdoptionRegistryWorkbench } from "./components/AdoptionRegistryWorkbench.tsx";
import { ConformancePassportWorkbench } from "./components/ConformancePassportWorkbench.tsx";
import { MerchantCatalogWorkbench } from "./components/MerchantCatalogWorkbench.tsx";
import { OpenSpecPortalWorkbench } from "./components/OpenSpecPortalWorkbench.tsx";
import { PqMigratorWorkbench } from "./components/PqMigratorWorkbench.tsx";
import { TranscriptReplayWorkbench } from "./components/TranscriptReplayWorkbench.tsx";
import { ZeroTrustAuditorWorkbench } from "./components/ZeroTrustAuditorWorkbench.tsx";
import { WasmKernelParityWorkbench } from "./components/WasmKernelParityWorkbench.tsx";
import { StreamVerifierWorkbench } from "./components/StreamVerifierWorkbench.tsx";
import { PolicyLockWorkbench } from "./components/PolicyLockWorkbench.tsx";
import { DtnSyncRelayWorkbench } from "./components/DtnSyncRelayWorkbench.tsx";
import { EpochClockGuardWorkbench } from "./components/EpochClockGuardWorkbench.tsx";
import { ReplicaMergeWorkbench } from "./components/ReplicaMergeWorkbench.tsx";
import { ProofBridgeWorkbench } from "./components/ProofBridgeWorkbench.tsx";
import { FreezeGovernorWorkbench } from "./components/FreezeGovernorWorkbench.tsx";
import { ColdArchiveScrubWorkbench } from "./components/ColdArchiveScrubWorkbench.tsx";
import { DeploySmokeWorkbench } from "./components/DeploySmokeWorkbench.tsx";
import { ContributorHarnessWorkbench } from "./components/ContributorHarnessWorkbench.tsx";
import { SchemaDiffPrGateWorkbench } from "./components/SchemaDiffPrGateWorkbench.tsx";
import { ReleaseNotesWorkbench } from "./components/ReleaseNotesWorkbench.tsx";
import { SupplyChainAuditorWorkbench } from "./components/SupplyChainAuditorWorkbench.tsx";
import { CatalogIndexWorkbench } from "./components/CatalogIndexWorkbench.tsx";
import { ProvenanceBadge } from "./components/ProvenanceBadge.tsx";

const NAV_DOMAINS: ReadonlyArray<{ readonly indices: readonly number[] }> = [
  { indices: [0, 1, 2, 3, 4, 5] },
  { indices: [6, 7, 8, 15, 16, 21, 22, 23] },
  { indices: [9, 10, 11, 12, 13, 14, 17, 18, 19] },
  { indices: [20, 24, 25, 26, 27, 28, 29] },
  { indices: [30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56] },
];

export default function App() {
  const [state, setState] = useState<PersistedOrionStateV20>(() =>
    loadPersistedStateV20()
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [openDomains, setOpenDomains] = useState<Record<number, boolean>>({
    0: true,
    1: true,
    2: true,
    3: true,
    4: true,
  });

  useEffect(() => {
    savePersistedStateV20(state);
  }, [state]);

  const copy = COPY[state.language];

  const liveFxActive =
    state.fxRatePreference === "LIVE_PUBLIC_API" &&
    state.liveFeedSnapshot?.fxSourceLabel === "LIVE_PUBLIC_API";
  const pegUsdMicro = BigInt(state.pegUsdMicro);
  const fxUsdIdr = liveFxActive && state.liveFeedSnapshot
    ? BigInt(state.liveFeedSnapshot.fxUsdIdrWhole)
    : BigInt(state.fxUsdIdr);
  const activeAmountMicroPi = BigInt(state.activeAmountMicroPi);
  const verifiedReservesUsdMicro = BigInt(state.verifiedReservesUsdMicro);
  const circulatingCbLiabilitiesUsdMicro = BigInt(
    state.circulatingCbLiabilitiesUsdMicro
  );

  const lineageTree = useMemo(
    () =>
      buildLineageMerkleTree(
        state.lineageEvents.map((ev) => ({
          eventId: ev.eventId,
          rawSubjectId: ev.opaqueAlias,
          originClass: ev.originClass,
          amountMicroPi: BigInt(ev.amountMicroPi),
          epoch: ev.epoch,
          channelTag: ev.channelTag,
        }))
      ),
    [state.lineageEvents]
  );

  const diodeToken = useMemo(
    () => hydrateDiodeToken(state.diodeToken),
    [state.diodeToken]
  );

  const reserveEvaluation = useMemo(
    () =>
      evaluateReserveVault({
        verifiedReservesUsdMicro,
        circulatingCbLiabilitiesUsdMicro,
      }),
    [verifiedReservesUsdMicro, circulatingCbLiabilitiesUsdMicro]
  );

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

  // Read-only preference & export handlers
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

  const handleExportRollbackSnapshot = () => {
    const json =
      state.priorSnapshotJson ??
      JSON.stringify(exportV19RollbackSnapshot(state), null, 2);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `orion-parity-rollback-from-v20.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Mutating handlers (ALL guarded internally when auditorMode is true)
  const handleResetSandbox = () => {
    if (state.auditorMode) return;
    const fresh = createDefaultPersistedStateV20();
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

  const handleUpdatePilotConfig = (pilotConfig: StoredPilotConfig) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, pilotConfig }));
  };

  const handleUpdatePilotState = (pilotState: StoredPilotState) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, pilotState }));
  };

  const handleUpdateFederationLegs = (
    federationLegs: ReadonlyArray<StoredFederationLeg>
  ) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, federationLegs }));
  };

  const handleSelectConformanceProfile = (
    selectedConformanceProfile: VenueConformanceProfile
  ) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, selectedConformanceProfile }));
  };

  const handleSelectJurisdiction = (selectedJurisdiction: JurisdictionCode) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, selectedJurisdiction }));
  };

  const handleSelectJurisdictionRoute = (
    selectedJurisdictionRoute: JurisdictionRouteFormat
  ) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, selectedJurisdictionRoute }));
  };

  const handleToggleBftValidator = (validatorId: string) => {
    if (state.auditorMode) return;
    setState((prev) => {
      const exists = prev.bftOnlineValidators.includes(validatorId);
      const next = exists
        ? prev.bftOnlineValidators.filter((id) => id !== validatorId)
        : [...prev.bftOnlineValidators, validatorId];
      return { ...prev, bftOnlineValidators: next };
    });
  };

  const handleUpdateSolvencyAccounts = (
    solvencyAccounts: ReadonlyArray<StoredSolvencyAccount>
  ) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, solvencyAccounts }));
  };

  const handleUpdateFuzzConfig = (fuzzSeed: string, fuzzIterations: number) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, fuzzSeed, fuzzIterations }));
  };

  const handleUpdateStressParams = (
    stressRedemptionWaveBps: string,
    stressIdrReserveMicro: string
  ) => {
    if (state.auditorMode) return;
    setState((prev) => ({
      ...prev,
      stressRedemptionWaveBps,
      stressIdrReserveMicro,
    }));
  };

  const handleUpdateHealerSignals = (
    healerSignals: PersistedOrionStateV20["healerSignals"]
  ) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, healerSignals }));
  };

  const handleSaveLiveFeedSnapshot = (liveFeedSnapshot: LiveFeedSnapshotV10) => {
    if (state.auditorMode) return;
    setState((prev) => ({
      ...prev,
      liveFeedSnapshot,
      fxRatePreference:
        liveFeedSnapshot.fxSourceLabel === "LIVE_PUBLIC_API"
          ? prev.fxRatePreference
          : "FALLBACK_DEFAULT_RATE",
    }));
  };

  const handleSelectFxPreference = (
    fxRatePreference: "LIVE_PUBLIC_API" | "FALLBACK_DEFAULT_RATE"
  ) => {
    if (state.auditorMode) return;
    if (
      fxRatePreference === "LIVE_PUBLIC_API" &&
      state.liveFeedSnapshot?.fxSourceLabel !== "LIVE_PUBLIC_API"
    ) {
      return;
    }
    setState((prev) => ({ ...prev, fxRatePreference }));
  };

  const handleCommitDataset = (report: ImportedDatasetReport) => {
    if (state.auditorMode) return;
    setState((prev) => ({
      ...prev,
      importedDatasets: [report, ...prev.importedDatasets].slice(0, 12),
    }));
  };

  const handleUpdateAdoptionRegistry = (
    adoptionRegistry: ReadonlyArray<AdoptionProfileEntry>
  ) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, adoptionRegistry }));
  };

  const handleUpdatePassports = (
    conformancePassports: ReadonlyArray<ConformancePassportV12>
  ) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, conformancePassports }));
  };

  const handleUpdateCatalogItems = (
    merchantCatalogItems: ReadonlyArray<MerchantCatalogItemInput>
  ) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, merchantCatalogItems }));
  };

  const handleSimulateReserveCliff = () => {
    if (state.auditorMode) return;
    // Set reserves to exactly 9,999 bps of current circulating liabilities
    const cliffReserves = (circulatingCbLiabilitiesUsdMicro * 9_999n) / 10_000n;
    setState((prev) => ({
      ...prev,
      verifiedReservesUsdMicro: cliffReserves.toString(10),
    }));
  };

  const handleUpdatePqSuites = (
    pqSourceSuite: PqAlgorithmSuite,
    pqTargetSuite: PqAlgorithmSuite
  ) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, pqSourceSuite, pqTargetSuite }));
  };

  const replayResult = useMemo(
    () => executeTranscriptReplay(state.replayTranscript),
    [state.replayTranscript]
  );

  const sampleAttestV13Json = useMemo(() => {
    const sample = migrateEnvelopeToV13({
      legacySchema: opEnvelope.schema,
      legacyDigestSha256: opEnvelope.canonicalDigestSha256,
      sourceSuite: "ED25519_SIM",
      targetSuite: "ML_DSA_65_SIM",
      approvedReviewerIds: ["PQ-HW-01", "PQ-HW-02", "PQ-HW-03"],
      epoch: state.epoch,
      replayRootSha256: replayResult.headRootSha256,
    });
    return JSON.stringify(sample, null, 2);
  }, [opEnvelope.canonicalDigestSha256, opEnvelope.schema, replayResult.headRootSha256, state.epoch]);

  const handleUpdateStreamConfig = (
    streamChunkBytes: number,
    lastStreamSourceKind: "NDJSON_LOG" | "CAPSULE_ARCHIVE" | "WAL_ARCHIVE"
  ) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, streamChunkBytes, lastStreamSourceKind }));
  };

  const handleUpdatePolicyDiff = (next: {
    readonly minReserveBps: string;
    readonly pegUsdMicro: string;
    readonly aiDirectSigning: boolean;
    readonly allowPromotion: boolean;
    readonly mergeRails: boolean;
  }) => {
    if (state.auditorMode) return;
    setState((prev) => ({
      ...prev,
      policyDiffMinReserveBps: next.minReserveBps,
      policyDiffPegUsdMicro: next.pegUsdMicro,
      policyDiffAiDirectSigning: next.aiDirectSigning,
      policyDiffAllowPromotion: next.allowPromotion,
      policyDiffMergeRails: next.mergeRails,
    }));
  };

  const handleUpdateClockSkew = (clockMaxBackwardSkewSec: string) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, clockMaxBackwardSkewSec }));
  };

  const handleUpdateReplicas = (next: {
    readonly siteAReserveBps: string;
    readonly siteBReserveBps: string;
    readonly siteBTainted: boolean;
  }) => {
    if (state.auditorMode) return;
    setState((prev) => ({
      ...prev,
      replicaSiteAReserveBps: next.siteAReserveBps,
      replicaSiteBReserveBps: next.siteBReserveBps,
      replicaSiteBTainted: next.siteBTainted,
    }));
  };

  const handleToggleBridgeReplay = (bridgeReplayAttempted: boolean) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, bridgeReplayAttempted }));
  };

  const handleUpdateFreezeConfig = (next: {
    readonly timelockDurationEpochs: number;
    readonly reserveBps: string;
  }) => {
    if (state.auditorMode) return;
    setState((prev) => ({
      ...prev,
      freezeTimelockDurationEpochs: next.timelockDurationEpochs,
      freezeReserveBps: next.reserveBps,
    }));
  };

  const handleUpdateDeploySmokeUrl = (deploySmokeTargetUrl: string) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, deploySmokeTargetUrl }));
  };

  const handleSelectContributorFixture = (selectedContributorFixture: string) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, selectedContributorFixture }));
  };

  const handleChangeSchemaDiffFaultMode = (schemaDiffFaultMode: SchemaDiffFaultMode) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, schemaDiffFaultMode }));
  };

  const handleChangeReleaseNotesLang = (releaseNotesLang: LanguageCode) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, releaseNotesLang }));
  };

  const handleChangeSupplyChainPreset = (supplyChainPreset: SupplyChainPreset) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, supplyChainPreset }));
  };

  const handleChangeCatalogIndexQuery = (catalogIndexQuery: string) => {
    if (state.auditorMode) return;
    setState((prev) => ({ ...prev, catalogIndexQuery }));
  };

  const activeTitle = copy.layerTitles[state.activeTab] ?? copy.layerTitles[0];
  const activeDesc = copy.layerDescs[state.activeTab] ?? copy.layerDescs[0];
  const activeProvenanceLabel =
    state.activeTab === 30 || state.activeTab === 51
      ? "LIVE_PUBLIC_API"
      : state.activeTab === 31 ||
          state.activeTab === 33 ||
          state.activeTab === 41 ||
          state.activeTab === 43 ||
          state.activeTab === 52 ||
          state.activeTab === 53 ||
          state.activeTab === 55
        ? "USER_IMPORTED_FILE"
        : "SANDBOX_DETERMINISTIC";

  const toggleDomain = (domainIdx: number) => {
    setOpenDomains((prev) => ({ ...prev, [domainIdx]: !prev[domainIdx] }));
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="px-5 py-4 border-b border-slate-200">
        <div className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
          ORION-PARITY
        </div>
        <div className="text-xs text-slate-500 mt-0.5">{copy.brandSubtitle}</div>
      </div>

      <nav
        className="flex-1 px-2.5 py-3 space-y-1.5 overflow-y-auto"
        aria-label="Architecture domains"
      >
        {NAV_DOMAINS.map((domain, domainIdx) => {
          const isOpen = openDomains[domainIdx] ?? true;
          const domainTitle = copy.domainTitles[domainIdx] ?? `Domain ${domainIdx + 1}`;
          return (
            <div key={domainTitle} className="border-b border-slate-100 pb-1.5 last:border-b-0">
              <button
                type="button"
                onClick={() => toggleDomain(domainIdx)}
                className="w-full flex items-center justify-between px-2 py-1.5 text-[11px] font-semibold text-slate-500 hover:text-slate-900"
              >
                <span className="truncate">{domainTitle}</span>
                {isOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                )}
              </button>
              {isOpen && (
                <div className="space-y-0.5 mt-0.5">
                  {domain.indices.map((idx) => {
                    const label = copy.navSections[idx] ?? `View ${idx + 1}`;
                    const active = state.activeTab === idx;
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => setActiveTab(idx)}
                        className={`w-full text-left px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap truncate ${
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
              )}
            </div>
          );
        })}
      </nav>

      <div className="px-4 py-3.5 border-t border-slate-200 space-y-2 text-[11px] text-slate-500">
        {state.migratedFromVersion !== null && (
          <div className="text-emerald-700 font-medium">
            {copy.migratedNotice} (from v{state.migratedFromVersion})
          </div>
        )}
        <button
          type="button"
          onClick={handleExportRollbackSnapshot}
          className="w-full py-1.5 px-2.5 border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 text-[11px] font-medium flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          <Download className="w-3 h-3" />
          {copy.rollbackSnapshot}
        </button>
        <div className="font-mono text-slate-700 pt-0.5">{EXECUTION_MODE}</div>
        <div>{copy.footerNote}</div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Persistent Non-Dismissible Execution Mode Banner */}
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
        <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-[calc(100vh-37px)]">
          {sidebarContent}
        </aside>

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
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-slate-200 bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      {copy.summaryAmountLabel}
                    </span>
                    <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
                  </div>
                  <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
                    {formatMicroPi(activeAmountMicroPi, 6)}
                  </div>
                  <div className="font-mono tabular-nums text-xs text-slate-500 mt-0.5 truncate">
                    {activeFiatFormatted}
                  </div>
                </div>

                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      {copy.summaryPegLabel}
                    </span>
                    <ProvenanceBadge
                      label={liveFxActive ? "LIVE_PUBLIC_API" : "FALLBACK_DEFAULT_RATE"}
                    />
                  </div>
                  <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
                    {pegFormatted}
                  </div>
                  <div className="font-mono tabular-nums text-xs text-slate-500 mt-0.5">
                    1 USD = Rp{fxUsdIdr.toString(10)} · 1n μPI = 314,159 μUSD
                  </div>
                </div>

                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      {copy.summaryCoverageLabel}
                    </span>
                    <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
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
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      {copy.summaryQuorumLabel}
                    </span>
                    <ProvenanceBadge label="SANDBOX_DETERMINISTIC" />
                  </div>
                  <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
                    {opEnvelope.quorum.approvedCount} / {opEnvelope.quorum.totalSigners}
                  </div>
                  <div className="font-mono text-xs text-slate-500 mt-0.5">
                    aiDirectSigning: {String(AI_DIRECT_SIGNING)} · Epoch {state.epoch}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                    {activeTitle}
                  </h1>
                  <ProvenanceBadge label={activeProvenanceLabel} />
                </div>
                <p className="text-sm text-slate-600 max-w-3xl">{activeDesc}</p>
              </div>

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
              {state.activeTab === 9 && (
                <PilotCapWorkbench
                  language={state.language}
                  currency={state.currency}
                  auditorMode={state.auditorMode}
                  epoch={state.epoch}
                  verifiedReservesUsdMicro={verifiedReservesUsdMicro}
                  circulatingCbLiabilitiesUsdMicro={circulatingCbLiabilitiesUsdMicro}
                  fxUsdIdr={fxUsdIdr}
                  pilotConfig={state.pilotConfig}
                  pilotState={state.pilotState}
                  onUpdateConfig={handleUpdatePilotConfig}
                  onUpdateState={handleUpdatePilotState}
                />
              )}
              {state.activeTab === 10 && (
                <ColdCeremonyWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  epoch={state.epoch}
                  canonicalBatchPayload={opEnvelope.canonicalDigestSha256}
                />
              )}
              {state.activeTab === 11 && (
                <ProofArchiveWorkbench
                  language={state.language}
                  ledger={state.ledger}
                  activeEnvelope={opEnvelope}
                  chaosSeedString={state.chaosSeed}
                />
              )}
              {state.activeTab === 12 && (
                <FederationMeshWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  epoch={state.epoch}
                  legs={state.federationLegs}
                  onUpdateLegs={handleUpdateFederationLegs}
                />
              )}
              {state.activeTab === 13 && (
                <ConformanceSuiteWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  selectedProfile={state.selectedConformanceProfile}
                  onSelectProfile={handleSelectConformanceProfile}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 14 && (
                <JurisdictionRouterWorkbench
                  language={state.language}
                  currency={state.currency}
                  auditorMode={state.auditorMode}
                  epoch={state.epoch}
                  amountMicroPi={activeAmountMicroPi}
                  pegUsdMicro={pegUsdMicro}
                  fxUsdIdr={fxUsdIdr}
                  provenanceClass={diodeToken.provenanceClass}
                  diodeState={diodeToken.diodeState}
                  reserveCoverageBps={reserveEvaluation.reserveCoverageBps}
                  circuitBreakerState={reserveEvaluation.circuitBreakerState}
                  zkLineageRoot={lineageTree.root}
                  selectedJurisdiction={state.selectedJurisdiction}
                  selectedRoute={state.selectedJurisdictionRoute}
                  onSelectJurisdiction={handleSelectJurisdiction}
                  onSelectRoute={handleSelectJurisdictionRoute}
                  copyLabel={copy.copyPayload}
                  copiedLabel={copy.copied}
                />
              )}
              {state.activeTab === 15 && (
                <BftFinalityWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  epoch={state.epoch}
                  zkLineageRoot={lineageTree.root}
                  onlineValidators={state.bftOnlineValidators}
                  onToggleValidator={handleToggleBftValidator}
                />
              )}
              {state.activeTab === 16 && (
                <ZkSolvencyWorkbench
                  language={state.language}
                  currency={state.currency}
                  auditorMode={state.auditorMode}
                  epoch={state.epoch}
                  pegUsdMicro={pegUsdMicro}
                  fxUsdIdr={fxUsdIdr}
                  verifiedReservesUsdMicro={verifiedReservesUsdMicro}
                  accounts={state.solvencyAccounts}
                  onUpdateAccounts={handleUpdateSolvencyAccounts}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 17 && (
                <ShadowGatewayWorkbench
                  language={state.language}
                  currency={state.currency}
                  epoch={state.epoch}
                  pegUsdMicro={pegUsdMicro}
                  fxUsdIdr={fxUsdIdr}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 18 && (
                <AtomicNettingWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  epoch={state.epoch}
                />
              )}
              {state.activeTab === 19 && (
                <ArbitrageGuardWorkbench
                  language={state.language}
                  currency={state.currency}
                  pegUsdMicro={pegUsdMicro}
                  fxUsdIdr={fxUsdIdr}
                />
              )}
              {state.activeTab === 20 && (
                <AuditPackagerWorkbench
                  language={state.language}
                  epoch={state.epoch}
                  ledger={state.ledger}
                  activeEnvelope={opEnvelope}
                  chaosSeedString={state.chaosSeed}
                  verifiedReservesUsdMicro={verifiedReservesUsdMicro}
                  solvencyAccounts={state.solvencyAccounts}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 21 && (
                <PropertyFuzzerWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  seedString={state.fuzzSeed}
                  iterations={state.fuzzIterations}
                  onUpdateConfig={handleUpdateFuzzConfig}
                />
              )}
              {state.activeTab === 22 && (
                <FxStressWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  pegUsdMicro={pegUsdMicro}
                  redemptionWaveBps={state.stressRedemptionWaveBps}
                  idrReserveMicro={state.stressIdrReserveMicro}
                  onUpdateStressParams={handleUpdateStressParams}
                />
              )}
              {state.activeTab === 23 && (
                <PolyglotVectorsWorkbench
                  language={state.language}
                  copyLabel={copy.copyPayload}
                  copiedLabel={copy.copied}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 24 && (
                <WalRecoveryWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                />
              )}
              {state.activeTab === 25 && (
                <EpochCompactorWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                />
              )}
              {state.activeTab === 26 && (
                <ReproManifestWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 27 && (
                <SelfHealerWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  epoch={state.epoch}
                  signals={state.healerSignals}
                  onUpdateSignals={handleUpdateHealerSignals}
                />
              )}
              {state.activeTab === 28 && (
                <QuarantineRegistryWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  epoch={state.epoch}
                  signals={state.healerSignals}
                />
              )}
              {state.activeTab === 29 && (
                <RemediationPlaybookWorkbench
                  language={state.language}
                  epoch={state.epoch}
                  signals={state.healerSignals}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 30 && (
                <LiveFeedWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  snapshot={state.liveFeedSnapshot}
                  fxRatePreference={state.fxRatePreference}
                  onSaveSnapshot={handleSaveLiveFeedSnapshot}
                  onSelectFxPreference={handleSelectFxPreference}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 31 && (
                <DatasetImporterWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  epoch={state.epoch}
                  committedDatasets={state.importedDatasets}
                  onCommitDataset={handleCommitDataset}
                />
              )}
              {state.activeTab === 32 && (
                <SystemExplorerWorkbench
                  language={state.language}
                  epoch={state.epoch}
                  liveFeedSnapshot={state.liveFeedSnapshot}
                  importedDatasets={state.importedDatasets}
                  healerSignals={state.healerSignals}
                  onSelectTab={setActiveTab}
                />
              )}
              {state.activeTab === 33 && (
                <EcosystemBridgeWorkbench
                  language={state.language}
                  epoch={state.epoch}
                />
              )}
              {state.activeTab === 34 && (
                <AdoptionKitWorkbench
                  language={state.language}
                  copyLabel={copy.copyPayload}
                  copiedLabel={copy.copied}
                />
              )}
              {state.activeTab === 35 && (
                <AdoptionRegistryWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  registry={state.adoptionRegistry}
                  onUpdateRegistry={handleUpdateAdoptionRegistry}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 36 && (
                <ConformancePassportWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  epoch={state.epoch}
                  passports={state.conformancePassports}
                  onUpdatePassports={handleUpdatePassports}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 37 && (
                <MerchantCatalogWorkbench
                  language={state.language}
                  currency={state.currency}
                  auditorMode={state.auditorMode}
                  verifiedReservesUsdMicro={verifiedReservesUsdMicro}
                  circulatingCbLiabilitiesUsdMicro={circulatingCbLiabilitiesUsdMicro}
                  fxUsdIdr={fxUsdIdr}
                  liveFeedSnapshot={state.liveFeedSnapshot}
                  items={state.merchantCatalogItems}
                  onUpdateItems={handleUpdateCatalogItems}
                  onTestReserveCliff={handleSimulateReserveCliff}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 38 && (
                <OpenSpecPortalWorkbench
                  language={state.language}
                  copyLabel={copy.copyPayload}
                  copiedLabel={copy.copied}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 39 && (
                <PqMigratorWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  epoch={state.epoch}
                  legacySchema={opEnvelope.schema}
                  legacyDigestSha256={opEnvelope.canonicalDigestSha256}
                  replayRootSha256={replayResult.headRootSha256}
                  sourceSuite={state.pqSourceSuite}
                  targetSuite={state.pqTargetSuite}
                  onUpdateSuites={handleUpdatePqSuites}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 40 && (
                <TranscriptReplayWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  baselineSteps={state.replayTranscript}
                />
              )}
              {state.activeTab === 41 && (
                <ZeroTrustAuditorWorkbench
                  language={state.language}
                  sampleBundleJson={sampleAttestV13Json}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 42 && (
                <WasmKernelParityWorkbench
                  language={state.language}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 43 && (
                <StreamVerifierWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  chunkBytes={state.streamChunkBytes}
                  sourceKind={state.lastStreamSourceKind}
                  onUpdateConfig={handleUpdateStreamConfig}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 44 && (
                <PolicyLockWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  minReserveBps={state.policyDiffMinReserveBps}
                  pegUsdMicro={state.policyDiffPegUsdMicro}
                  aiDirectSigning={state.policyDiffAiDirectSigning}
                  allowPromotion={state.policyDiffAllowPromotion}
                  mergeRails={state.policyDiffMergeRails}
                  onUpdateDiff={handleUpdatePolicyDiff}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 45 && (
                <DtnSyncRelayWorkbench
                  language={state.language}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 46 && (
                <EpochClockGuardWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  maxBackwardSkewSec={state.clockMaxBackwardSkewSec}
                  onUpdateSkew={handleUpdateClockSkew}
                />
              )}
              {state.activeTab === 47 && (
                <ReplicaMergeWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  siteAReserveBps={state.replicaSiteAReserveBps}
                  siteBReserveBps={state.replicaSiteBReserveBps}
                  siteBTainted={state.replicaSiteBTainted}
                  onUpdateReplicas={handleUpdateReplicas}
                />
              )}
              {state.activeTab === 48 && (
                <ProofBridgeWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  replayAttempted={state.bridgeReplayAttempted}
                  onToggleReplay={handleToggleBridgeReplay}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 49 && (
                <FreezeGovernorWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  timelockDurationEpochs={state.freezeTimelockDurationEpochs}
                  reserveBps={state.freezeReserveBps}
                  onUpdateConfig={handleUpdateFreezeConfig}
                />
              )}
              {state.activeTab === 50 && (
                <ColdArchiveScrubWorkbench
                  language={state.language}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 51 && (
                <DeploySmokeWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  targetUrl={state.deploySmokeTargetUrl}
                  onUpdateTargetUrl={handleUpdateDeploySmokeUrl}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 52 && (
                <ContributorHarnessWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  selectedFixture={state.selectedContributorFixture}
                  onSelectFixture={handleSelectContributorFixture}
                  copyLabel={copy.copyPayload}
                  copiedLabel={copy.copied}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 53 && (
                <SchemaDiffPrGateWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  faultMode={state.schemaDiffFaultMode}
                  onChangeFaultMode={handleChangeSchemaDiffFaultMode}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 54 && (
                <ReleaseNotesWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  notesLang={state.releaseNotesLang}
                  onChangeNotesLang={handleChangeReleaseNotesLang}
                  copyLabel={copy.copyPayload}
                  copiedLabel={copy.copied}
                />
              )}
              {state.activeTab === 55 && (
                <SupplyChainAuditorWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  preset={state.supplyChainPreset}
                  onChangePreset={handleChangeSupplyChainPreset}
                  downloadLabel={copy.downloadJson}
                />
              )}
              {state.activeTab === 56 && (
                <CatalogIndexWorkbench
                  language={state.language}
                  auditorMode={state.auditorMode}
                  searchQuery={state.catalogIndexQuery}
                  onChangeQuery={handleChangeCatalogIndexQuery}
                  copyLabel={copy.copyPayload}
                  copiedLabel={copy.copied}
                  downloadLabel={copy.downloadJson}
                />
              )}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
