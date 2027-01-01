/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * Versioned localStorage persistence for V5.0 (orion-parity-state-v5) with lossless
 * automatic migration from V4.0, V3.0, V2.0, and direct V1.0 fallback, plus
 * rollback JSON export for prior snapshots.
 */

import {
  type CurrencyDisplay,
  DEFAULT_USD_IDR_RATE,
  type DiodeState,
  type LanguageCode,
  PEG_USD_MICRO,
  type ProvenanceClass,
  type RailFormat,
  STORAGE_KEY,
} from "../packages/shared/src/index.ts";
import {
  type DualLedgerState,
  seedDefaultDualLedger,
} from "../packages/dual-ledger/src/index.ts";
import {
  createDiodeToken,
  type DiodeAssetToken,
  type DiodeTransitionRecord,
} from "../packages/parity-diode/src/index.ts";
import {
  createDefaultMerchantCapConfig,
  type PilotReconciliationReceipt,
} from "../packages/pilot-cap/src/index.ts";
import { createSampleFederationLegs } from "../packages/federation-mesh/src/index.ts";
import type { VenueConformanceProfile } from "../packages/conformance-suite/src/index.ts";
import type {
  JurisdictionCode,
  JurisdictionRouteFormat,
} from "../packages/jurisdiction-router/src/index.ts";
import { createSampleSolvencyAccounts } from "../packages/zk-solvency/src/index.ts";
import type { LiveFeedSnapshotV10 } from "../packages/live-feed-adapter/src/index.ts";
import type { ImportedDatasetReport } from "../packages/dataset-importer/src/index.ts";
import { STORAGE_KEY_V10 as RUNTIME_STORAGE_KEY_V10 } from "../packages/app-runtime/src/index.ts";
import {
  type AdoptionProfileEntry,
  createDefaultAdoptionRegistry,
} from "../packages/adoption-registry/src/index.ts";
import {
  type ConformancePassportV12,
  createDefaultPassports,
} from "../packages/conformance-passport/src/index.ts";
import {
  createDefaultMerchantCatalog,
  type MerchantCatalogItemInput,
} from "../packages/merchant-catalog/src/index.ts";
import type { PqAlgorithmSuite } from "../packages/pq-migrator/src/index.ts";
import {
  createDefaultReplayTranscript,
  type ReplayStepInput,
} from "../packages/transcript-replay/src/index.ts";

export const STORAGE_KEY_V1 = STORAGE_KEY; // "orion-parity-state-v1"
export const STORAGE_KEY_V2 = "orion-parity-state-v2" as const;
export const STORAGE_KEY_V3 = "orion-parity-state-v3" as const;
export const STORAGE_KEY_V4 = "orion-parity-state-v4" as const;
export const STORAGE_KEY_V5 = "orion-parity-state-v5" as const;
export const STORAGE_KEY_V6 = "orion-parity-state-v6" as const;
export const STORAGE_KEY_V7 = "orion-parity-state-v7" as const;
export const STORAGE_KEY_V8 = "orion-parity-state-v8" as const;
export const STORAGE_KEY_V9 = "orion-parity-state-v9" as const;
export const STORAGE_KEY_V10 = RUNTIME_STORAGE_KEY_V10;
export const STORAGE_KEY_V11 = "orion-parity-state-v11" as const;
export const STORAGE_KEY_V12 = "orion-parity-state-v12" as const;
export const STORAGE_KEY_V13 = "orion-parity-state-v13" as const;
export const STORAGE_KEY_V14 = "orion-parity-state-v14" as const;
export const STORAGE_KEY_V15 = "orion-parity-state-v15" as const;
export const STORAGE_KEY_V16 = "orion-parity-state-v16" as const;
export const STORAGE_KEY_V17 = "orion-parity-state-v17" as const;
export const STORAGE_KEY_V18 = "orion-parity-state-v18" as const;
export const STORAGE_KEY_V19 = "orion-parity-state-v19" as const;
export const STORAGE_KEY_V20 = "orion-parity-state-v20" as const;

export interface StoredLineageEvent {
  readonly eventId: string;
  readonly originClass: ProvenanceClass;
  readonly amountMicroPi: string;
  readonly epoch: number;
  readonly channelTag: string;
  readonly opaqueAlias: string;
}

export interface PersistedOrionStateV1 {
  readonly version: 1;
  readonly epoch: number;
  readonly language: LanguageCode;
  readonly currency: CurrencyDisplay;
  readonly auditorMode: boolean;
  readonly activeTab: number;
  readonly pegUsdMicro: string;
  readonly fxUsdIdr: string;
  readonly activeAmountMicroPi: string;
  readonly lineageEvents: ReadonlyArray<StoredLineageEvent>;
  readonly diodeToken: {
    readonly tokenId: string;
    readonly provenanceClass: ProvenanceClass;
    readonly diodeState: "LOCKED_INTERNAL" | "TAINTED_EXCHANGE";
    readonly amountMicroPi: string;
    readonly hopCount: number;
    readonly permanentlyTainted: boolean;
    readonly history: ReadonlyArray<DiodeTransitionRecord>;
  };
  readonly ledger: DualLedgerState;
  readonly verifiedReservesUsdMicro: string;
  readonly circulatingCbLiabilitiesUsdMicro: string;
  readonly selectedRail: RailFormat;
  readonly approvedSignerIds: ReadonlyArray<string>;
}

export interface PersistedOrionStateV2
  extends Omit<PersistedOrionStateV1, "version"> {
  readonly version: 2;
  readonly migratedFromV1: boolean;
  readonly chaosSeed: string;
  readonly lastV1SnapshotJson: string | null;
}

export interface StoredPilotConfig {
  readonly merchantId: string;
  readonly merchantName: string;
  readonly perTxCapMicroPi: string;
  readonly dailyCapMicroPi: string;
  readonly epochGlobalCapMicroPi: string;
  readonly cooldownSeconds: string;
}

export interface StoredPilotState {
  readonly merchantId: string;
  readonly epoch: number;
  readonly merchantDailyUsedMicroPi: string;
  readonly epochGlobalUsedMicroPi: string;
  readonly lastSettledUnixSec: string | null;
  readonly receipts: ReadonlyArray<PilotReconciliationReceipt>;
}

export interface PersistedOrionStateV3
  extends Omit<PersistedOrionStateV2, "version"> {
  readonly version: 3;
  readonly migratedFromVersion: 1 | 2 | null;
  readonly priorSnapshotJson: string | null;
  readonly pilotConfig: StoredPilotConfig;
  readonly pilotState: StoredPilotState;
}

export interface StoredFederationLeg {
  readonly legId: string;
  readonly fromVenueId: string;
  readonly toVenueId: string;
  readonly originClass: ProvenanceClass;
  readonly originDiodeState: DiodeState;
  readonly amountMicroPi: string;
  readonly ncbMixedDustMicroPi?: string;
  readonly priorRelayState?: DiodeState;
}

export interface PersistedOrionStateV4
  extends Omit<PersistedOrionStateV3, "version" | "migratedFromVersion"> {
  readonly version: 4;
  readonly migratedFromVersion: 1 | 2 | 3 | null;
  readonly federationLegs: ReadonlyArray<StoredFederationLeg>;
  readonly selectedConformanceProfile: VenueConformanceProfile;
  readonly selectedJurisdiction: JurisdictionCode;
  readonly selectedJurisdictionRoute: JurisdictionRouteFormat;
}

export interface StoredSolvencyAccount {
  readonly rawAccountId: string;
  readonly provenanceClass: ProvenanceClass;
  readonly balanceMicroPi: string;
}

export interface PersistedOrionStateV5
  extends Omit<PersistedOrionStateV4, "version" | "migratedFromVersion"> {
  readonly version: 5;
  readonly migratedFromVersion: 1 | 2 | 3 | 4 | null;
  readonly bftOnlineValidators: ReadonlyArray<string>;
  readonly solvencyAccounts: ReadonlyArray<StoredSolvencyAccount>;
}

export interface PersistedOrionStateV6
  extends Omit<PersistedOrionStateV5, "version" | "migratedFromVersion"> {
  readonly version: 6;
  readonly migratedFromVersion: 1 | 2 | 3 | 4 | 5 | null;
  readonly marketNcbUsdMicro: string;
}

export interface PersistedOrionStateV7
  extends Omit<PersistedOrionStateV6, "version" | "migratedFromVersion"> {
  readonly version: 7;
  readonly migratedFromVersion: 1 | 2 | 3 | 4 | 5 | 6 | null;
  readonly fuzzSeed: string;
  readonly fuzzIterations: number;
  readonly stressRedemptionWaveBps: string;
  readonly stressIdrReserveMicro: string;
}

export interface PersistedOrionStateV8
  extends Omit<PersistedOrionStateV7, "version" | "migratedFromVersion"> {
  readonly version: 8;
  readonly migratedFromVersion: 1 | 2 | 3 | 4 | 5 | 6 | 7 | null;
  readonly walCommittedSeqFloor: number;
}

export interface PersistedOrionStateV9
  extends Omit<PersistedOrionStateV8, "version" | "migratedFromVersion"> {
  readonly version: 9;
  readonly migratedFromVersion: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | null;
  readonly healerSignals: {
    readonly walFault: boolean;
    readonly reserveDrop: boolean;
    readonly federationFork: boolean;
    readonly bftEquivocation: boolean;
    readonly arbitrageCycle: boolean;
  };
}

export interface PersistedOrionStateV10
  extends Omit<PersistedOrionStateV9, "version" | "migratedFromVersion"> {
  readonly version: 10;
  readonly migratedFromVersion: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | null;
  readonly liveFeedSnapshot: LiveFeedSnapshotV10 | null;
  readonly fxRatePreference: "LIVE_PUBLIC_API" | "FALLBACK_DEFAULT_RATE";
  readonly importedDatasets: ReadonlyArray<ImportedDatasetReport>;
}

export interface PersistedOrionStateV11
  extends Omit<PersistedOrionStateV10, "version" | "migratedFromVersion"> {
  readonly version: 11;
  readonly migratedFromVersion: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | null;
  readonly adoptionRegistry: ReadonlyArray<AdoptionProfileEntry>;
}

export interface PersistedOrionStateV12
  extends Omit<PersistedOrionStateV11, "version" | "migratedFromVersion"> {
  readonly version: 12;
  readonly migratedFromVersion:
    | 1
    | 2
    | 3
    | 4
    | 5
    | 6
    | 7
    | 8
    | 9
    | 10
    | 11
    | null;
  readonly conformancePassports: ReadonlyArray<ConformancePassportV12>;
  readonly merchantCatalogItems: ReadonlyArray<MerchantCatalogItemInput>;
}

export interface PersistedOrionStateV13
  extends Omit<PersistedOrionStateV12, "version" | "migratedFromVersion"> {
  readonly version: 13;
  readonly migratedFromVersion:
    | 1
    | 2
    | 3
    | 4
    | 5
    | 6
    | 7
    | 8
    | 9
    | 10
    | 11
    | 12
    | null;
  readonly pqSourceSuite: PqAlgorithmSuite;
  readonly pqTargetSuite: PqAlgorithmSuite;
  readonly replayTranscript: ReadonlyArray<ReplayStepInput>;
}

/**
 * Forward-compatible state shape allowing any existing orion-parity-state-v14
 * snapshot to migrate losslessly into orion-parity-state-v15.
 */
export interface PersistedOrionStateV14
  extends Omit<PersistedOrionStateV13, "version" | "migratedFromVersion"> {
  readonly version: 14;
  readonly migratedFromVersion:
    | 1
    | 2
    | 3
    | 4
    | 5
    | 6
    | 7
    | 8
    | 9
    | 10
    | 11
    | 12
    | 13
    | null;
}

export interface PersistedOrionStateV15
  extends Omit<PersistedOrionStateV14, "version" | "migratedFromVersion"> {
  readonly version: 15;
  readonly migratedFromVersion:
    | 1
    | 2
    | 3
    | 4
    | 5
    | 6
    | 7
    | 8
    | 9
    | 10
    | 11
    | 12
    | 13
    | 14
    | null;
  readonly streamChunkBytes: number;
  readonly lastStreamSourceKind: "NDJSON_LOG" | "CAPSULE_ARCHIVE" | "WAL_ARCHIVE";
  readonly policyDiffMinReserveBps: string;
  readonly policyDiffPegUsdMicro: string;
  readonly policyDiffAiDirectSigning: boolean;
  readonly policyDiffAllowPromotion: boolean;
  readonly policyDiffMergeRails: boolean;
}

export interface PersistedOrionStateV16
  extends Omit<PersistedOrionStateV15, "version" | "migratedFromVersion"> {
  readonly version: 16;
  readonly migratedFromVersion:
    | 1
    | 2
    | 3
    | 4
    | 5
    | 6
    | 7
    | 8
    | 9
    | 10
    | 11
    | 12
    | 13
    | 14
    | 15
    | null;
  readonly clockMaxBackwardSkewSec: string;
  readonly replicaSiteAReserveBps: string;
  readonly replicaSiteBReserveBps: string;
  readonly replicaSiteBTainted: boolean;
}

export interface PersistedOrionStateV17
  extends Omit<PersistedOrionStateV16, "version" | "migratedFromVersion"> {
  readonly version: 17;
  readonly migratedFromVersion:
    | 1
    | 2
    | 3
    | 4
    | 5
    | 6
    | 7
    | 8
    | 9
    | 10
    | 11
    | 12
    | 13
    | 14
    | 15
    | 16
    | null;
  readonly freezeTimelockDurationEpochs: number;
  readonly freezeReserveBps: string;
  readonly bridgeReplayAttempted: boolean;
}

export interface PersistedOrionStateV18
  extends Omit<PersistedOrionStateV17, "version" | "migratedFromVersion"> {
  readonly version: 18;
  readonly migratedFromVersion:
    | 1
    | 2
    | 3
    | 4
    | 5
    | 6
    | 7
    | 8
    | 9
    | 10
    | 11
    | 12
    | 13
    | 14
    | 15
    | 16
    | 17
    | null;
  readonly deploySmokeTargetUrl: string;
  readonly selectedContributorFixture: string;
}

export type SchemaDiffFaultMode =
  | "NONE"
  | "REMOVE_REQUIRED"
  | "LOOSEN_SIGNING"
  | "TYPE_CHANGE"
  | "ADDITIVE_OPTIONAL";

export interface PersistedOrionStateV19
  extends Omit<PersistedOrionStateV18, "version" | "migratedFromVersion"> {
  readonly version: 19;
  readonly migratedFromVersion:
    | 1
    | 2
    | 3
    | 4
    | 5
    | 6
    | 7
    | 8
    | 9
    | 10
    | 11
    | 12
    | 13
    | 14
    | 15
    | 16
    | 17
    | 18
    | null;
  readonly schemaDiffFaultMode: SchemaDiffFaultMode;
  readonly releaseNotesLang: LanguageCode;
}

export type SupplyChainPreset =
  | "WORKSPACE_CLEAN"
  | "INSECURE_HTTP"
  | "WILDCARD_RANGE"
  | "LEAKED_KEY_BUNDLE";

export interface PersistedOrionStateV20
  extends Omit<PersistedOrionStateV19, "version" | "migratedFromVersion"> {
  readonly version: 20;
  readonly migratedFromVersion:
    | 1
    | 2
    | 3
    | 4
    | 5
    | 6
    | 7
    | 8
    | 9
    | 10
    | 11
    | 12
    | 13
    | 14
    | 15
    | 16
    | 17
    | 18
    | 19
    | null;
  readonly supplyChainPreset: SupplyChainPreset;
  readonly catalogIndexQuery: string;
}

const DEFAULT_RESERVES_USD_MICRO = 3_455_749_000_000n;
const DEFAULT_LIABILITIES_USD_MICRO = 3_141_590_000_000n;

function defaultStoredPilotConfig(): StoredPilotConfig {
  const cfg = createDefaultMerchantCapConfig();
  return {
    merchantId: cfg.merchantId,
    merchantName: cfg.merchantName,
    perTxCapMicroPi: cfg.perTxCapMicroPi.toString(10),
    dailyCapMicroPi: cfg.dailyCapMicroPi.toString(10),
    epochGlobalCapMicroPi: cfg.epochGlobalCapMicroPi.toString(10),
    cooldownSeconds: cfg.cooldownSeconds.toString(10),
  };
}

function defaultStoredPilotState(epoch: number): StoredPilotState {
  return {
    merchantId: "ID-KNG-PILOT-001",
    epoch,
    merchantDailyUsedMicroPi: "0",
    epochGlobalUsedMicroPi: "0",
    lastSettledUnixSec: null,
    receipts: [],
  };
}

function defaultStoredFederationLegs(): ReadonlyArray<StoredFederationLeg> {
  return createSampleFederationLegs().map((leg) => ({
    legId: leg.legId,
    fromVenueId: leg.fromVenueId,
    toVenueId: leg.toVenueId,
    originClass: leg.originClass,
    originDiodeState: leg.originDiodeState,
    amountMicroPi: leg.amountMicroPi.toString(10),
    ncbMixedDustMicroPi: leg.ncbMixedDustMicroPi?.toString(10),
    priorRelayState: leg.priorRelayState,
  }));
}

function defaultBftOnlineValidators(): ReadonlyArray<string> {
  return [
    "VAL-01-TREASURY",
    "VAL-02-CLEARING",
    "VAL-03-COMPLIANCE",
    "VAL-04-AUDIT",
    "VAL-05-MERCHANT",
  ];
}

function defaultStoredSolvencyAccounts(): ReadonlyArray<StoredSolvencyAccount> {
  return createSampleSolvencyAccounts().map((a) => ({
    rawAccountId: a.rawAccountId,
    provenanceClass: a.provenanceClass,
    balanceMicroPi: a.balanceMicroPi.toString(10),
  }));
}

export function createDefaultPersistedStateV1(): PersistedOrionStateV1 {
  const initialToken = createDiodeToken("ORION-UNIT-001", "CB", 1_000_000n);
  return {
    version: 1,
    epoch: 3,
    language: "EN",
    currency: "USD",
    auditorMode: false,
    activeTab: 0,
    pegUsdMicro: PEG_USD_MICRO.toString(10),
    fxUsdIdr: DEFAULT_USD_IDR_RATE.toString(10),
    activeAmountMicroPi: "1000000",
    lineageEvents: [
      {
        eventId: "EVT-0001",
        originClass: "CB",
        amountMicroPi: "1000000",
        epoch: 1,
        channelTag: "INTERNAL_MERCHANT",
        opaqueAlias: "sandbox-merchant-origin-01",
      },
      {
        eventId: "EVT-0002",
        originClass: "CB",
        amountMicroPi: "2500000",
        epoch: 2,
        channelTag: "ECOSYSTEM_CLEARING",
        opaqueAlias: "sandbox-coop-kuningan-02",
      },
      {
        eventId: "EVT-0003",
        originClass: "NCB",
        amountMicroPi: "750000",
        epoch: 2,
        channelTag: "EXTERNAL_EXCHANGE",
        opaqueAlias: "sandbox-cex-float-03",
      },
      {
        eventId: "EVT-0004",
        originClass: "CB",
        amountMicroPi: "500000",
        epoch: 3,
        channelTag: "INTERNAL_MERCHANT",
        opaqueAlias: "sandbox-supply-node-04",
      },
    ],
    diodeToken: {
      tokenId: initialToken.tokenId,
      provenanceClass: initialToken.provenanceClass,
      diodeState: initialToken.diodeState,
      amountMicroPi: initialToken.amountMicroPi.toString(10),
      hopCount: initialToken.hopCount,
      permanentlyTainted: initialToken.permanentlyTainted,
      history: initialToken.history,
    },
    ledger: seedDefaultDualLedger(),
    verifiedReservesUsdMicro: DEFAULT_RESERVES_USD_MICRO.toString(10),
    circulatingCbLiabilitiesUsdMicro: DEFAULT_LIABILITIES_USD_MICRO.toString(10),
    selectedRail: "ISO20022_PACS_008",
    approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING"],
  };
}

export function createDefaultPersistedStateV2(): PersistedOrionStateV2 {
  return {
    ...createDefaultPersistedStateV1(),
    version: 2,
    migratedFromV1: false,
    chaosSeed: "20261231",
    lastV1SnapshotJson: null,
  };
}

export function createDefaultPersistedStateV3(): PersistedOrionStateV3 {
  const v2 = createDefaultPersistedStateV2();
  return {
    ...v2,
    version: 3,
    migratedFromVersion: null,
    priorSnapshotJson: null,
    pilotConfig: defaultStoredPilotConfig(),
    pilotState: defaultStoredPilotState(v2.epoch),
  };
}

export function createDefaultPersistedStateV4(): PersistedOrionStateV4 {
  const v3 = createDefaultPersistedStateV3();
  return {
    ...v3,
    version: 4,
    migratedFromVersion: null,
    federationLegs: defaultStoredFederationLegs(),
    selectedConformanceProfile: "EXCHANGE_DEPOSIT_GATEWAY",
    selectedJurisdiction: "GLOBAL_ISO",
    selectedJurisdictionRoute: "ISO20022_CAMT_054",
  };
}

export function createDefaultPersistedStateV5(): PersistedOrionStateV5 {
  const v4 = createDefaultPersistedStateV4();
  return {
    ...v4,
    version: 5,
    migratedFromVersion: null,
    bftOnlineValidators: defaultBftOnlineValidators(),
    solvencyAccounts: defaultStoredSolvencyAccounts(),
  };
}

export function createDefaultPersistedStateV6(): PersistedOrionStateV6 {
  const v5 = createDefaultPersistedStateV5();
  return {
    ...v5,
    version: 6,
    migratedFromVersion: null,
    marketNcbUsdMicro: "1000000",
  };
}

export function createDefaultPersistedStateV7(): PersistedOrionStateV7 {
  const v6 = createDefaultPersistedStateV6();
  return {
    ...v6,
    version: 7,
    migratedFromVersion: null,
    fuzzSeed: "2026123107",
    fuzzIterations: 1000,
    stressRedemptionWaveBps: "0",
    stressIdrReserveMicro: "26400000000000000",
  };
}

export function createDefaultPersistedStateV8(): PersistedOrionStateV8 {
  const v7 = createDefaultPersistedStateV7();
  return {
    ...v7,
    version: 8,
    migratedFromVersion: null,
    walCommittedSeqFloor: 4,
  };
}

export function createDefaultPersistedStateV9(): PersistedOrionStateV9 {
  const v8 = createDefaultPersistedStateV8();
  return {
    ...v8,
    version: 9,
    migratedFromVersion: null,
    healerSignals: {
      walFault: true,
      reserveDrop: true,
      federationFork: true,
      bftEquivocation: false,
      arbitrageCycle: true,
    },
  };
}

export function createDefaultPersistedStateV10(): PersistedOrionStateV10 {
  const v9 = createDefaultPersistedStateV9();
  return {
    ...v9,
    version: 10,
    migratedFromVersion: null,
    liveFeedSnapshot: null,
    fxRatePreference: "FALLBACK_DEFAULT_RATE",
    importedDatasets: [],
  };
}

export function createDefaultPersistedStateV11(): PersistedOrionStateV11 {
  const v10 = createDefaultPersistedStateV10();
  return {
    ...v10,
    version: 11,
    migratedFromVersion: null,
    adoptionRegistry: createDefaultAdoptionRegistry(),
  };
}

export function createDefaultPersistedStateV12(): PersistedOrionStateV12 {
  const v11 = createDefaultPersistedStateV11();
  return {
    ...v11,
    version: 12,
    migratedFromVersion: null,
    conformancePassports: createDefaultPassports(1, 200),
    merchantCatalogItems: createDefaultMerchantCatalog(),
  };
}

export function createDefaultPersistedStateV13(): PersistedOrionStateV13 {
  const v12 = createDefaultPersistedStateV12();
  return {
    ...v12,
    version: 13,
    migratedFromVersion: null,
    pqSourceSuite: "ED25519_SIM",
    pqTargetSuite: "HYBRID_ED25519_ML_DSA_65_SIM",
    replayTranscript: createDefaultReplayTranscript(),
  };
}

export function createDefaultPersistedStateV14(): PersistedOrionStateV14 {
  const v13 = createDefaultPersistedStateV13();
  return {
    ...v13,
    version: 14,
    migratedFromVersion: null,
  };
}

export function createDefaultPersistedStateV15(): PersistedOrionStateV15 {
  const v14 = createDefaultPersistedStateV14();
  return {
    ...v14,
    version: 15,
    migratedFromVersion: null,
    streamChunkBytes: 37,
    lastStreamSourceKind: "CAPSULE_ARCHIVE",
    policyDiffMinReserveBps: "10000",
    policyDiffPegUsdMicro: PEG_USD_MICRO.toString(10),
    policyDiffAiDirectSigning: false,
    policyDiffAllowPromotion: false,
    policyDiffMergeRails: false,
  };
}

export function createDefaultPersistedStateV16(): PersistedOrionStateV16 {
  const v15 = createDefaultPersistedStateV15();
  return {
    ...v15,
    version: 16,
    migratedFromVersion: null,
    clockMaxBackwardSkewSec: "0",
    replicaSiteAReserveBps: "10850",
    replicaSiteBReserveBps: "9999",
    replicaSiteBTainted: true,
  };
}

export function createDefaultPersistedStateV17(): PersistedOrionStateV17 {
  const v16 = createDefaultPersistedStateV16();
  return {
    ...v16,
    version: 17,
    migratedFromVersion: null,
    freezeTimelockDurationEpochs: 3,
    freezeReserveBps: "10250",
    bridgeReplayAttempted: false,
  };
}

export function createDefaultPersistedStateV18(): PersistedOrionStateV18 {
  const v17 = createDefaultPersistedStateV17();
  return {
    ...v17,
    version: 18,
    migratedFromVersion: null,
    deploySmokeTargetUrl: "https://orion-parity-core.vercel.app",
    selectedContributorFixture: "bridge-pidualtx.json",
  };
}

export function createDefaultPersistedStateV19(): PersistedOrionStateV19 {
  const v18 = createDefaultPersistedStateV18();
  return {
    ...v18,
    version: 19,
    migratedFromVersion: null,
    schemaDiffFaultMode: "NONE",
    releaseNotesLang: "EN",
  };
}

export function createDefaultPersistedStateV20(): PersistedOrionStateV20 {
  const v19 = createDefaultPersistedStateV19();
  return {
    ...v19,
    version: 20,
    migratedFromVersion: null,
    supplyChainPreset: "WORKSPACE_CLEAN",
    catalogIndexQuery: "",
  };
}

function validateCoreBigIntFields(state: {
  readonly pegUsdMicro: string;
  readonly fxUsdIdr: string;
  readonly activeAmountMicroPi: string;
  readonly verifiedReservesUsdMicro: string;
  readonly circulatingCbLiabilitiesUsdMicro: string;
  readonly diodeToken: { readonly amountMicroPi: string };
  readonly lineageEvents: ReadonlyArray<{ readonly amountMicroPi: string }>;
  readonly ledger: DualLedgerState;
}): void {
  BigInt(state.pegUsdMicro);
  BigInt(state.fxUsdIdr);
  BigInt(state.activeAmountMicroPi);
  BigInt(state.verifiedReservesUsdMicro);
  BigInt(state.circulatingCbLiabilitiesUsdMicro);
  BigInt(state.diodeToken.amountMicroPi);
  for (const ev of state.lineageEvents) {
    BigInt(ev.amountMicroPi);
  }
  for (const entry of state.ledger.entries) {
    BigInt(entry.totalDebitsMicroPi);
    BigInt(entry.totalCreditsMicroPi);
    for (const line of entry.lines) {
      BigInt(line.amountMicroPi);
    }
  }
}

function validatePilotBigIntFields(state: {
  readonly pilotConfig: StoredPilotConfig;
  readonly pilotState: StoredPilotState;
}): void {
  BigInt(state.pilotConfig.perTxCapMicroPi);
  BigInt(state.pilotConfig.dailyCapMicroPi);
  BigInt(state.pilotConfig.epochGlobalCapMicroPi);
  BigInt(state.pilotConfig.cooldownSeconds);
  BigInt(state.pilotState.merchantDailyUsedMicroPi);
  BigInt(state.pilotState.epochGlobalUsedMicroPi);
  if (state.pilotState.lastSettledUnixSec !== null) {
    BigInt(state.pilotState.lastSettledUnixSec);
  }
}

function validateFederationBigIntFields(
  legs: ReadonlyArray<StoredFederationLeg>
): void {
  for (const leg of legs) {
    BigInt(leg.amountMicroPi);
    if (leg.ncbMixedDustMicroPi !== undefined) {
      BigInt(leg.ncbMixedDustMicroPi);
    }
  }
}

export function migrateV1ToV2(
  v1: PersistedOrionStateV1
): PersistedOrionStateV2 {
  validateCoreBigIntFields(v1);
  return {
    ...v1,
    version: 2,
    migratedFromV1: true,
    chaosSeed: "20261231",
    lastV1SnapshotJson: JSON.stringify(v1, null, 2),
  };
}

export function migrateV2ToV3(
  v2: PersistedOrionStateV2
): PersistedOrionStateV3 {
  validateCoreBigIntFields(v2);
  BigInt(v2.chaosSeed);
  return {
    ...v2,
    version: 3,
    migratedFromVersion: 2,
    priorSnapshotJson: JSON.stringify(v2, null, 2),
    pilotConfig: defaultStoredPilotConfig(),
    pilotState: defaultStoredPilotState(v2.epoch),
  };
}

export function migrateV1ToV3(
  v1: PersistedOrionStateV1
): PersistedOrionStateV3 {
  const v2 = migrateV1ToV2(v1);
  return {
    ...migrateV2ToV3(v2),
    migratedFromVersion: 1,
    priorSnapshotJson: JSON.stringify(v1, null, 2),
  };
}

export function migrateV3ToV4(
  v3: PersistedOrionStateV3
): PersistedOrionStateV4 {
  validateCoreBigIntFields(v3);
  BigInt(v3.chaosSeed);
  validatePilotBigIntFields(v3);
  return {
    ...v3,
    version: 4,
    migratedFromVersion: 3,
    priorSnapshotJson: JSON.stringify(v3, null, 2),
    federationLegs: defaultStoredFederationLegs(),
    selectedConformanceProfile: "EXCHANGE_DEPOSIT_GATEWAY",
    selectedJurisdiction: "GLOBAL_ISO",
    selectedJurisdictionRoute: "ISO20022_CAMT_054",
  };
}

export function migrateV2ToV4(
  v2: PersistedOrionStateV2
): PersistedOrionStateV4 {
  const v3 = migrateV2ToV3(v2);
  return {
    ...migrateV3ToV4(v3),
    migratedFromVersion: 2,
    priorSnapshotJson: JSON.stringify(v2, null, 2),
  };
}

export function migrateV1ToV4(
  v1: PersistedOrionStateV1
): PersistedOrionStateV4 {
  const v3 = migrateV1ToV3(v1);
  return {
    ...migrateV3ToV4(v3),
    migratedFromVersion: 1,
    priorSnapshotJson: JSON.stringify(v1, null, 2),
  };
}

function validateSolvencyBigIntFields(
  accounts: ReadonlyArray<StoredSolvencyAccount>
): void {
  for (const a of accounts) {
    BigInt(a.balanceMicroPi);
  }
}

export function migrateV4ToV5(
  v4: PersistedOrionStateV4
): PersistedOrionStateV5 {
  validateCoreBigIntFields(v4);
  BigInt(v4.chaosSeed);
  validatePilotBigIntFields(v4);
  validateFederationBigIntFields(v4.federationLegs);
  return {
    ...v4,
    version: 5,
    migratedFromVersion: 4,
    priorSnapshotJson: JSON.stringify(v4, null, 2),
    bftOnlineValidators: defaultBftOnlineValidators(),
    solvencyAccounts: defaultStoredSolvencyAccounts(),
  };
}

export function migrateV3ToV5(
  v3: PersistedOrionStateV3
): PersistedOrionStateV5 {
  const v4 = migrateV3ToV4(v3);
  return {
    ...migrateV4ToV5(v4),
    migratedFromVersion: 3,
    priorSnapshotJson: JSON.stringify(v3, null, 2),
  };
}

export function migrateV2ToV5(
  v2: PersistedOrionStateV2
): PersistedOrionStateV5 {
  const v4 = migrateV2ToV4(v2);
  return {
    ...migrateV4ToV5(v4),
    migratedFromVersion: 2,
    priorSnapshotJson: JSON.stringify(v2, null, 2),
  };
}

export function migrateV1ToV5(
  v1: PersistedOrionStateV1
): PersistedOrionStateV5 {
  const v4 = migrateV1ToV4(v1);
  return {
    ...migrateV4ToV5(v4),
    migratedFromVersion: 1,
    priorSnapshotJson: JSON.stringify(v1, null, 2),
  };
}

export function migrateV5ToV6(
  v5: PersistedOrionStateV5
): PersistedOrionStateV6 {
  validateCoreBigIntFields(v5);
  BigInt(v5.chaosSeed);
  validatePilotBigIntFields(v5);
  validateFederationBigIntFields(v5.federationLegs);
  validateSolvencyBigIntFields(v5.solvencyAccounts);
  return {
    ...v5,
    version: 6,
    migratedFromVersion: 5,
    priorSnapshotJson: JSON.stringify(v5, null, 2),
    marketNcbUsdMicro: "1000000",
  };
}

export function migrateV4ToV6(
  v4: PersistedOrionStateV4
): PersistedOrionStateV6 {
  const v5 = migrateV4ToV5(v4);
  return {
    ...migrateV5ToV6(v5),
    migratedFromVersion: 4,
    priorSnapshotJson: JSON.stringify(v4, null, 2),
  };
}

export function migrateV3ToV6(
  v3: PersistedOrionStateV3
): PersistedOrionStateV6 {
  const v5 = migrateV3ToV5(v3);
  return {
    ...migrateV5ToV6(v5),
    migratedFromVersion: 3,
    priorSnapshotJson: JSON.stringify(v3, null, 2),
  };
}

export function migrateV2ToV6(
  v2: PersistedOrionStateV2
): PersistedOrionStateV6 {
  const v5 = migrateV2ToV5(v2);
  return {
    ...migrateV5ToV6(v5),
    migratedFromVersion: 2,
    priorSnapshotJson: JSON.stringify(v2, null, 2),
  };
}

export function migrateV1ToV6(
  v1: PersistedOrionStateV1
): PersistedOrionStateV6 {
  const v5 = migrateV1ToV5(v1);
  return {
    ...migrateV5ToV6(v5),
    migratedFromVersion: 1,
    priorSnapshotJson: JSON.stringify(v1, null, 2),
  };
}

export function migrateV6ToV7(
  v6: PersistedOrionStateV6
): PersistedOrionStateV7 {
  validateCoreBigIntFields(v6);
  BigInt(v6.chaosSeed);
  validatePilotBigIntFields(v6);
  validateFederationBigIntFields(v6.federationLegs);
  validateSolvencyBigIntFields(v6.solvencyAccounts);
  BigInt(v6.marketNcbUsdMicro);
  return {
    ...v6,
    version: 7,
    migratedFromVersion: 6,
    priorSnapshotJson: JSON.stringify(v6, null, 2),
    fuzzSeed: "2026123107",
    fuzzIterations: 1000,
    stressRedemptionWaveBps: "0",
    stressIdrReserveMicro: "26400000000000000",
  };
}

export function migrateV5ToV7(
  v5: PersistedOrionStateV5
): PersistedOrionStateV7 {
  const v6 = migrateV5ToV6(v5);
  return {
    ...migrateV6ToV7(v6),
    migratedFromVersion: 5,
    priorSnapshotJson: JSON.stringify(v5, null, 2),
  };
}

export function migrateV4ToV7(
  v4: PersistedOrionStateV4
): PersistedOrionStateV7 {
  const v6 = migrateV4ToV6(v4);
  return {
    ...migrateV6ToV7(v6),
    migratedFromVersion: 4,
    priorSnapshotJson: JSON.stringify(v4, null, 2),
  };
}

export function migrateV3ToV7(
  v3: PersistedOrionStateV3
): PersistedOrionStateV7 {
  const v6 = migrateV3ToV6(v3);
  return {
    ...migrateV6ToV7(v6),
    migratedFromVersion: 3,
    priorSnapshotJson: JSON.stringify(v3, null, 2),
  };
}

export function migrateV2ToV7(
  v2: PersistedOrionStateV2
): PersistedOrionStateV7 {
  const v6 = migrateV2ToV6(v2);
  return {
    ...migrateV6ToV7(v6),
    migratedFromVersion: 2,
    priorSnapshotJson: JSON.stringify(v2, null, 2),
  };
}

export function migrateV1ToV7(
  v1: PersistedOrionStateV1
): PersistedOrionStateV7 {
  const v6 = migrateV1ToV6(v1);
  return {
    ...migrateV6ToV7(v6),
    migratedFromVersion: 1,
    priorSnapshotJson: JSON.stringify(v1, null, 2),
  };
}

export function migrateV7ToV8(
  v7: PersistedOrionStateV7
): PersistedOrionStateV8 {
  validateCoreBigIntFields(v7);
  BigInt(v7.chaosSeed);
  validatePilotBigIntFields(v7);
  validateFederationBigIntFields(v7.federationLegs);
  validateSolvencyBigIntFields(v7.solvencyAccounts);
  BigInt(v7.marketNcbUsdMicro);
  BigInt(v7.fuzzSeed);
  BigInt(v7.stressRedemptionWaveBps);
  BigInt(v7.stressIdrReserveMicro);
  return {
    ...v7,
    version: 8,
    migratedFromVersion: 7,
    priorSnapshotJson: JSON.stringify(v7, null, 2),
    walCommittedSeqFloor: 4,
  };
}

export function migrateV6ToV8(v6: PersistedOrionStateV6): PersistedOrionStateV8 {
  return {
    ...migrateV7ToV8(migrateV6ToV7(v6)),
    migratedFromVersion: 6,
    priorSnapshotJson: JSON.stringify(v6, null, 2),
  };
}

export function migrateV5ToV8(v5: PersistedOrionStateV5): PersistedOrionStateV8 {
  return {
    ...migrateV7ToV8(migrateV5ToV7(v5)),
    migratedFromVersion: 5,
    priorSnapshotJson: JSON.stringify(v5, null, 2),
  };
}

export function migrateV4ToV8(v4: PersistedOrionStateV4): PersistedOrionStateV8 {
  return {
    ...migrateV7ToV8(migrateV4ToV7(v4)),
    migratedFromVersion: 4,
    priorSnapshotJson: JSON.stringify(v4, null, 2),
  };
}

export function migrateV3ToV8(v3: PersistedOrionStateV3): PersistedOrionStateV8 {
  return {
    ...migrateV7ToV8(migrateV3ToV7(v3)),
    migratedFromVersion: 3,
    priorSnapshotJson: JSON.stringify(v3, null, 2),
  };
}

export function migrateV2ToV8(v2: PersistedOrionStateV2): PersistedOrionStateV8 {
  return {
    ...migrateV7ToV8(migrateV2ToV7(v2)),
    migratedFromVersion: 2,
    priorSnapshotJson: JSON.stringify(v2, null, 2),
  };
}

export function migrateV1ToV8(v1: PersistedOrionStateV1): PersistedOrionStateV8 {
  return {
    ...migrateV7ToV8(migrateV1ToV7(v1)),
    migratedFromVersion: 1,
    priorSnapshotJson: JSON.stringify(v1, null, 2),
  };
}

const DEFAULT_HEALER_SIGNALS = {
  walFault: true,
  reserveDrop: true,
  federationFork: true,
  bftEquivocation: false,
  arbitrageCycle: true,
} as const;

export function migrateV8ToV9(v8: PersistedOrionStateV8): PersistedOrionStateV9 {
  validateCoreBigIntFields(v8);
  BigInt(v8.chaosSeed);
  validatePilotBigIntFields(v8);
  validateFederationBigIntFields(v8.federationLegs);
  validateSolvencyBigIntFields(v8.solvencyAccounts);
  BigInt(v8.marketNcbUsdMicro);
  BigInt(v8.fuzzSeed);
  BigInt(v8.stressRedemptionWaveBps);
  BigInt(v8.stressIdrReserveMicro);
  return {
    ...v8,
    version: 9,
    migratedFromVersion: 8,
    priorSnapshotJson: JSON.stringify(v8, null, 2),
    healerSignals: { ...DEFAULT_HEALER_SIGNALS },
  };
}

export function migrateV7ToV9(v7: PersistedOrionStateV7): PersistedOrionStateV9 {
  return {
    ...migrateV8ToV9(migrateV7ToV8(v7)),
    migratedFromVersion: 7,
    priorSnapshotJson: JSON.stringify(v7, null, 2),
  };
}

export function migrateV6ToV9(v6: PersistedOrionStateV6): PersistedOrionStateV9 {
  return {
    ...migrateV8ToV9(migrateV6ToV8(v6)),
    migratedFromVersion: 6,
    priorSnapshotJson: JSON.stringify(v6, null, 2),
  };
}

export function migrateV5ToV9(v5: PersistedOrionStateV5): PersistedOrionStateV9 {
  return {
    ...migrateV8ToV9(migrateV5ToV8(v5)),
    migratedFromVersion: 5,
    priorSnapshotJson: JSON.stringify(v5, null, 2),
  };
}

export function migrateV4ToV9(v4: PersistedOrionStateV4): PersistedOrionStateV9 {
  return {
    ...migrateV8ToV9(migrateV4ToV8(v4)),
    migratedFromVersion: 4,
    priorSnapshotJson: JSON.stringify(v4, null, 2),
  };
}

export function migrateV3ToV9(v3: PersistedOrionStateV3): PersistedOrionStateV9 {
  return {
    ...migrateV8ToV9(migrateV3ToV8(v3)),
    migratedFromVersion: 3,
    priorSnapshotJson: JSON.stringify(v3, null, 2),
  };
}

export function migrateV2ToV9(v2: PersistedOrionStateV2): PersistedOrionStateV9 {
  return {
    ...migrateV8ToV9(migrateV2ToV8(v2)),
    migratedFromVersion: 2,
    priorSnapshotJson: JSON.stringify(v2, null, 2),
  };
}

export function migrateV1ToV9(v1: PersistedOrionStateV1): PersistedOrionStateV9 {
  return {
    ...migrateV8ToV9(migrateV1ToV8(v1)),
    migratedFromVersion: 1,
    priorSnapshotJson: JSON.stringify(v1, null, 2),
  };
}

export function migrateV9ToV10(v9: PersistedOrionStateV9): PersistedOrionStateV10 {
  validateCoreBigIntFields(v9);
  BigInt(v9.chaosSeed);
  validatePilotBigIntFields(v9);
  validateFederationBigIntFields(v9.federationLegs);
  validateSolvencyBigIntFields(v9.solvencyAccounts);
  BigInt(v9.marketNcbUsdMicro);
  BigInt(v9.fuzzSeed);
  BigInt(v9.stressRedemptionWaveBps);
  BigInt(v9.stressIdrReserveMicro);
  return {
    ...v9,
    version: 10,
    migratedFromVersion: 9,
    priorSnapshotJson: JSON.stringify(v9, null, 2),
    liveFeedSnapshot: null,
    fxRatePreference: "FALLBACK_DEFAULT_RATE",
    importedDatasets: [],
  };
}

export function migrateV8ToV10(v8: PersistedOrionStateV8): PersistedOrionStateV10 {
  return {
    ...migrateV9ToV10(migrateV8ToV9(v8)),
    migratedFromVersion: 8,
    priorSnapshotJson: JSON.stringify(v8, null, 2),
  };
}

export function migrateV7ToV10(v7: PersistedOrionStateV7): PersistedOrionStateV10 {
  return {
    ...migrateV9ToV10(migrateV7ToV9(v7)),
    migratedFromVersion: 7,
    priorSnapshotJson: JSON.stringify(v7, null, 2),
  };
}

export function migrateV6ToV10(v6: PersistedOrionStateV6): PersistedOrionStateV10 {
  return {
    ...migrateV9ToV10(migrateV6ToV9(v6)),
    migratedFromVersion: 6,
    priorSnapshotJson: JSON.stringify(v6, null, 2),
  };
}

export function migrateV5ToV10(v5: PersistedOrionStateV5): PersistedOrionStateV10 {
  return {
    ...migrateV9ToV10(migrateV5ToV9(v5)),
    migratedFromVersion: 5,
    priorSnapshotJson: JSON.stringify(v5, null, 2),
  };
}

export function migrateV4ToV10(v4: PersistedOrionStateV4): PersistedOrionStateV10 {
  return {
    ...migrateV9ToV10(migrateV4ToV9(v4)),
    migratedFromVersion: 4,
    priorSnapshotJson: JSON.stringify(v4, null, 2),
  };
}

export function migrateV3ToV10(v3: PersistedOrionStateV3): PersistedOrionStateV10 {
  return {
    ...migrateV9ToV10(migrateV3ToV9(v3)),
    migratedFromVersion: 3,
    priorSnapshotJson: JSON.stringify(v3, null, 2),
  };
}

export function migrateV2ToV10(v2: PersistedOrionStateV2): PersistedOrionStateV10 {
  return {
    ...migrateV9ToV10(migrateV2ToV9(v2)),
    migratedFromVersion: 2,
    priorSnapshotJson: JSON.stringify(v2, null, 2),
  };
}

export function migrateV1ToV10(v1: PersistedOrionStateV1): PersistedOrionStateV10 {
  return {
    ...migrateV9ToV10(migrateV1ToV9(v1)),
    migratedFromVersion: 1,
    priorSnapshotJson: JSON.stringify(v1, null, 2),
  };
}

export function migrateV10ToV11(
  v10: PersistedOrionStateV10
): PersistedOrionStateV11 {
  validateCoreBigIntFields(v10);
  BigInt(v10.chaosSeed);
  validatePilotBigIntFields(v10);
  validateFederationBigIntFields(v10.federationLegs);
  validateSolvencyBigIntFields(v10.solvencyAccounts);
  BigInt(v10.marketNcbUsdMicro);
  BigInt(v10.fuzzSeed);
  BigInt(v10.stressRedemptionWaveBps);
  BigInt(v10.stressIdrReserveMicro);
  return {
    ...v10,
    version: 11,
    migratedFromVersion: 10,
    priorSnapshotJson: JSON.stringify(v10, null, 2),
    adoptionRegistry: createDefaultAdoptionRegistry(),
  };
}

export function migrateV9ToV11(v9: PersistedOrionStateV9): PersistedOrionStateV11 {
  return { ...migrateV10ToV11(migrateV9ToV10(v9)), migratedFromVersion: 9, priorSnapshotJson: JSON.stringify(v9, null, 2) };
}
export function migrateV8ToV11(v8: PersistedOrionStateV8): PersistedOrionStateV11 {
  return { ...migrateV10ToV11(migrateV8ToV10(v8)), migratedFromVersion: 8, priorSnapshotJson: JSON.stringify(v8, null, 2) };
}
export function migrateV7ToV11(v7: PersistedOrionStateV7): PersistedOrionStateV11 {
  return { ...migrateV10ToV11(migrateV7ToV10(v7)), migratedFromVersion: 7, priorSnapshotJson: JSON.stringify(v7, null, 2) };
}
export function migrateV6ToV11(v6: PersistedOrionStateV6): PersistedOrionStateV11 {
  return { ...migrateV10ToV11(migrateV6ToV10(v6)), migratedFromVersion: 6, priorSnapshotJson: JSON.stringify(v6, null, 2) };
}
export function migrateV5ToV11(v5: PersistedOrionStateV5): PersistedOrionStateV11 {
  return { ...migrateV10ToV11(migrateV5ToV10(v5)), migratedFromVersion: 5, priorSnapshotJson: JSON.stringify(v5, null, 2) };
}
export function migrateV4ToV11(v4: PersistedOrionStateV4): PersistedOrionStateV11 {
  return { ...migrateV10ToV11(migrateV4ToV10(v4)), migratedFromVersion: 4, priorSnapshotJson: JSON.stringify(v4, null, 2) };
}
export function migrateV3ToV11(v3: PersistedOrionStateV3): PersistedOrionStateV11 {
  return { ...migrateV10ToV11(migrateV3ToV10(v3)), migratedFromVersion: 3, priorSnapshotJson: JSON.stringify(v3, null, 2) };
}
export function migrateV2ToV11(v2: PersistedOrionStateV2): PersistedOrionStateV11 {
  return { ...migrateV10ToV11(migrateV2ToV10(v2)), migratedFromVersion: 2, priorSnapshotJson: JSON.stringify(v2, null, 2) };
}
export function migrateV1ToV11(v1: PersistedOrionStateV1): PersistedOrionStateV11 {
  return { ...migrateV10ToV11(migrateV1ToV10(v1)), migratedFromVersion: 1, priorSnapshotJson: JSON.stringify(v1, null, 2) };
}

export function migrateV11ToV12(
  v11: PersistedOrionStateV11
): PersistedOrionStateV12 {
  validateCoreBigIntFields(v11);
  BigInt(v11.chaosSeed);
  validatePilotBigIntFields(v11);
  validateFederationBigIntFields(v11.federationLegs);
  validateSolvencyBigIntFields(v11.solvencyAccounts);
  BigInt(v11.marketNcbUsdMicro);
  BigInt(v11.fuzzSeed);
  BigInt(v11.stressRedemptionWaveBps);
  BigInt(v11.stressIdrReserveMicro);
  return {
    ...v11,
    version: 12,
    migratedFromVersion: 11,
    priorSnapshotJson: JSON.stringify(v11, null, 2),
    conformancePassports: createDefaultPassports(1, 200),
    merchantCatalogItems: createDefaultMerchantCatalog(),
  };
}

export function migrateV10ToV12(v10: PersistedOrionStateV10): PersistedOrionStateV12 {
  return { ...migrateV11ToV12(migrateV10ToV11(v10)), migratedFromVersion: 10, priorSnapshotJson: JSON.stringify(v10, null, 2) };
}
export function migrateV9ToV12(v9: PersistedOrionStateV9): PersistedOrionStateV12 {
  return { ...migrateV11ToV12(migrateV9ToV11(v9)), migratedFromVersion: 9, priorSnapshotJson: JSON.stringify(v9, null, 2) };
}
export function migrateV8ToV12(v8: PersistedOrionStateV8): PersistedOrionStateV12 {
  return { ...migrateV11ToV12(migrateV8ToV11(v8)), migratedFromVersion: 8, priorSnapshotJson: JSON.stringify(v8, null, 2) };
}
export function migrateV7ToV12(v7: PersistedOrionStateV7): PersistedOrionStateV12 {
  return { ...migrateV11ToV12(migrateV7ToV11(v7)), migratedFromVersion: 7, priorSnapshotJson: JSON.stringify(v7, null, 2) };
}
export function migrateV6ToV12(v6: PersistedOrionStateV6): PersistedOrionStateV12 {
  return { ...migrateV11ToV12(migrateV6ToV11(v6)), migratedFromVersion: 6, priorSnapshotJson: JSON.stringify(v6, null, 2) };
}
export function migrateV5ToV12(v5: PersistedOrionStateV5): PersistedOrionStateV12 {
  return { ...migrateV11ToV12(migrateV5ToV11(v5)), migratedFromVersion: 5, priorSnapshotJson: JSON.stringify(v5, null, 2) };
}
export function migrateV4ToV12(v4: PersistedOrionStateV4): PersistedOrionStateV12 {
  return { ...migrateV11ToV12(migrateV4ToV11(v4)), migratedFromVersion: 4, priorSnapshotJson: JSON.stringify(v4, null, 2) };
}
export function migrateV3ToV12(v3: PersistedOrionStateV3): PersistedOrionStateV12 {
  return { ...migrateV11ToV12(migrateV3ToV11(v3)), migratedFromVersion: 3, priorSnapshotJson: JSON.stringify(v3, null, 2) };
}
export function migrateV2ToV12(v2: PersistedOrionStateV2): PersistedOrionStateV12 {
  return { ...migrateV11ToV12(migrateV2ToV11(v2)), migratedFromVersion: 2, priorSnapshotJson: JSON.stringify(v2, null, 2) };
}
export function migrateV1ToV12(v1: PersistedOrionStateV1): PersistedOrionStateV12 {
  return { ...migrateV11ToV12(migrateV1ToV11(v1)), migratedFromVersion: 1, priorSnapshotJson: JSON.stringify(v1, null, 2) };
}

export function migrateV12ToV13(
  v12: PersistedOrionStateV12
): PersistedOrionStateV13 {
  validateCoreBigIntFields(v12);
  BigInt(v12.chaosSeed);
  validatePilotBigIntFields(v12);
  validateFederationBigIntFields(v12.federationLegs);
  validateSolvencyBigIntFields(v12.solvencyAccounts);
  BigInt(v12.marketNcbUsdMicro);
  BigInt(v12.fuzzSeed);
  BigInt(v12.stressRedemptionWaveBps);
  BigInt(v12.stressIdrReserveMicro);
  return {
    ...v12,
    version: 13,
    migratedFromVersion: 12,
    priorSnapshotJson: JSON.stringify(v12, null, 2),
    pqSourceSuite: "ED25519_SIM",
    pqTargetSuite: "HYBRID_ED25519_ML_DSA_65_SIM",
    replayTranscript: createDefaultReplayTranscript(),
  };
}

export function migrateV11ToV13(v11: PersistedOrionStateV11): PersistedOrionStateV13 {
  return { ...migrateV12ToV13(migrateV11ToV12(v11)), migratedFromVersion: 11, priorSnapshotJson: JSON.stringify(v11, null, 2) };
}
export function migrateV10ToV13(v10: PersistedOrionStateV10): PersistedOrionStateV13 {
  return { ...migrateV12ToV13(migrateV10ToV12(v10)), migratedFromVersion: 10, priorSnapshotJson: JSON.stringify(v10, null, 2) };
}
export function migrateV9ToV13(v9: PersistedOrionStateV9): PersistedOrionStateV13 {
  return { ...migrateV12ToV13(migrateV9ToV12(v9)), migratedFromVersion: 9, priorSnapshotJson: JSON.stringify(v9, null, 2) };
}
export function migrateV8ToV13(v8: PersistedOrionStateV8): PersistedOrionStateV13 {
  return { ...migrateV12ToV13(migrateV8ToV12(v8)), migratedFromVersion: 8, priorSnapshotJson: JSON.stringify(v8, null, 2) };
}
export function migrateV7ToV13(v7: PersistedOrionStateV7): PersistedOrionStateV13 {
  return { ...migrateV12ToV13(migrateV7ToV12(v7)), migratedFromVersion: 7, priorSnapshotJson: JSON.stringify(v7, null, 2) };
}
export function migrateV6ToV13(v6: PersistedOrionStateV6): PersistedOrionStateV13 {
  return { ...migrateV12ToV13(migrateV6ToV12(v6)), migratedFromVersion: 6, priorSnapshotJson: JSON.stringify(v6, null, 2) };
}
export function migrateV5ToV13(v5: PersistedOrionStateV5): PersistedOrionStateV13 {
  return { ...migrateV12ToV13(migrateV5ToV12(v5)), migratedFromVersion: 5, priorSnapshotJson: JSON.stringify(v5, null, 2) };
}
export function migrateV4ToV13(v4: PersistedOrionStateV4): PersistedOrionStateV13 {
  return { ...migrateV12ToV13(migrateV4ToV12(v4)), migratedFromVersion: 4, priorSnapshotJson: JSON.stringify(v4, null, 2) };
}
export function migrateV3ToV13(v3: PersistedOrionStateV3): PersistedOrionStateV13 {
  return { ...migrateV12ToV13(migrateV3ToV12(v3)), migratedFromVersion: 3, priorSnapshotJson: JSON.stringify(v3, null, 2) };
}
export function migrateV2ToV13(v2: PersistedOrionStateV2): PersistedOrionStateV13 {
  return { ...migrateV12ToV13(migrateV2ToV12(v2)), migratedFromVersion: 2, priorSnapshotJson: JSON.stringify(v2, null, 2) };
}
export function migrateV1ToV13(v1: PersistedOrionStateV1): PersistedOrionStateV13 {
  return { ...migrateV12ToV13(migrateV1ToV12(v1)), migratedFromVersion: 1, priorSnapshotJson: JSON.stringify(v1, null, 2) };
}

export function migrateV13ToV15(
  v13: PersistedOrionStateV13
): PersistedOrionStateV15 {
  validateCoreBigIntFields(v13);
  BigInt(v13.chaosSeed);
  validatePilotBigIntFields(v13);
  validateFederationBigIntFields(v13.federationLegs);
  validateSolvencyBigIntFields(v13.solvencyAccounts);
  BigInt(v13.marketNcbUsdMicro);
  BigInt(v13.fuzzSeed);
  BigInt(v13.stressRedemptionWaveBps);
  BigInt(v13.stressIdrReserveMicro);
  return {
    ...v13,
    version: 15,
    migratedFromVersion: 13,
    priorSnapshotJson: JSON.stringify(v13, null, 2),
    streamChunkBytes: 37,
    lastStreamSourceKind: "CAPSULE_ARCHIVE",
    policyDiffMinReserveBps: "10000",
    policyDiffPegUsdMicro: PEG_USD_MICRO.toString(10),
    policyDiffAiDirectSigning: false,
    policyDiffAllowPromotion: false,
    policyDiffMergeRails: false,
  };
}

export function migrateV14ToV15(
  v14: PersistedOrionStateV14
): PersistedOrionStateV15 {
  validateCoreBigIntFields(v14);
  BigInt(v14.chaosSeed);
  validatePilotBigIntFields(v14);
  validateFederationBigIntFields(v14.federationLegs);
  validateSolvencyBigIntFields(v14.solvencyAccounts);
  BigInt(v14.marketNcbUsdMicro);
  BigInt(v14.fuzzSeed);
  BigInt(v14.stressRedemptionWaveBps);
  BigInt(v14.stressIdrReserveMicro);
  return {
    ...v14,
    version: 15,
    migratedFromVersion: 14,
    priorSnapshotJson: JSON.stringify(v14, null, 2),
    streamChunkBytes: 37,
    lastStreamSourceKind: "CAPSULE_ARCHIVE",
    policyDiffMinReserveBps: "10000",
    policyDiffPegUsdMicro: PEG_USD_MICRO.toString(10),
    policyDiffAiDirectSigning: false,
    policyDiffAllowPromotion: false,
    policyDiffMergeRails: false,
  };
}

export function migrateV12ToV15(v12: PersistedOrionStateV12): PersistedOrionStateV15 {
  return { ...migrateV13ToV15(migrateV12ToV13(v12)), migratedFromVersion: 12, priorSnapshotJson: JSON.stringify(v12, null, 2) };
}
export function migrateV11ToV15(v11: PersistedOrionStateV11): PersistedOrionStateV15 {
  return { ...migrateV13ToV15(migrateV11ToV13(v11)), migratedFromVersion: 11, priorSnapshotJson: JSON.stringify(v11, null, 2) };
}
export function migrateV10ToV15(v10: PersistedOrionStateV10): PersistedOrionStateV15 {
  return { ...migrateV13ToV15(migrateV10ToV13(v10)), migratedFromVersion: 10, priorSnapshotJson: JSON.stringify(v10, null, 2) };
}
export function migrateV9ToV15(v9: PersistedOrionStateV9): PersistedOrionStateV15 {
  return { ...migrateV13ToV15(migrateV9ToV13(v9)), migratedFromVersion: 9, priorSnapshotJson: JSON.stringify(v9, null, 2) };
}
export function migrateV8ToV15(v8: PersistedOrionStateV8): PersistedOrionStateV15 {
  return { ...migrateV13ToV15(migrateV8ToV13(v8)), migratedFromVersion: 8, priorSnapshotJson: JSON.stringify(v8, null, 2) };
}
export function migrateV7ToV15(v7: PersistedOrionStateV7): PersistedOrionStateV15 {
  return { ...migrateV13ToV15(migrateV7ToV13(v7)), migratedFromVersion: 7, priorSnapshotJson: JSON.stringify(v7, null, 2) };
}
export function migrateV6ToV15(v6: PersistedOrionStateV6): PersistedOrionStateV15 {
  return { ...migrateV13ToV15(migrateV6ToV13(v6)), migratedFromVersion: 6, priorSnapshotJson: JSON.stringify(v6, null, 2) };
}
export function migrateV5ToV15(v5: PersistedOrionStateV5): PersistedOrionStateV15 {
  return { ...migrateV13ToV15(migrateV5ToV13(v5)), migratedFromVersion: 5, priorSnapshotJson: JSON.stringify(v5, null, 2) };
}
export function migrateV4ToV15(v4: PersistedOrionStateV4): PersistedOrionStateV15 {
  return { ...migrateV13ToV15(migrateV4ToV13(v4)), migratedFromVersion: 4, priorSnapshotJson: JSON.stringify(v4, null, 2) };
}
export function migrateV3ToV15(v3: PersistedOrionStateV3): PersistedOrionStateV15 {
  return { ...migrateV13ToV15(migrateV3ToV13(v3)), migratedFromVersion: 3, priorSnapshotJson: JSON.stringify(v3, null, 2) };
}
export function migrateV2ToV15(v2: PersistedOrionStateV2): PersistedOrionStateV15 {
  return { ...migrateV13ToV15(migrateV2ToV13(v2)), migratedFromVersion: 2, priorSnapshotJson: JSON.stringify(v2, null, 2) };
}
export function migrateV1ToV15(v1: PersistedOrionStateV1): PersistedOrionStateV15 {
  return { ...migrateV13ToV15(migrateV1ToV13(v1)), migratedFromVersion: 1, priorSnapshotJson: JSON.stringify(v1, null, 2) };
}

export function migrateV15ToV16(
  v15: PersistedOrionStateV15
): PersistedOrionStateV16 {
  validateCoreBigIntFields(v15);
  BigInt(v15.chaosSeed);
  validatePilotBigIntFields(v15);
  validateFederationBigIntFields(v15.federationLegs);
  validateSolvencyBigIntFields(v15.solvencyAccounts);
  BigInt(v15.marketNcbUsdMicro);
  BigInt(v15.fuzzSeed);
  BigInt(v15.stressRedemptionWaveBps);
  BigInt(v15.stressIdrReserveMicro);
  return {
    ...v15,
    version: 16,
    migratedFromVersion: 15,
    priorSnapshotJson: JSON.stringify(v15, null, 2),
    clockMaxBackwardSkewSec: "0",
    replicaSiteAReserveBps: "10850",
    replicaSiteBReserveBps: "9999",
    replicaSiteBTainted: true,
  };
}

export function migrateV14ToV16(v14: PersistedOrionStateV14): PersistedOrionStateV16 {
  return { ...migrateV15ToV16(migrateV14ToV15(v14)), migratedFromVersion: 14, priorSnapshotJson: JSON.stringify(v14, null, 2) };
}
export function migrateV13ToV16(v13: PersistedOrionStateV13): PersistedOrionStateV16 {
  return { ...migrateV15ToV16(migrateV13ToV15(v13)), migratedFromVersion: 13, priorSnapshotJson: JSON.stringify(v13, null, 2) };
}
export function migrateV12ToV16(v12: PersistedOrionStateV12): PersistedOrionStateV16 {
  return { ...migrateV15ToV16(migrateV12ToV15(v12)), migratedFromVersion: 12, priorSnapshotJson: JSON.stringify(v12, null, 2) };
}
export function migrateV11ToV16(v11: PersistedOrionStateV11): PersistedOrionStateV16 {
  return { ...migrateV15ToV16(migrateV11ToV15(v11)), migratedFromVersion: 11, priorSnapshotJson: JSON.stringify(v11, null, 2) };
}
export function migrateV10ToV16(v10: PersistedOrionStateV10): PersistedOrionStateV16 {
  return { ...migrateV15ToV16(migrateV10ToV15(v10)), migratedFromVersion: 10, priorSnapshotJson: JSON.stringify(v10, null, 2) };
}
export function migrateV9ToV16(v9: PersistedOrionStateV9): PersistedOrionStateV16 {
  return { ...migrateV15ToV16(migrateV9ToV15(v9)), migratedFromVersion: 9, priorSnapshotJson: JSON.stringify(v9, null, 2) };
}
export function migrateV8ToV16(v8: PersistedOrionStateV8): PersistedOrionStateV16 {
  return { ...migrateV15ToV16(migrateV8ToV15(v8)), migratedFromVersion: 8, priorSnapshotJson: JSON.stringify(v8, null, 2) };
}
export function migrateV7ToV16(v7: PersistedOrionStateV7): PersistedOrionStateV16 {
  return { ...migrateV15ToV16(migrateV7ToV15(v7)), migratedFromVersion: 7, priorSnapshotJson: JSON.stringify(v7, null, 2) };
}
export function migrateV6ToV16(v6: PersistedOrionStateV6): PersistedOrionStateV16 {
  return { ...migrateV15ToV16(migrateV6ToV15(v6)), migratedFromVersion: 6, priorSnapshotJson: JSON.stringify(v6, null, 2) };
}
export function migrateV5ToV16(v5: PersistedOrionStateV5): PersistedOrionStateV16 {
  return { ...migrateV15ToV16(migrateV5ToV15(v5)), migratedFromVersion: 5, priorSnapshotJson: JSON.stringify(v5, null, 2) };
}
export function migrateV4ToV16(v4: PersistedOrionStateV4): PersistedOrionStateV16 {
  return { ...migrateV15ToV16(migrateV4ToV15(v4)), migratedFromVersion: 4, priorSnapshotJson: JSON.stringify(v4, null, 2) };
}
export function migrateV3ToV16(v3: PersistedOrionStateV3): PersistedOrionStateV16 {
  return { ...migrateV15ToV16(migrateV3ToV15(v3)), migratedFromVersion: 3, priorSnapshotJson: JSON.stringify(v3, null, 2) };
}
export function migrateV2ToV16(v2: PersistedOrionStateV2): PersistedOrionStateV16 {
  return { ...migrateV15ToV16(migrateV2ToV15(v2)), migratedFromVersion: 2, priorSnapshotJson: JSON.stringify(v2, null, 2) };
}
export function migrateV1ToV16(v1: PersistedOrionStateV1): PersistedOrionStateV16 {
  return { ...migrateV15ToV16(migrateV1ToV15(v1)), migratedFromVersion: 1, priorSnapshotJson: JSON.stringify(v1, null, 2) };
}

export function migrateV16ToV17(
  v16: PersistedOrionStateV16
): PersistedOrionStateV17 {
  validateCoreBigIntFields(v16);
  BigInt(v16.chaosSeed);
  validatePilotBigIntFields(v16);
  validateFederationBigIntFields(v16.federationLegs);
  validateSolvencyBigIntFields(v16.solvencyAccounts);
  BigInt(v16.marketNcbUsdMicro);
  BigInt(v16.fuzzSeed);
  BigInt(v16.stressRedemptionWaveBps);
  BigInt(v16.stressIdrReserveMicro);
  BigInt(v16.clockMaxBackwardSkewSec);
  BigInt(v16.replicaSiteAReserveBps);
  BigInt(v16.replicaSiteBReserveBps);
  return {
    ...v16,
    version: 17,
    migratedFromVersion: 16,
    priorSnapshotJson: JSON.stringify(v16, null, 2),
    freezeTimelockDurationEpochs: 3,
    freezeReserveBps: "10250",
    bridgeReplayAttempted: false,
  };
}

export function migrateV15ToV17(v15: PersistedOrionStateV15): PersistedOrionStateV17 {
  return { ...migrateV16ToV17(migrateV15ToV16(v15)), migratedFromVersion: 15, priorSnapshotJson: JSON.stringify(v15, null, 2) };
}
export function migrateV14ToV17(v14: PersistedOrionStateV14): PersistedOrionStateV17 {
  return { ...migrateV16ToV17(migrateV14ToV16(v14)), migratedFromVersion: 14, priorSnapshotJson: JSON.stringify(v14, null, 2) };
}
export function migrateV13ToV17(v13: PersistedOrionStateV13): PersistedOrionStateV17 {
  return { ...migrateV16ToV17(migrateV13ToV16(v13)), migratedFromVersion: 13, priorSnapshotJson: JSON.stringify(v13, null, 2) };
}
export function migrateV12ToV17(v12: PersistedOrionStateV12): PersistedOrionStateV17 {
  return { ...migrateV16ToV17(migrateV12ToV16(v12)), migratedFromVersion: 12, priorSnapshotJson: JSON.stringify(v12, null, 2) };
}
export function migrateV11ToV17(v11: PersistedOrionStateV11): PersistedOrionStateV17 {
  return { ...migrateV16ToV17(migrateV11ToV16(v11)), migratedFromVersion: 11, priorSnapshotJson: JSON.stringify(v11, null, 2) };
}
export function migrateV10ToV17(v10: PersistedOrionStateV10): PersistedOrionStateV17 {
  return { ...migrateV16ToV17(migrateV10ToV16(v10)), migratedFromVersion: 10, priorSnapshotJson: JSON.stringify(v10, null, 2) };
}
export function migrateV9ToV17(v9: PersistedOrionStateV9): PersistedOrionStateV17 {
  return { ...migrateV16ToV17(migrateV9ToV16(v9)), migratedFromVersion: 9, priorSnapshotJson: JSON.stringify(v9, null, 2) };
}
export function migrateV8ToV17(v8: PersistedOrionStateV8): PersistedOrionStateV17 {
  return { ...migrateV16ToV17(migrateV8ToV16(v8)), migratedFromVersion: 8, priorSnapshotJson: JSON.stringify(v8, null, 2) };
}
export function migrateV7ToV17(v7: PersistedOrionStateV7): PersistedOrionStateV17 {
  return { ...migrateV16ToV17(migrateV7ToV16(v7)), migratedFromVersion: 7, priorSnapshotJson: JSON.stringify(v7, null, 2) };
}
export function migrateV6ToV17(v6: PersistedOrionStateV6): PersistedOrionStateV17 {
  return { ...migrateV16ToV17(migrateV6ToV16(v6)), migratedFromVersion: 6, priorSnapshotJson: JSON.stringify(v6, null, 2) };
}
export function migrateV5ToV17(v5: PersistedOrionStateV5): PersistedOrionStateV17 {
  return { ...migrateV16ToV17(migrateV5ToV16(v5)), migratedFromVersion: 5, priorSnapshotJson: JSON.stringify(v5, null, 2) };
}
export function migrateV4ToV17(v4: PersistedOrionStateV4): PersistedOrionStateV17 {
  return { ...migrateV16ToV17(migrateV4ToV16(v4)), migratedFromVersion: 4, priorSnapshotJson: JSON.stringify(v4, null, 2) };
}
export function migrateV3ToV17(v3: PersistedOrionStateV3): PersistedOrionStateV17 {
  return { ...migrateV16ToV17(migrateV3ToV16(v3)), migratedFromVersion: 3, priorSnapshotJson: JSON.stringify(v3, null, 2) };
}
export function migrateV2ToV17(v2: PersistedOrionStateV2): PersistedOrionStateV17 {
  return { ...migrateV16ToV17(migrateV2ToV16(v2)), migratedFromVersion: 2, priorSnapshotJson: JSON.stringify(v2, null, 2) };
}
export function migrateV1ToV17(v1: PersistedOrionStateV1): PersistedOrionStateV17 {
  return { ...migrateV16ToV17(migrateV1ToV16(v1)), migratedFromVersion: 1, priorSnapshotJson: JSON.stringify(v1, null, 2) };
}

export function migrateV17ToV18(
  v17: PersistedOrionStateV17
): PersistedOrionStateV18 {
  validateCoreBigIntFields(v17);
  BigInt(v17.chaosSeed);
  validatePilotBigIntFields(v17);
  validateFederationBigIntFields(v17.federationLegs);
  validateSolvencyBigIntFields(v17.solvencyAccounts);
  BigInt(v17.marketNcbUsdMicro);
  BigInt(v17.fuzzSeed);
  BigInt(v17.stressRedemptionWaveBps);
  BigInt(v17.stressIdrReserveMicro);
  BigInt(v17.clockMaxBackwardSkewSec);
  BigInt(v17.replicaSiteAReserveBps);
  BigInt(v17.replicaSiteBReserveBps);
  BigInt(v17.freezeReserveBps);
  return {
    ...v17,
    version: 18,
    migratedFromVersion: 17,
    priorSnapshotJson: JSON.stringify(v17, null, 2),
    deploySmokeTargetUrl: "https://orion-parity-core.vercel.app",
    selectedContributorFixture: "bridge-pidualtx.json",
  };
}

export function migrateV16ToV18(v16: PersistedOrionStateV16): PersistedOrionStateV18 {
  return { ...migrateV17ToV18(migrateV16ToV17(v16)), migratedFromVersion: 16, priorSnapshotJson: JSON.stringify(v16, null, 2) };
}
export function migrateV15ToV18(v15: PersistedOrionStateV15): PersistedOrionStateV18 {
  return { ...migrateV17ToV18(migrateV15ToV17(v15)), migratedFromVersion: 15, priorSnapshotJson: JSON.stringify(v15, null, 2) };
}
export function migrateV14ToV18(v14: PersistedOrionStateV14): PersistedOrionStateV18 {
  return { ...migrateV17ToV18(migrateV14ToV17(v14)), migratedFromVersion: 14, priorSnapshotJson: JSON.stringify(v14, null, 2) };
}
export function migrateV13ToV18(v13: PersistedOrionStateV13): PersistedOrionStateV18 {
  return { ...migrateV17ToV18(migrateV13ToV17(v13)), migratedFromVersion: 13, priorSnapshotJson: JSON.stringify(v13, null, 2) };
}
export function migrateV12ToV18(v12: PersistedOrionStateV12): PersistedOrionStateV18 {
  return { ...migrateV17ToV18(migrateV12ToV17(v12)), migratedFromVersion: 12, priorSnapshotJson: JSON.stringify(v12, null, 2) };
}
export function migrateV11ToV18(v11: PersistedOrionStateV11): PersistedOrionStateV18 {
  return { ...migrateV17ToV18(migrateV11ToV17(v11)), migratedFromVersion: 11, priorSnapshotJson: JSON.stringify(v11, null, 2) };
}
export function migrateV10ToV18(v10: PersistedOrionStateV10): PersistedOrionStateV18 {
  return { ...migrateV17ToV18(migrateV10ToV17(v10)), migratedFromVersion: 10, priorSnapshotJson: JSON.stringify(v10, null, 2) };
}
export function migrateV9ToV18(v9: PersistedOrionStateV9): PersistedOrionStateV18 {
  return { ...migrateV17ToV18(migrateV9ToV17(v9)), migratedFromVersion: 9, priorSnapshotJson: JSON.stringify(v9, null, 2) };
}
export function migrateV8ToV18(v8: PersistedOrionStateV8): PersistedOrionStateV18 {
  return { ...migrateV17ToV18(migrateV8ToV17(v8)), migratedFromVersion: 8, priorSnapshotJson: JSON.stringify(v8, null, 2) };
}
export function migrateV7ToV18(v7: PersistedOrionStateV7): PersistedOrionStateV18 {
  return { ...migrateV17ToV18(migrateV7ToV17(v7)), migratedFromVersion: 7, priorSnapshotJson: JSON.stringify(v7, null, 2) };
}
export function migrateV6ToV18(v6: PersistedOrionStateV6): PersistedOrionStateV18 {
  return { ...migrateV17ToV18(migrateV6ToV17(v6)), migratedFromVersion: 6, priorSnapshotJson: JSON.stringify(v6, null, 2) };
}
export function migrateV5ToV18(v5: PersistedOrionStateV5): PersistedOrionStateV18 {
  return { ...migrateV17ToV18(migrateV5ToV17(v5)), migratedFromVersion: 5, priorSnapshotJson: JSON.stringify(v5, null, 2) };
}
export function migrateV4ToV18(v4: PersistedOrionStateV4): PersistedOrionStateV18 {
  return { ...migrateV17ToV18(migrateV4ToV17(v4)), migratedFromVersion: 4, priorSnapshotJson: JSON.stringify(v4, null, 2) };
}
export function migrateV3ToV18(v3: PersistedOrionStateV3): PersistedOrionStateV18 {
  return { ...migrateV17ToV18(migrateV3ToV17(v3)), migratedFromVersion: 3, priorSnapshotJson: JSON.stringify(v3, null, 2) };
}
export function migrateV2ToV18(v2: PersistedOrionStateV2): PersistedOrionStateV18 {
  return { ...migrateV17ToV18(migrateV2ToV17(v2)), migratedFromVersion: 2, priorSnapshotJson: JSON.stringify(v2, null, 2) };
}
export function migrateV1ToV18(v1: PersistedOrionStateV1): PersistedOrionStateV18 {
  return { ...migrateV17ToV18(migrateV1ToV17(v1)), migratedFromVersion: 1, priorSnapshotJson: JSON.stringify(v1, null, 2) };
}

export function migrateV18ToV19(
  v18: PersistedOrionStateV18
): PersistedOrionStateV19 {
  validateCoreBigIntFields(v18);
  BigInt(v18.chaosSeed);
  validatePilotBigIntFields(v18);
  validateFederationBigIntFields(v18.federationLegs);
  validateSolvencyBigIntFields(v18.solvencyAccounts);
  BigInt(v18.marketNcbUsdMicro);
  BigInt(v18.fuzzSeed);
  BigInt(v18.stressRedemptionWaveBps);
  BigInt(v18.stressIdrReserveMicro);
  BigInt(v18.clockMaxBackwardSkewSec);
  BigInt(v18.replicaSiteAReserveBps);
  BigInt(v18.replicaSiteBReserveBps);
  BigInt(v18.freezeReserveBps);
  return {
    ...v18,
    version: 19,
    migratedFromVersion: 18,
    priorSnapshotJson: JSON.stringify(v18, null, 2),
    schemaDiffFaultMode: "NONE",
    releaseNotesLang: v18.language,
  };
}

export function migrateV17ToV19(v17: PersistedOrionStateV17): PersistedOrionStateV19 {
  return { ...migrateV18ToV19(migrateV17ToV18(v17)), migratedFromVersion: 17, priorSnapshotJson: JSON.stringify(v17, null, 2) };
}
export function migrateV16ToV19(v16: PersistedOrionStateV16): PersistedOrionStateV19 {
  return { ...migrateV18ToV19(migrateV16ToV18(v16)), migratedFromVersion: 16, priorSnapshotJson: JSON.stringify(v16, null, 2) };
}
export function migrateV15ToV19(v15: PersistedOrionStateV15): PersistedOrionStateV19 {
  return { ...migrateV18ToV19(migrateV15ToV18(v15)), migratedFromVersion: 15, priorSnapshotJson: JSON.stringify(v15, null, 2) };
}
export function migrateV14ToV19(v14: PersistedOrionStateV14): PersistedOrionStateV19 {
  return { ...migrateV18ToV19(migrateV14ToV18(v14)), migratedFromVersion: 14, priorSnapshotJson: JSON.stringify(v14, null, 2) };
}
export function migrateV13ToV19(v13: PersistedOrionStateV13): PersistedOrionStateV19 {
  return { ...migrateV18ToV19(migrateV13ToV18(v13)), migratedFromVersion: 13, priorSnapshotJson: JSON.stringify(v13, null, 2) };
}
export function migrateV12ToV19(v12: PersistedOrionStateV12): PersistedOrionStateV19 {
  return { ...migrateV18ToV19(migrateV12ToV18(v12)), migratedFromVersion: 12, priorSnapshotJson: JSON.stringify(v12, null, 2) };
}
export function migrateV11ToV19(v11: PersistedOrionStateV11): PersistedOrionStateV19 {
  return { ...migrateV18ToV19(migrateV11ToV18(v11)), migratedFromVersion: 11, priorSnapshotJson: JSON.stringify(v11, null, 2) };
}
export function migrateV10ToV19(v10: PersistedOrionStateV10): PersistedOrionStateV19 {
  return { ...migrateV18ToV19(migrateV10ToV18(v10)), migratedFromVersion: 10, priorSnapshotJson: JSON.stringify(v10, null, 2) };
}
export function migrateV9ToV19(v9: PersistedOrionStateV9): PersistedOrionStateV19 {
  return { ...migrateV18ToV19(migrateV9ToV18(v9)), migratedFromVersion: 9, priorSnapshotJson: JSON.stringify(v9, null, 2) };
}
export function migrateV8ToV19(v8: PersistedOrionStateV8): PersistedOrionStateV19 {
  return { ...migrateV18ToV19(migrateV8ToV18(v8)), migratedFromVersion: 8, priorSnapshotJson: JSON.stringify(v8, null, 2) };
}
export function migrateV7ToV19(v7: PersistedOrionStateV7): PersistedOrionStateV19 {
  return { ...migrateV18ToV19(migrateV7ToV18(v7)), migratedFromVersion: 7, priorSnapshotJson: JSON.stringify(v7, null, 2) };
}
export function migrateV6ToV19(v6: PersistedOrionStateV6): PersistedOrionStateV19 {
  return { ...migrateV18ToV19(migrateV6ToV18(v6)), migratedFromVersion: 6, priorSnapshotJson: JSON.stringify(v6, null, 2) };
}
export function migrateV5ToV19(v5: PersistedOrionStateV5): PersistedOrionStateV19 {
  return { ...migrateV18ToV19(migrateV5ToV18(v5)), migratedFromVersion: 5, priorSnapshotJson: JSON.stringify(v5, null, 2) };
}
export function migrateV4ToV19(v4: PersistedOrionStateV4): PersistedOrionStateV19 {
  return { ...migrateV18ToV19(migrateV4ToV18(v4)), migratedFromVersion: 4, priorSnapshotJson: JSON.stringify(v4, null, 2) };
}
export function migrateV3ToV19(v3: PersistedOrionStateV3): PersistedOrionStateV19 {
  return { ...migrateV18ToV19(migrateV3ToV18(v3)), migratedFromVersion: 3, priorSnapshotJson: JSON.stringify(v3, null, 2) };
}
export function migrateV2ToV19(v2: PersistedOrionStateV2): PersistedOrionStateV19 {
  return { ...migrateV18ToV19(migrateV2ToV18(v2)), migratedFromVersion: 2, priorSnapshotJson: JSON.stringify(v2, null, 2) };
}
export function migrateV1ToV19(v1: PersistedOrionStateV1): PersistedOrionStateV19 {
  return { ...migrateV18ToV19(migrateV1ToV18(v1)), migratedFromVersion: 1, priorSnapshotJson: JSON.stringify(v1, null, 2) };
}

export function migrateV19ToV20(
  v19: PersistedOrionStateV19
): PersistedOrionStateV20 {
  validateCoreBigIntFields(v19);
  BigInt(v19.chaosSeed);
  validatePilotBigIntFields(v19);
  validateFederationBigIntFields(v19.federationLegs);
  validateSolvencyBigIntFields(v19.solvencyAccounts);
  BigInt(v19.marketNcbUsdMicro);
  BigInt(v19.fuzzSeed);
  BigInt(v19.stressRedemptionWaveBps);
  BigInt(v19.stressIdrReserveMicro);
  BigInt(v19.clockMaxBackwardSkewSec);
  BigInt(v19.replicaSiteAReserveBps);
  BigInt(v19.replicaSiteBReserveBps);
  BigInt(v19.freezeReserveBps);
  return {
    ...v19,
    version: 20,
    migratedFromVersion: 19,
    priorSnapshotJson: JSON.stringify(v19, null, 2),
    supplyChainPreset: "WORKSPACE_CLEAN",
    catalogIndexQuery: "",
  };
}

export function migrateV18ToV20(v18: PersistedOrionStateV18): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV18ToV19(v18)), migratedFromVersion: 18, priorSnapshotJson: JSON.stringify(v18, null, 2) };
}
export function migrateV17ToV20(v17: PersistedOrionStateV17): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV17ToV19(v17)), migratedFromVersion: 17, priorSnapshotJson: JSON.stringify(v17, null, 2) };
}
export function migrateV16ToV20(v16: PersistedOrionStateV16): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV16ToV19(v16)), migratedFromVersion: 16, priorSnapshotJson: JSON.stringify(v16, null, 2) };
}
export function migrateV15ToV20(v15: PersistedOrionStateV15): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV15ToV19(v15)), migratedFromVersion: 15, priorSnapshotJson: JSON.stringify(v15, null, 2) };
}
export function migrateV14ToV20(v14: PersistedOrionStateV14): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV14ToV19(v14)), migratedFromVersion: 14, priorSnapshotJson: JSON.stringify(v14, null, 2) };
}
export function migrateV13ToV20(v13: PersistedOrionStateV13): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV13ToV19(v13)), migratedFromVersion: 13, priorSnapshotJson: JSON.stringify(v13, null, 2) };
}
export function migrateV12ToV20(v12: PersistedOrionStateV12): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV12ToV19(v12)), migratedFromVersion: 12, priorSnapshotJson: JSON.stringify(v12, null, 2) };
}
export function migrateV11ToV20(v11: PersistedOrionStateV11): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV11ToV19(v11)), migratedFromVersion: 11, priorSnapshotJson: JSON.stringify(v11, null, 2) };
}
export function migrateV10ToV20(v10: PersistedOrionStateV10): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV10ToV19(v10)), migratedFromVersion: 10, priorSnapshotJson: JSON.stringify(v10, null, 2) };
}
export function migrateV9ToV20(v9: PersistedOrionStateV9): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV9ToV19(v9)), migratedFromVersion: 9, priorSnapshotJson: JSON.stringify(v9, null, 2) };
}
export function migrateV8ToV20(v8: PersistedOrionStateV8): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV8ToV19(v8)), migratedFromVersion: 8, priorSnapshotJson: JSON.stringify(v8, null, 2) };
}
export function migrateV7ToV20(v7: PersistedOrionStateV7): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV7ToV19(v7)), migratedFromVersion: 7, priorSnapshotJson: JSON.stringify(v7, null, 2) };
}
export function migrateV6ToV20(v6: PersistedOrionStateV6): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV6ToV19(v6)), migratedFromVersion: 6, priorSnapshotJson: JSON.stringify(v6, null, 2) };
}
export function migrateV5ToV20(v5: PersistedOrionStateV5): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV5ToV19(v5)), migratedFromVersion: 5, priorSnapshotJson: JSON.stringify(v5, null, 2) };
}
export function migrateV4ToV20(v4: PersistedOrionStateV4): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV4ToV19(v4)), migratedFromVersion: 4, priorSnapshotJson: JSON.stringify(v4, null, 2) };
}
export function migrateV3ToV20(v3: PersistedOrionStateV3): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV3ToV19(v3)), migratedFromVersion: 3, priorSnapshotJson: JSON.stringify(v3, null, 2) };
}
export function migrateV2ToV20(v2: PersistedOrionStateV2): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV2ToV19(v2)), migratedFromVersion: 2, priorSnapshotJson: JSON.stringify(v2, null, 2) };
}
export function migrateV1ToV20(v1: PersistedOrionStateV1): PersistedOrionStateV20 {
  return { ...migrateV19ToV20(migrateV1ToV19(v1)), migratedFromVersion: 1, priorSnapshotJson: JSON.stringify(v1, null, 2) };
}

export function exportV1RollbackSnapshot(
  state:
    | PersistedOrionStateV2
    | PersistedOrionStateV3
    | PersistedOrionStateV4
    | PersistedOrionStateV5
    | PersistedOrionStateV6
    | PersistedOrionStateV7
    | PersistedOrionStateV8
    | PersistedOrionStateV9
    | PersistedOrionStateV10
    | PersistedOrionStateV11
    | PersistedOrionStateV12
    | PersistedOrionStateV13
    | PersistedOrionStateV14
    | PersistedOrionStateV15
    | PersistedOrionStateV16
    | PersistedOrionStateV17
): PersistedOrionStateV1 {
  return {
    version: 1,
    epoch: state.epoch,
    language: state.language,
    currency: state.currency,
    auditorMode: state.auditorMode,
    activeTab: state.activeTab > 5 ? 0 : state.activeTab,
    pegUsdMicro: state.pegUsdMicro,
    fxUsdIdr: state.fxUsdIdr,
    activeAmountMicroPi: state.activeAmountMicroPi,
    lineageEvents: state.lineageEvents,
    diodeToken: state.diodeToken,
    ledger: state.ledger,
    verifiedReservesUsdMicro: state.verifiedReservesUsdMicro,
    circulatingCbLiabilitiesUsdMicro: state.circulatingCbLiabilitiesUsdMicro,
    selectedRail: state.selectedRail,
    approvedSignerIds: state.approvedSignerIds,
  };
}

export function exportV2RollbackSnapshot(
  state:
    | PersistedOrionStateV3
    | PersistedOrionStateV4
    | PersistedOrionStateV5
    | PersistedOrionStateV6
    | PersistedOrionStateV7
    | PersistedOrionStateV8
    | PersistedOrionStateV9
    | PersistedOrionStateV10
    | PersistedOrionStateV11
    | PersistedOrionStateV12
    | PersistedOrionStateV13
    | PersistedOrionStateV14
    | PersistedOrionStateV15
    | PersistedOrionStateV16
    | PersistedOrionStateV17
): PersistedOrionStateV2 {
  return {
    ...exportV1RollbackSnapshot(state),
    version: 2,
    migratedFromV1: state.migratedFromV1,
    chaosSeed: state.chaosSeed,
    lastV1SnapshotJson: state.lastV1SnapshotJson,
    activeTab: state.activeTab > 8 ? 0 : state.activeTab,
  };
}

export function exportV3RollbackSnapshot(
  state:
    | PersistedOrionStateV4
    | PersistedOrionStateV5
    | PersistedOrionStateV6
    | PersistedOrionStateV7
    | PersistedOrionStateV8
    | PersistedOrionStateV9
    | PersistedOrionStateV10
    | PersistedOrionStateV11
    | PersistedOrionStateV12
    | PersistedOrionStateV13
    | PersistedOrionStateV14
    | PersistedOrionStateV15
    | PersistedOrionStateV16
    | PersistedOrionStateV17
): PersistedOrionStateV3 {
  return {
    ...exportV2RollbackSnapshot(state),
    version: 3,
    migratedFromVersion:
      state.migratedFromVersion === 1 || state.migratedFromVersion === 2
        ? state.migratedFromVersion
        : null,
    priorSnapshotJson: state.priorSnapshotJson,
    pilotConfig: state.pilotConfig,
    pilotState: state.pilotState,
    activeTab: state.activeTab > 11 ? 0 : state.activeTab,
  };
}

export function exportV4RollbackSnapshot(
  state:
    | PersistedOrionStateV5
    | PersistedOrionStateV6
    | PersistedOrionStateV7
    | PersistedOrionStateV8
    | PersistedOrionStateV9
    | PersistedOrionStateV10
    | PersistedOrionStateV11
    | PersistedOrionStateV12
    | PersistedOrionStateV13
    | PersistedOrionStateV14
    | PersistedOrionStateV15
    | PersistedOrionStateV16
    | PersistedOrionStateV17
): PersistedOrionStateV4 {
  return {
    ...exportV3RollbackSnapshot(state),
    version: 4,
    migratedFromVersion:
      state.migratedFromVersion === 1 ||
      state.migratedFromVersion === 2 ||
      state.migratedFromVersion === 3
        ? state.migratedFromVersion
        : null,
    federationLegs: state.federationLegs,
    selectedConformanceProfile: state.selectedConformanceProfile,
    selectedJurisdiction: state.selectedJurisdiction,
    selectedJurisdictionRoute: state.selectedJurisdictionRoute,
    activeTab: state.activeTab > 14 ? 0 : state.activeTab,
  };
}

export function exportV5RollbackSnapshot(
  state:
    | PersistedOrionStateV6
    | PersistedOrionStateV7
    | PersistedOrionStateV8
    | PersistedOrionStateV9
    | PersistedOrionStateV10
    | PersistedOrionStateV11
    | PersistedOrionStateV12
    | PersistedOrionStateV13
    | PersistedOrionStateV14
    | PersistedOrionStateV15
    | PersistedOrionStateV16
    | PersistedOrionStateV17
): PersistedOrionStateV5 {
  return {
    ...exportV4RollbackSnapshot(state),
    version: 5,
    migratedFromVersion:
      state.migratedFromVersion !== null && state.migratedFromVersion <= 4
        ? (state.migratedFromVersion as 1 | 2 | 3 | 4)
        : null,
    bftOnlineValidators: state.bftOnlineValidators,
    solvencyAccounts: state.solvencyAccounts,
    activeTab: state.activeTab > 17 ? 0 : state.activeTab,
  };
}

export function exportV6RollbackSnapshot(
  state:
    | PersistedOrionStateV7
    | PersistedOrionStateV8
    | PersistedOrionStateV9
    | PersistedOrionStateV10
    | PersistedOrionStateV11
    | PersistedOrionStateV12
    | PersistedOrionStateV13
    | PersistedOrionStateV14
    | PersistedOrionStateV15
    | PersistedOrionStateV16
    | PersistedOrionStateV17
): PersistedOrionStateV6 {
  return {
    ...exportV5RollbackSnapshot(state),
    version: 6,
    migratedFromVersion:
      state.migratedFromVersion !== null && state.migratedFromVersion <= 5
        ? (state.migratedFromVersion as 1 | 2 | 3 | 4 | 5)
        : null,
    marketNcbUsdMicro: state.marketNcbUsdMicro,
    activeTab: state.activeTab > 20 ? 0 : state.activeTab,
  };
}

export function exportV7RollbackSnapshot(
  state:
    | PersistedOrionStateV8
    | PersistedOrionStateV9
    | PersistedOrionStateV10
    | PersistedOrionStateV11
    | PersistedOrionStateV12
    | PersistedOrionStateV13
    | PersistedOrionStateV14
    | PersistedOrionStateV15
    | PersistedOrionStateV16
    | PersistedOrionStateV17
): PersistedOrionStateV7 {
  return {
    ...exportV6RollbackSnapshot(state),
    version: 7,
    migratedFromVersion:
      state.migratedFromVersion !== null && state.migratedFromVersion <= 6
        ? (state.migratedFromVersion as 1 | 2 | 3 | 4 | 5 | 6)
        : null,
    fuzzSeed: state.fuzzSeed,
    fuzzIterations: state.fuzzIterations,
    stressRedemptionWaveBps: state.stressRedemptionWaveBps,
    stressIdrReserveMicro: state.stressIdrReserveMicro,
    activeTab: state.activeTab > 23 ? 0 : state.activeTab,
  };
}

export function exportV8RollbackSnapshot(
  state:
    | PersistedOrionStateV9
    | PersistedOrionStateV10
    | PersistedOrionStateV11
    | PersistedOrionStateV12
    | PersistedOrionStateV13
    | PersistedOrionStateV14
    | PersistedOrionStateV15
    | PersistedOrionStateV16
    | PersistedOrionStateV17
): PersistedOrionStateV8 {
  return {
    ...exportV7RollbackSnapshot(state),
    version: 8,
    migratedFromVersion:
      state.migratedFromVersion !== null && state.migratedFromVersion <= 7
        ? (state.migratedFromVersion as 1 | 2 | 3 | 4 | 5 | 6 | 7)
        : null,
    walCommittedSeqFloor: state.walCommittedSeqFloor,
    activeTab: state.activeTab > 26 ? 0 : state.activeTab,
  };
}

export function exportV9RollbackSnapshot(
  state:
    | PersistedOrionStateV10
    | PersistedOrionStateV11
    | PersistedOrionStateV12
    | PersistedOrionStateV13
    | PersistedOrionStateV14
    | PersistedOrionStateV15
    | PersistedOrionStateV16
    | PersistedOrionStateV17
): PersistedOrionStateV9 {
  return {
    ...exportV8RollbackSnapshot(state),
    version: 9,
    migratedFromVersion:
      state.migratedFromVersion !== null && state.migratedFromVersion <= 8
        ? (state.migratedFromVersion as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8)
        : null,
    healerSignals: state.healerSignals,
    activeTab: state.activeTab > 29 ? 0 : state.activeTab,
  };
}

export function exportV10RollbackSnapshot(
  state:
    | PersistedOrionStateV11
    | PersistedOrionStateV12
    | PersistedOrionStateV13
    | PersistedOrionStateV14
    | PersistedOrionStateV15
    | PersistedOrionStateV16
    | PersistedOrionStateV17
): PersistedOrionStateV10 {
  return {
    ...exportV9RollbackSnapshot(state),
    version: 10,
    migratedFromVersion:
      state.migratedFromVersion !== null && state.migratedFromVersion <= 9
        ? (state.migratedFromVersion as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9)
        : null,
    liveFeedSnapshot: state.liveFeedSnapshot,
    fxRatePreference: state.fxRatePreference,
    importedDatasets: state.importedDatasets,
    activeTab: state.activeTab > 32 ? 0 : state.activeTab,
  };
}

export function exportV11RollbackSnapshot(
  state:
    | PersistedOrionStateV12
    | PersistedOrionStateV13
    | PersistedOrionStateV14
    | PersistedOrionStateV15
    | PersistedOrionStateV16
    | PersistedOrionStateV17
): PersistedOrionStateV11 {
  return {
    ...exportV10RollbackSnapshot(state),
    version: 11,
    migratedFromVersion:
      state.migratedFromVersion !== null && state.migratedFromVersion <= 10
        ? (state.migratedFromVersion as
            | 1
            | 2
            | 3
            | 4
            | 5
            | 6
            | 7
            | 8
            | 9
            | 10)
        : null,
    adoptionRegistry: state.adoptionRegistry,
    activeTab: state.activeTab > 35 ? 0 : state.activeTab,
  };
}

export function exportV12RollbackSnapshot(
  state:
    | PersistedOrionStateV13
    | PersistedOrionStateV14
    | PersistedOrionStateV15
    | PersistedOrionStateV16
    | PersistedOrionStateV17
): PersistedOrionStateV12 {
  return {
    ...exportV11RollbackSnapshot(state),
    version: 12,
    migratedFromVersion:
      state.migratedFromVersion !== null && state.migratedFromVersion <= 11
        ? (state.migratedFromVersion as
            | 1
            | 2
            | 3
            | 4
            | 5
            | 6
            | 7
            | 8
            | 9
            | 10
            | 11)
        : null,
    conformancePassports: state.conformancePassports,
    merchantCatalogItems: state.merchantCatalogItems,
    activeTab: state.activeTab > 38 ? 0 : state.activeTab,
  };
}

export function exportV13RollbackSnapshot(
  state:
    | PersistedOrionStateV14
    | PersistedOrionStateV15
    | PersistedOrionStateV16
    | PersistedOrionStateV17
): PersistedOrionStateV13 {
  return {
    ...exportV12RollbackSnapshot(state),
    version: 13,
    migratedFromVersion:
      state.migratedFromVersion !== null && state.migratedFromVersion <= 12
        ? (state.migratedFromVersion as
            | 1
            | 2
            | 3
            | 4
            | 5
            | 6
            | 7
            | 8
            | 9
            | 10
            | 11
            | 12)
        : null,
    pqSourceSuite: state.pqSourceSuite,
    pqTargetSuite: state.pqTargetSuite,
    replayTranscript: state.replayTranscript,
    activeTab: state.activeTab > 41 ? 0 : state.activeTab,
  };
}

export function exportV15RollbackSnapshot(
  state: PersistedOrionStateV16 | PersistedOrionStateV17
): PersistedOrionStateV15 {
  return {
    ...exportV13RollbackSnapshot(state),
    version: 15,
    migratedFromVersion:
      state.migratedFromVersion !== null && state.migratedFromVersion <= 14
        ? (state.migratedFromVersion as
            | 1
            | 2
            | 3
            | 4
            | 5
            | 6
            | 7
            | 8
            | 9
            | 10
            | 11
            | 12
            | 13
            | 14)
        : null,
    streamChunkBytes: state.streamChunkBytes,
    lastStreamSourceKind: state.lastStreamSourceKind,
    policyDiffMinReserveBps: state.policyDiffMinReserveBps,
    policyDiffPegUsdMicro: state.policyDiffPegUsdMicro,
    policyDiffAiDirectSigning: state.policyDiffAiDirectSigning,
    policyDiffAllowPromotion: state.policyDiffAllowPromotion,
    policyDiffMergeRails: state.policyDiffMergeRails,
    activeTab: state.activeTab > 44 ? 0 : state.activeTab,
  };
}

export function exportV16RollbackSnapshot(
  state: PersistedOrionStateV17
): PersistedOrionStateV16 {
  return {
    ...exportV15RollbackSnapshot(state),
    version: 16,
    migratedFromVersion:
      state.migratedFromVersion !== null && state.migratedFromVersion <= 15
        ? (state.migratedFromVersion as
            | 1
            | 2
            | 3
            | 4
            | 5
            | 6
            | 7
            | 8
            | 9
            | 10
            | 11
            | 12
            | 13
            | 14
            | 15)
        : null,
    clockMaxBackwardSkewSec: state.clockMaxBackwardSkewSec,
    replicaSiteAReserveBps: state.replicaSiteAReserveBps,
    replicaSiteBReserveBps: state.replicaSiteBReserveBps,
    replicaSiteBTainted: state.replicaSiteBTainted,
    activeTab: state.activeTab > 47 ? 0 : state.activeTab,
  };
}

export function exportV17RollbackSnapshot(
  state: PersistedOrionStateV18
): PersistedOrionStateV17 {
  const normalizedMigrated: PersistedOrionStateV17["migratedFromVersion"] =
    state.migratedFromVersion !== null && state.migratedFromVersion <= 16
      ? (state.migratedFromVersion as Exclude<
          PersistedOrionStateV17["migratedFromVersion"],
          null
        >)
      : null;
  const v17Shape: PersistedOrionStateV17 = {
    ...state,
    version: 17,
    migratedFromVersion: normalizedMigrated,
  };
  return {
    ...exportV16RollbackSnapshot(v17Shape),
    version: 17,
    migratedFromVersion: normalizedMigrated,
    freezeTimelockDurationEpochs: state.freezeTimelockDurationEpochs,
    freezeReserveBps: state.freezeReserveBps,
    bridgeReplayAttempted: state.bridgeReplayAttempted,
    activeTab: state.activeTab > 50 ? 0 : state.activeTab,
  };
}

export function exportV18RollbackSnapshot(
  state: PersistedOrionStateV19
): PersistedOrionStateV18 {
  const normalizedMigrated: PersistedOrionStateV18["migratedFromVersion"] =
    state.migratedFromVersion !== null && state.migratedFromVersion <= 17
      ? (state.migratedFromVersion as Exclude<
          PersistedOrionStateV18["migratedFromVersion"],
          null
        >)
      : null;
  const v18Shape: PersistedOrionStateV18 = {
    ...state,
    version: 18,
    migratedFromVersion: normalizedMigrated,
  };
  return {
    ...exportV17RollbackSnapshot(v18Shape),
    version: 18,
    migratedFromVersion: normalizedMigrated,
    deploySmokeTargetUrl: state.deploySmokeTargetUrl,
    selectedContributorFixture: state.selectedContributorFixture,
    activeTab: state.activeTab > 52 ? 0 : state.activeTab,
  };
}

export function exportV19RollbackSnapshot(
  state: PersistedOrionStateV20
): PersistedOrionStateV19 {
  const normalizedMigrated: PersistedOrionStateV19["migratedFromVersion"] =
    state.migratedFromVersion !== null && state.migratedFromVersion <= 18
      ? (state.migratedFromVersion as Exclude<
          PersistedOrionStateV19["migratedFromVersion"],
          null
        >)
      : null;
  const v19Shape: PersistedOrionStateV19 = {
    ...state,
    version: 19,
    migratedFromVersion: normalizedMigrated,
  };
  return {
    ...exportV18RollbackSnapshot(v19Shape),
    version: 19,
    migratedFromVersion: normalizedMigrated,
    schemaDiffFaultMode: state.schemaDiffFaultMode,
    releaseNotesLang: state.releaseNotesLang,
    activeTab: state.activeTab > 54 ? 0 : state.activeTab,
  };
}

export function hydrateDiodeToken(
  stored: PersistedOrionStateV3["diodeToken"]
): DiodeAssetToken {
  return {
    tokenId: stored.tokenId,
    provenanceClass: stored.provenanceClass,
    diodeState: stored.diodeState,
    amountMicroPi: BigInt(stored.amountMicroPi),
    hopCount: stored.hopCount,
    permanentlyTainted: stored.permanentlyTainted,
    history: stored.history,
  };
}

export function serializeDiodeToken(
  token: DiodeAssetToken
): PersistedOrionStateV3["diodeToken"] {
  return {
    tokenId: token.tokenId,
    provenanceClass: token.provenanceClass,
    diodeState: token.diodeState,
    amountMicroPi: token.amountMicroPi.toString(10),
    hopCount: token.hopCount,
    permanentlyTainted: token.permanentlyTainted,
    history: token.history,
  };
}

export function loadPersistedStateV3(): PersistedOrionStateV3 {
  const fallback = createDefaultPersistedStateV3();
  try {
    const rawV3 = window.localStorage.getItem(STORAGE_KEY_V3);
    if (rawV3) {
      const parsed = JSON.parse(rawV3) as Partial<PersistedOrionStateV3>;
      if (parsed.version === 3) {
        const merged: PersistedOrionStateV3 = {
          ...fallback,
          ...parsed,
          version: 3,
          pilotConfig: parsed.pilotConfig ?? fallback.pilotConfig,
          pilotState: parsed.pilotState ?? fallback.pilotState,
        };
        validateCoreBigIntFields(merged);
        BigInt(merged.chaosSeed);
        validatePilotBigIntFields(merged);
        return merged;
      }
    }

    const rawV2 = window.localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsedV2 = JSON.parse(rawV2) as Partial<PersistedOrionStateV2>;
      if (parsedV2.version === 2) {
        const completeV2: PersistedOrionStateV2 = {
          ...createDefaultPersistedStateV2(),
          ...parsedV2,
          version: 2,
        };
        const migrated = migrateV2ToV3(completeV2);
        window.localStorage.setItem(STORAGE_KEY_V3, JSON.stringify(migrated));
        return migrated;
      }
    }

    const rawV1 = window.localStorage.getItem(STORAGE_KEY_V1);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1) as Partial<PersistedOrionStateV1>;
      if (parsedV1.version === 1) {
        const completeV1: PersistedOrionStateV1 = {
          ...createDefaultPersistedStateV1(),
          ...parsedV1,
          version: 1,
        };
        const migrated = migrateV1ToV3(completeV1);
        window.localStorage.setItem(STORAGE_KEY_V3, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV3(state: PersistedOrionStateV3): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V3, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function loadPersistedStateV4(): PersistedOrionStateV4 {
  const fallback = createDefaultPersistedStateV4();
  try {
    const rawV4 = window.localStorage.getItem(STORAGE_KEY_V4);
    if (rawV4) {
      const parsed = JSON.parse(rawV4) as Partial<PersistedOrionStateV4>;
      if (parsed.version === 4) {
        const merged: PersistedOrionStateV4 = {
          ...fallback,
          ...parsed,
          version: 4,
          pilotConfig: parsed.pilotConfig ?? fallback.pilotConfig,
          pilotState: parsed.pilotState ?? fallback.pilotState,
          federationLegs: parsed.federationLegs ?? fallback.federationLegs,
        };
        validateCoreBigIntFields(merged);
        BigInt(merged.chaosSeed);
        validatePilotBigIntFields(merged);
        validateFederationBigIntFields(merged.federationLegs);
        return merged;
      }
    }

    const rawV3 = window.localStorage.getItem(STORAGE_KEY_V3);
    if (rawV3) {
      const parsedV3 = JSON.parse(rawV3) as Partial<PersistedOrionStateV3>;
      if (parsedV3.version === 3) {
        const completeV3: PersistedOrionStateV3 = {
          ...createDefaultPersistedStateV3(),
          ...parsedV3,
          version: 3,
        };
        const migrated = migrateV3ToV4(completeV3);
        window.localStorage.setItem(STORAGE_KEY_V4, JSON.stringify(migrated));
        return migrated;
      }
    }

    const rawV2 = window.localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsedV2 = JSON.parse(rawV2) as Partial<PersistedOrionStateV2>;
      if (parsedV2.version === 2) {
        const completeV2: PersistedOrionStateV2 = {
          ...createDefaultPersistedStateV2(),
          ...parsedV2,
          version: 2,
        };
        const migrated = migrateV2ToV4(completeV2);
        window.localStorage.setItem(STORAGE_KEY_V4, JSON.stringify(migrated));
        return migrated;
      }
    }

    const rawV1 = window.localStorage.getItem(STORAGE_KEY_V1);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1) as Partial<PersistedOrionStateV1>;
      if (parsedV1.version === 1) {
        const completeV1: PersistedOrionStateV1 = {
          ...createDefaultPersistedStateV1(),
          ...parsedV1,
          version: 1,
        };
        const migrated = migrateV1ToV4(completeV1);
        window.localStorage.setItem(STORAGE_KEY_V4, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV4(state: PersistedOrionStateV4): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V4, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function loadPersistedStateV5(): PersistedOrionStateV5 {
  const fallback = createDefaultPersistedStateV5();
  try {
    const rawV5 = window.localStorage.getItem(STORAGE_KEY_V5);
    if (rawV5) {
      const parsed = JSON.parse(rawV5) as Partial<PersistedOrionStateV5>;
      if (parsed.version === 5) {
        const merged: PersistedOrionStateV5 = {
          ...fallback,
          ...parsed,
          version: 5,
          pilotConfig: parsed.pilotConfig ?? fallback.pilotConfig,
          pilotState: parsed.pilotState ?? fallback.pilotState,
          federationLegs: parsed.federationLegs ?? fallback.federationLegs,
          bftOnlineValidators:
            parsed.bftOnlineValidators ?? fallback.bftOnlineValidators,
          solvencyAccounts:
            parsed.solvencyAccounts ?? fallback.solvencyAccounts,
        };
        validateCoreBigIntFields(merged);
        BigInt(merged.chaosSeed);
        validatePilotBigIntFields(merged);
        validateFederationBigIntFields(merged.federationLegs);
        validateSolvencyBigIntFields(merged.solvencyAccounts);
        return merged;
      }
    }

    const rawV4 = window.localStorage.getItem(STORAGE_KEY_V4);
    if (rawV4) {
      const parsedV4 = JSON.parse(rawV4) as Partial<PersistedOrionStateV4>;
      if (parsedV4.version === 4) {
        const completeV4: PersistedOrionStateV4 = {
          ...createDefaultPersistedStateV4(),
          ...parsedV4,
          version: 4,
        };
        const migrated = migrateV4ToV5(completeV4);
        window.localStorage.setItem(STORAGE_KEY_V5, JSON.stringify(migrated));
        return migrated;
      }
    }

    const rawV3 = window.localStorage.getItem(STORAGE_KEY_V3);
    if (rawV3) {
      const parsedV3 = JSON.parse(rawV3) as Partial<PersistedOrionStateV3>;
      if (parsedV3.version === 3) {
        const completeV3: PersistedOrionStateV3 = {
          ...createDefaultPersistedStateV3(),
          ...parsedV3,
          version: 3,
        };
        const migrated = migrateV3ToV5(completeV3);
        window.localStorage.setItem(STORAGE_KEY_V5, JSON.stringify(migrated));
        return migrated;
      }
    }

    const rawV2 = window.localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsedV2 = JSON.parse(rawV2) as Partial<PersistedOrionStateV2>;
      if (parsedV2.version === 2) {
        const completeV2: PersistedOrionStateV2 = {
          ...createDefaultPersistedStateV2(),
          ...parsedV2,
          version: 2,
        };
        const migrated = migrateV2ToV5(completeV2);
        window.localStorage.setItem(STORAGE_KEY_V5, JSON.stringify(migrated));
        return migrated;
      }
    }

    const rawV1 = window.localStorage.getItem(STORAGE_KEY_V1);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1) as Partial<PersistedOrionStateV1>;
      if (parsedV1.version === 1) {
        const completeV1: PersistedOrionStateV1 = {
          ...createDefaultPersistedStateV1(),
          ...parsedV1,
          version: 1,
        };
        const migrated = migrateV1ToV5(completeV1);
        window.localStorage.setItem(STORAGE_KEY_V5, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV5(state: PersistedOrionStateV5): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V5, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function loadPersistedStateV6(): PersistedOrionStateV6 {
  const fallback = createDefaultPersistedStateV6();
  try {
    const rawV6 = window.localStorage.getItem(STORAGE_KEY_V6);
    if (rawV6) {
      const parsed = JSON.parse(rawV6) as Partial<PersistedOrionStateV6>;
      if (parsed.version === 6) {
        const merged: PersistedOrionStateV6 = {
          ...fallback,
          ...parsed,
          version: 6,
          pilotConfig: parsed.pilotConfig ?? fallback.pilotConfig,
          pilotState: parsed.pilotState ?? fallback.pilotState,
          federationLegs: parsed.federationLegs ?? fallback.federationLegs,
          bftOnlineValidators:
            parsed.bftOnlineValidators ?? fallback.bftOnlineValidators,
          solvencyAccounts:
            parsed.solvencyAccounts ?? fallback.solvencyAccounts,
        };
        validateCoreBigIntFields(merged);
        BigInt(merged.chaosSeed);
        validatePilotBigIntFields(merged);
        validateFederationBigIntFields(merged.federationLegs);
        validateSolvencyBigIntFields(merged.solvencyAccounts);
        BigInt(merged.marketNcbUsdMicro);
        return merged;
      }
    }

    const rawV5 = window.localStorage.getItem(STORAGE_KEY_V5);
    if (rawV5) {
      const parsedV5 = JSON.parse(rawV5) as Partial<PersistedOrionStateV5>;
      if (parsedV5.version === 5) {
        const completeV5: PersistedOrionStateV5 = {
          ...createDefaultPersistedStateV5(),
          ...parsedV5,
          version: 5,
        };
        const migrated = migrateV5ToV6(completeV5);
        window.localStorage.setItem(STORAGE_KEY_V6, JSON.stringify(migrated));
        return migrated;
      }
    }

    const rawV4 = window.localStorage.getItem(STORAGE_KEY_V4);
    if (rawV4) {
      const parsedV4 = JSON.parse(rawV4) as Partial<PersistedOrionStateV4>;
      if (parsedV4.version === 4) {
        const completeV4: PersistedOrionStateV4 = {
          ...createDefaultPersistedStateV4(),
          ...parsedV4,
          version: 4,
        };
        const migrated = migrateV4ToV6(completeV4);
        window.localStorage.setItem(STORAGE_KEY_V6, JSON.stringify(migrated));
        return migrated;
      }
    }

    const rawV3 = window.localStorage.getItem(STORAGE_KEY_V3);
    if (rawV3) {
      const parsedV3 = JSON.parse(rawV3) as Partial<PersistedOrionStateV3>;
      if (parsedV3.version === 3) {
        const completeV3: PersistedOrionStateV3 = {
          ...createDefaultPersistedStateV3(),
          ...parsedV3,
          version: 3,
        };
        const migrated = migrateV3ToV6(completeV3);
        window.localStorage.setItem(STORAGE_KEY_V6, JSON.stringify(migrated));
        return migrated;
      }
    }

    const rawV2 = window.localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsedV2 = JSON.parse(rawV2) as Partial<PersistedOrionStateV2>;
      if (parsedV2.version === 2) {
        const completeV2: PersistedOrionStateV2 = {
          ...createDefaultPersistedStateV2(),
          ...parsedV2,
          version: 2,
        };
        const migrated = migrateV2ToV6(completeV2);
        window.localStorage.setItem(STORAGE_KEY_V6, JSON.stringify(migrated));
        return migrated;
      }
    }

    const rawV1 = window.localStorage.getItem(STORAGE_KEY_V1);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1) as Partial<PersistedOrionStateV1>;
      if (parsedV1.version === 1) {
        const completeV1: PersistedOrionStateV1 = {
          ...createDefaultPersistedStateV1(),
          ...parsedV1,
          version: 1,
        };
        const migrated = migrateV1ToV6(completeV1);
        window.localStorage.setItem(STORAGE_KEY_V6, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV6(state: PersistedOrionStateV6): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V6, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function loadPersistedStateV7(): PersistedOrionStateV7 {
  const fallback = createDefaultPersistedStateV7();
  try {
    const rawV7 = window.localStorage.getItem(STORAGE_KEY_V7);
    if (rawV7) {
      const parsed = JSON.parse(rawV7) as Partial<PersistedOrionStateV7>;
      if (parsed.version === 7) {
        const merged: PersistedOrionStateV7 = {
          ...fallback,
          ...parsed,
          version: 7,
          pilotConfig: parsed.pilotConfig ?? fallback.pilotConfig,
          pilotState: parsed.pilotState ?? fallback.pilotState,
          federationLegs: parsed.federationLegs ?? fallback.federationLegs,
          bftOnlineValidators:
            parsed.bftOnlineValidators ?? fallback.bftOnlineValidators,
          solvencyAccounts:
            parsed.solvencyAccounts ?? fallback.solvencyAccounts,
        };
        validateCoreBigIntFields(merged);
        BigInt(merged.chaosSeed);
        validatePilotBigIntFields(merged);
        validateFederationBigIntFields(merged.federationLegs);
        validateSolvencyBigIntFields(merged.solvencyAccounts);
        BigInt(merged.marketNcbUsdMicro);
        BigInt(merged.fuzzSeed);
        BigInt(merged.stressRedemptionWaveBps);
        BigInt(merged.stressIdrReserveMicro);
        return merged;
      }
    }

    const rawV6 = window.localStorage.getItem(STORAGE_KEY_V6);
    if (rawV6) {
      const parsedV6 = JSON.parse(rawV6) as Partial<PersistedOrionStateV6>;
      if (parsedV6.version === 6) {
        const completeV6: PersistedOrionStateV6 = {
          ...createDefaultPersistedStateV6(),
          ...parsedV6,
          version: 6,
        };
        const migrated = migrateV6ToV7(completeV6);
        window.localStorage.setItem(STORAGE_KEY_V7, JSON.stringify(migrated));
        return migrated;
      }
    }

    const rawV5 = window.localStorage.getItem(STORAGE_KEY_V5);
    if (rawV5) {
      const parsedV5 = JSON.parse(rawV5) as Partial<PersistedOrionStateV5>;
      if (parsedV5.version === 5) {
        const completeV5: PersistedOrionStateV5 = {
          ...createDefaultPersistedStateV5(),
          ...parsedV5,
          version: 5,
        };
        const migrated = migrateV5ToV7(completeV5);
        window.localStorage.setItem(STORAGE_KEY_V7, JSON.stringify(migrated));
        return migrated;
      }
    }

    const rawV4 = window.localStorage.getItem(STORAGE_KEY_V4);
    if (rawV4) {
      const parsedV4 = JSON.parse(rawV4) as Partial<PersistedOrionStateV4>;
      if (parsedV4.version === 4) {
        const completeV4: PersistedOrionStateV4 = {
          ...createDefaultPersistedStateV4(),
          ...parsedV4,
          version: 4,
        };
        const migrated = migrateV4ToV7(completeV4);
        window.localStorage.setItem(STORAGE_KEY_V7, JSON.stringify(migrated));
        return migrated;
      }
    }

    const rawV3 = window.localStorage.getItem(STORAGE_KEY_V3);
    if (rawV3) {
      const parsedV3 = JSON.parse(rawV3) as Partial<PersistedOrionStateV3>;
      if (parsedV3.version === 3) {
        const completeV3: PersistedOrionStateV3 = {
          ...createDefaultPersistedStateV3(),
          ...parsedV3,
          version: 3,
        };
        const migrated = migrateV3ToV7(completeV3);
        window.localStorage.setItem(STORAGE_KEY_V7, JSON.stringify(migrated));
        return migrated;
      }
    }

    const rawV2 = window.localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsedV2 = JSON.parse(rawV2) as Partial<PersistedOrionStateV2>;
      if (parsedV2.version === 2) {
        const completeV2: PersistedOrionStateV2 = {
          ...createDefaultPersistedStateV2(),
          ...parsedV2,
          version: 2,
        };
        const migrated = migrateV2ToV7(completeV2);
        window.localStorage.setItem(STORAGE_KEY_V7, JSON.stringify(migrated));
        return migrated;
      }
    }

    const rawV1 = window.localStorage.getItem(STORAGE_KEY_V1);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1) as Partial<PersistedOrionStateV1>;
      if (parsedV1.version === 1) {
        const completeV1: PersistedOrionStateV1 = {
          ...createDefaultPersistedStateV1(),
          ...parsedV1,
          version: 1,
        };
        const migrated = migrateV1ToV7(completeV1);
        window.localStorage.setItem(STORAGE_KEY_V7, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV7(state: PersistedOrionStateV7): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V7, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function loadPersistedStateV8(): PersistedOrionStateV8 {
  const fallback = createDefaultPersistedStateV8();
  try {
    const rawV8 = window.localStorage.getItem(STORAGE_KEY_V8);
    if (rawV8) {
      const parsed = JSON.parse(rawV8) as Partial<PersistedOrionStateV8>;
      if (parsed.version === 8) {
        const merged: PersistedOrionStateV8 = {
          ...fallback,
          ...parsed,
          version: 8,
          pilotConfig: parsed.pilotConfig ?? fallback.pilotConfig,
          pilotState: parsed.pilotState ?? fallback.pilotState,
          federationLegs: parsed.federationLegs ?? fallback.federationLegs,
          bftOnlineValidators:
            parsed.bftOnlineValidators ?? fallback.bftOnlineValidators,
          solvencyAccounts:
            parsed.solvencyAccounts ?? fallback.solvencyAccounts,
        };
        validateCoreBigIntFields(merged);
        BigInt(merged.chaosSeed);
        validatePilotBigIntFields(merged);
        validateFederationBigIntFields(merged.federationLegs);
        validateSolvencyBigIntFields(merged.solvencyAccounts);
        BigInt(merged.marketNcbUsdMicro);
        BigInt(merged.fuzzSeed);
        BigInt(merged.stressRedemptionWaveBps);
        BigInt(merged.stressIdrReserveMicro);
        return merged;
      }
    }

    const migrateEntries: ReadonlyArray<{
      key: string;
      version: number;
      run: (parsed: Record<string, unknown>) => PersistedOrionStateV8;
    }> = [
      {
        key: STORAGE_KEY_V7,
        version: 7,
        run: (p) =>
          migrateV7ToV8({
            ...createDefaultPersistedStateV7(),
            ...(p as Partial<PersistedOrionStateV7>),
            version: 7,
          }),
      },
      {
        key: STORAGE_KEY_V6,
        version: 6,
        run: (p) =>
          migrateV6ToV8({
            ...createDefaultPersistedStateV6(),
            ...(p as Partial<PersistedOrionStateV6>),
            version: 6,
          }),
      },
      {
        key: STORAGE_KEY_V5,
        version: 5,
        run: (p) =>
          migrateV5ToV8({
            ...createDefaultPersistedStateV5(),
            ...(p as Partial<PersistedOrionStateV5>),
            version: 5,
          }),
      },
      {
        key: STORAGE_KEY_V4,
        version: 4,
        run: (p) =>
          migrateV4ToV8({
            ...createDefaultPersistedStateV4(),
            ...(p as Partial<PersistedOrionStateV4>),
            version: 4,
          }),
      },
      {
        key: STORAGE_KEY_V3,
        version: 3,
        run: (p) =>
          migrateV3ToV8({
            ...createDefaultPersistedStateV3(),
            ...(p as Partial<PersistedOrionStateV3>),
            version: 3,
          }),
      },
      {
        key: STORAGE_KEY_V2,
        version: 2,
        run: (p) =>
          migrateV2ToV8({
            ...createDefaultPersistedStateV2(),
            ...(p as Partial<PersistedOrionStateV2>),
            version: 2,
          }),
      },
      {
        key: STORAGE_KEY_V1,
        version: 1,
        run: (p) =>
          migrateV1ToV8({
            ...createDefaultPersistedStateV1(),
            ...(p as Partial<PersistedOrionStateV1>),
            version: 1,
          }),
      },
    ];

    for (const entry of migrateEntries) {
      const raw = window.localStorage.getItem(entry.key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.version === entry.version) {
        const migrated = entry.run(parsed);
        window.localStorage.setItem(STORAGE_KEY_V8, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV8(state: PersistedOrionStateV8): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V8, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function loadPersistedStateV9(): PersistedOrionStateV9 {
  const fallback = createDefaultPersistedStateV9();
  try {
    const rawV9 = window.localStorage.getItem(STORAGE_KEY_V9);
    if (rawV9) {
      const parsed = JSON.parse(rawV9) as Partial<PersistedOrionStateV9>;
      if (parsed.version === 9) {
        const merged: PersistedOrionStateV9 = {
          ...fallback,
          ...parsed,
          version: 9,
          pilotConfig: parsed.pilotConfig ?? fallback.pilotConfig,
          pilotState: parsed.pilotState ?? fallback.pilotState,
          federationLegs: parsed.federationLegs ?? fallback.federationLegs,
          bftOnlineValidators:
            parsed.bftOnlineValidators ?? fallback.bftOnlineValidators,
          solvencyAccounts:
            parsed.solvencyAccounts ?? fallback.solvencyAccounts,
          healerSignals: parsed.healerSignals ?? fallback.healerSignals,
        };
        validateCoreBigIntFields(merged);
        BigInt(merged.chaosSeed);
        validatePilotBigIntFields(merged);
        validateFederationBigIntFields(merged.federationLegs);
        validateSolvencyBigIntFields(merged.solvencyAccounts);
        BigInt(merged.marketNcbUsdMicro);
        BigInt(merged.fuzzSeed);
        BigInt(merged.stressRedemptionWaveBps);
        BigInt(merged.stressIdrReserveMicro);
        return merged;
      }
    }

    const migrateEntries: ReadonlyArray<{
      key: string;
      version: number;
      run: (p: Record<string, unknown>) => PersistedOrionStateV9;
    }> = [
      { key: STORAGE_KEY_V8, version: 8, run: (p) => migrateV8ToV9({ ...createDefaultPersistedStateV8(), ...(p as Partial<PersistedOrionStateV8>), version: 8 }) },
      { key: STORAGE_KEY_V7, version: 7, run: (p) => migrateV7ToV9({ ...createDefaultPersistedStateV7(), ...(p as Partial<PersistedOrionStateV7>), version: 7 }) },
      { key: STORAGE_KEY_V6, version: 6, run: (p) => migrateV6ToV9({ ...createDefaultPersistedStateV6(), ...(p as Partial<PersistedOrionStateV6>), version: 6 }) },
      { key: STORAGE_KEY_V5, version: 5, run: (p) => migrateV5ToV9({ ...createDefaultPersistedStateV5(), ...(p as Partial<PersistedOrionStateV5>), version: 5 }) },
      { key: STORAGE_KEY_V4, version: 4, run: (p) => migrateV4ToV9({ ...createDefaultPersistedStateV4(), ...(p as Partial<PersistedOrionStateV4>), version: 4 }) },
      { key: STORAGE_KEY_V3, version: 3, run: (p) => migrateV3ToV9({ ...createDefaultPersistedStateV3(), ...(p as Partial<PersistedOrionStateV3>), version: 3 }) },
      { key: STORAGE_KEY_V2, version: 2, run: (p) => migrateV2ToV9({ ...createDefaultPersistedStateV2(), ...(p as Partial<PersistedOrionStateV2>), version: 2 }) },
      { key: STORAGE_KEY_V1, version: 1, run: (p) => migrateV1ToV9({ ...createDefaultPersistedStateV1(), ...(p as Partial<PersistedOrionStateV1>), version: 1 }) },
    ];

    for (const entry of migrateEntries) {
      const raw = window.localStorage.getItem(entry.key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.version === entry.version) {
        const migrated = entry.run(parsed);
        window.localStorage.setItem(STORAGE_KEY_V9, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV9(state: PersistedOrionStateV9): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V9, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function loadPersistedStateV10(): PersistedOrionStateV10 {
  const fallback = createDefaultPersistedStateV10();
  try {
    const rawV10 = window.localStorage.getItem(STORAGE_KEY_V10);
    if (rawV10) {
      const parsed = JSON.parse(rawV10) as Partial<PersistedOrionStateV10>;
      if (parsed.version === 10) {
        const merged: PersistedOrionStateV10 = {
          ...fallback,
          ...parsed,
          version: 10,
          pilotConfig: parsed.pilotConfig ?? fallback.pilotConfig,
          pilotState: parsed.pilotState ?? fallback.pilotState,
          federationLegs: parsed.federationLegs ?? fallback.federationLegs,
          bftOnlineValidators:
            parsed.bftOnlineValidators ?? fallback.bftOnlineValidators,
          solvencyAccounts:
            parsed.solvencyAccounts ?? fallback.solvencyAccounts,
          healerSignals: parsed.healerSignals ?? fallback.healerSignals,
          liveFeedSnapshot: parsed.liveFeedSnapshot ?? null,
          fxRatePreference:
            parsed.fxRatePreference === "LIVE_PUBLIC_API"
              ? "LIVE_PUBLIC_API"
              : "FALLBACK_DEFAULT_RATE",
          importedDatasets: Array.isArray(parsed.importedDatasets)
            ? parsed.importedDatasets
            : [],
        };
        validateCoreBigIntFields(merged);
        BigInt(merged.chaosSeed);
        validatePilotBigIntFields(merged);
        validateFederationBigIntFields(merged.federationLegs);
        validateSolvencyBigIntFields(merged.solvencyAccounts);
        BigInt(merged.marketNcbUsdMicro);
        BigInt(merged.fuzzSeed);
        BigInt(merged.stressRedemptionWaveBps);
        BigInt(merged.stressIdrReserveMicro);
        return merged;
      }
    }

    const migrateEntries: ReadonlyArray<{
      key: string;
      version: number;
      run: (p: Record<string, unknown>) => PersistedOrionStateV10;
    }> = [
      { key: STORAGE_KEY_V9, version: 9, run: (p) => migrateV9ToV10({ ...createDefaultPersistedStateV9(), ...(p as Partial<PersistedOrionStateV9>), version: 9 }) },
      { key: STORAGE_KEY_V8, version: 8, run: (p) => migrateV8ToV10({ ...createDefaultPersistedStateV8(), ...(p as Partial<PersistedOrionStateV8>), version: 8 }) },
      { key: STORAGE_KEY_V7, version: 7, run: (p) => migrateV7ToV10({ ...createDefaultPersistedStateV7(), ...(p as Partial<PersistedOrionStateV7>), version: 7 }) },
      { key: STORAGE_KEY_V6, version: 6, run: (p) => migrateV6ToV10({ ...createDefaultPersistedStateV6(), ...(p as Partial<PersistedOrionStateV6>), version: 6 }) },
      { key: STORAGE_KEY_V5, version: 5, run: (p) => migrateV5ToV10({ ...createDefaultPersistedStateV5(), ...(p as Partial<PersistedOrionStateV5>), version: 5 }) },
      { key: STORAGE_KEY_V4, version: 4, run: (p) => migrateV4ToV10({ ...createDefaultPersistedStateV4(), ...(p as Partial<PersistedOrionStateV4>), version: 4 }) },
      { key: STORAGE_KEY_V3, version: 3, run: (p) => migrateV3ToV10({ ...createDefaultPersistedStateV3(), ...(p as Partial<PersistedOrionStateV3>), version: 3 }) },
      { key: STORAGE_KEY_V2, version: 2, run: (p) => migrateV2ToV10({ ...createDefaultPersistedStateV2(), ...(p as Partial<PersistedOrionStateV2>), version: 2 }) },
      { key: STORAGE_KEY_V1, version: 1, run: (p) => migrateV1ToV10({ ...createDefaultPersistedStateV1(), ...(p as Partial<PersistedOrionStateV1>), version: 1 }) },
    ];

    for (const entry of migrateEntries) {
      const raw = window.localStorage.getItem(entry.key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.version === entry.version) {
        const migrated = entry.run(parsed);
        window.localStorage.setItem(STORAGE_KEY_V10, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV10(state: PersistedOrionStateV10): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V10, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function loadPersistedStateV11(): PersistedOrionStateV11 {
  const fallback = createDefaultPersistedStateV11();
  try {
    const rawV11 = window.localStorage.getItem(STORAGE_KEY_V11);
    if (rawV11) {
      const parsed = JSON.parse(rawV11) as Partial<PersistedOrionStateV11>;
      if (parsed.version === 11) {
        const merged: PersistedOrionStateV11 = {
          ...fallback,
          ...parsed,
          version: 11,
          pilotConfig: parsed.pilotConfig ?? fallback.pilotConfig,
          pilotState: parsed.pilotState ?? fallback.pilotState,
          federationLegs: parsed.federationLegs ?? fallback.federationLegs,
          bftOnlineValidators:
            parsed.bftOnlineValidators ?? fallback.bftOnlineValidators,
          solvencyAccounts:
            parsed.solvencyAccounts ?? fallback.solvencyAccounts,
          healerSignals: parsed.healerSignals ?? fallback.healerSignals,
          liveFeedSnapshot: parsed.liveFeedSnapshot ?? null,
          fxRatePreference:
            parsed.fxRatePreference === "LIVE_PUBLIC_API"
              ? "LIVE_PUBLIC_API"
              : "FALLBACK_DEFAULT_RATE",
          importedDatasets: Array.isArray(parsed.importedDatasets)
            ? parsed.importedDatasets
            : [],
          adoptionRegistry:
            Array.isArray(parsed.adoptionRegistry) &&
            parsed.adoptionRegistry.length > 0
              ? parsed.adoptionRegistry
              : fallback.adoptionRegistry,
        };
        validateCoreBigIntFields(merged);
        BigInt(merged.chaosSeed);
        validatePilotBigIntFields(merged);
        validateFederationBigIntFields(merged.federationLegs);
        validateSolvencyBigIntFields(merged.solvencyAccounts);
        BigInt(merged.marketNcbUsdMicro);
        BigInt(merged.fuzzSeed);
        BigInt(merged.stressRedemptionWaveBps);
        BigInt(merged.stressIdrReserveMicro);
        return merged;
      }
    }

    const migrateEntries: ReadonlyArray<{
      key: string;
      version: number;
      run: (p: Record<string, unknown>) => PersistedOrionStateV11;
    }> = [
      { key: STORAGE_KEY_V10, version: 10, run: (p) => migrateV10ToV11({ ...createDefaultPersistedStateV10(), ...(p as Partial<PersistedOrionStateV10>), version: 10 }) },
      { key: STORAGE_KEY_V9, version: 9, run: (p) => migrateV9ToV11({ ...createDefaultPersistedStateV9(), ...(p as Partial<PersistedOrionStateV9>), version: 9 }) },
      { key: STORAGE_KEY_V8, version: 8, run: (p) => migrateV8ToV11({ ...createDefaultPersistedStateV8(), ...(p as Partial<PersistedOrionStateV8>), version: 8 }) },
      { key: STORAGE_KEY_V7, version: 7, run: (p) => migrateV7ToV11({ ...createDefaultPersistedStateV7(), ...(p as Partial<PersistedOrionStateV7>), version: 7 }) },
      { key: STORAGE_KEY_V6, version: 6, run: (p) => migrateV6ToV11({ ...createDefaultPersistedStateV6(), ...(p as Partial<PersistedOrionStateV6>), version: 6 }) },
      { key: STORAGE_KEY_V5, version: 5, run: (p) => migrateV5ToV11({ ...createDefaultPersistedStateV5(), ...(p as Partial<PersistedOrionStateV5>), version: 5 }) },
      { key: STORAGE_KEY_V4, version: 4, run: (p) => migrateV4ToV11({ ...createDefaultPersistedStateV4(), ...(p as Partial<PersistedOrionStateV4>), version: 4 }) },
      { key: STORAGE_KEY_V3, version: 3, run: (p) => migrateV3ToV11({ ...createDefaultPersistedStateV3(), ...(p as Partial<PersistedOrionStateV3>), version: 3 }) },
      { key: STORAGE_KEY_V2, version: 2, run: (p) => migrateV2ToV11({ ...createDefaultPersistedStateV2(), ...(p as Partial<PersistedOrionStateV2>), version: 2 }) },
      { key: STORAGE_KEY_V1, version: 1, run: (p) => migrateV1ToV11({ ...createDefaultPersistedStateV1(), ...(p as Partial<PersistedOrionStateV1>), version: 1 }) },
    ];

    for (const entry of migrateEntries) {
      const raw = window.localStorage.getItem(entry.key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.version === entry.version) {
        const migrated = entry.run(parsed);
        window.localStorage.setItem(STORAGE_KEY_V11, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV11(state: PersistedOrionStateV11): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V11, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function loadPersistedStateV12(): PersistedOrionStateV12 {
  const fallback = createDefaultPersistedStateV12();
  try {
    const rawV12 = window.localStorage.getItem(STORAGE_KEY_V12);
    if (rawV12) {
      const parsed = JSON.parse(rawV12) as Partial<PersistedOrionStateV12>;
      if (parsed.version === 12) {
        const merged: PersistedOrionStateV12 = {
          ...fallback,
          ...parsed,
          version: 12,
          pilotConfig: parsed.pilotConfig ?? fallback.pilotConfig,
          pilotState: parsed.pilotState ?? fallback.pilotState,
          federationLegs: parsed.federationLegs ?? fallback.federationLegs,
          bftOnlineValidators:
            parsed.bftOnlineValidators ?? fallback.bftOnlineValidators,
          solvencyAccounts:
            parsed.solvencyAccounts ?? fallback.solvencyAccounts,
          healerSignals: parsed.healerSignals ?? fallback.healerSignals,
          liveFeedSnapshot: parsed.liveFeedSnapshot ?? null,
          fxRatePreference:
            parsed.fxRatePreference === "LIVE_PUBLIC_API"
              ? "LIVE_PUBLIC_API"
              : "FALLBACK_DEFAULT_RATE",
          importedDatasets: Array.isArray(parsed.importedDatasets)
            ? parsed.importedDatasets
            : [],
          adoptionRegistry:
            Array.isArray(parsed.adoptionRegistry) &&
            parsed.adoptionRegistry.length > 0
              ? parsed.adoptionRegistry
              : fallback.adoptionRegistry,
          conformancePassports:
            Array.isArray(parsed.conformancePassports) &&
            parsed.conformancePassports.length > 0
              ? parsed.conformancePassports
              : fallback.conformancePassports,
          merchantCatalogItems:
            Array.isArray(parsed.merchantCatalogItems) &&
            parsed.merchantCatalogItems.length > 0
              ? parsed.merchantCatalogItems
              : fallback.merchantCatalogItems,
        };
        validateCoreBigIntFields(merged);
        BigInt(merged.chaosSeed);
        validatePilotBigIntFields(merged);
        validateFederationBigIntFields(merged.federationLegs);
        validateSolvencyBigIntFields(merged.solvencyAccounts);
        BigInt(merged.marketNcbUsdMicro);
        BigInt(merged.fuzzSeed);
        BigInt(merged.stressRedemptionWaveBps);
        BigInt(merged.stressIdrReserveMicro);
        return merged;
      }
    }

    const migrateEntries: ReadonlyArray<{
      key: string;
      version: number;
      run: (p: Record<string, unknown>) => PersistedOrionStateV12;
    }> = [
      { key: STORAGE_KEY_V11, version: 11, run: (p) => migrateV11ToV12({ ...createDefaultPersistedStateV11(), ...(p as Partial<PersistedOrionStateV11>), version: 11 }) },
      { key: STORAGE_KEY_V10, version: 10, run: (p) => migrateV10ToV12({ ...createDefaultPersistedStateV10(), ...(p as Partial<PersistedOrionStateV10>), version: 10 }) },
      { key: STORAGE_KEY_V9, version: 9, run: (p) => migrateV9ToV12({ ...createDefaultPersistedStateV9(), ...(p as Partial<PersistedOrionStateV9>), version: 9 }) },
      { key: STORAGE_KEY_V8, version: 8, run: (p) => migrateV8ToV12({ ...createDefaultPersistedStateV8(), ...(p as Partial<PersistedOrionStateV8>), version: 8 }) },
      { key: STORAGE_KEY_V7, version: 7, run: (p) => migrateV7ToV12({ ...createDefaultPersistedStateV7(), ...(p as Partial<PersistedOrionStateV7>), version: 7 }) },
      { key: STORAGE_KEY_V6, version: 6, run: (p) => migrateV6ToV12({ ...createDefaultPersistedStateV6(), ...(p as Partial<PersistedOrionStateV6>), version: 6 }) },
      { key: STORAGE_KEY_V5, version: 5, run: (p) => migrateV5ToV12({ ...createDefaultPersistedStateV5(), ...(p as Partial<PersistedOrionStateV5>), version: 5 }) },
      { key: STORAGE_KEY_V4, version: 4, run: (p) => migrateV4ToV12({ ...createDefaultPersistedStateV4(), ...(p as Partial<PersistedOrionStateV4>), version: 4 }) },
      { key: STORAGE_KEY_V3, version: 3, run: (p) => migrateV3ToV12({ ...createDefaultPersistedStateV3(), ...(p as Partial<PersistedOrionStateV3>), version: 3 }) },
      { key: STORAGE_KEY_V2, version: 2, run: (p) => migrateV2ToV12({ ...createDefaultPersistedStateV2(), ...(p as Partial<PersistedOrionStateV2>), version: 2 }) },
      { key: STORAGE_KEY_V1, version: 1, run: (p) => migrateV1ToV12({ ...createDefaultPersistedStateV1(), ...(p as Partial<PersistedOrionStateV1>), version: 1 }) },
    ];

    for (const entry of migrateEntries) {
      const raw = window.localStorage.getItem(entry.key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.version === entry.version) {
        const migrated = entry.run(parsed);
        window.localStorage.setItem(STORAGE_KEY_V12, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV12(state: PersistedOrionStateV12): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V12, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function loadPersistedStateV13(): PersistedOrionStateV13 {
  const fallback = createDefaultPersistedStateV13();
  try {
    const rawV13 = window.localStorage.getItem(STORAGE_KEY_V13);
    if (rawV13) {
      const parsed = JSON.parse(rawV13) as Partial<PersistedOrionStateV13>;
      if (parsed.version === 13) {
        const merged: PersistedOrionStateV13 = {
          ...fallback,
          ...parsed,
          version: 13,
          pilotConfig: parsed.pilotConfig ?? fallback.pilotConfig,
          pilotState: parsed.pilotState ?? fallback.pilotState,
          federationLegs: parsed.federationLegs ?? fallback.federationLegs,
          bftOnlineValidators:
            parsed.bftOnlineValidators ?? fallback.bftOnlineValidators,
          solvencyAccounts:
            parsed.solvencyAccounts ?? fallback.solvencyAccounts,
          healerSignals: parsed.healerSignals ?? fallback.healerSignals,
          liveFeedSnapshot: parsed.liveFeedSnapshot ?? null,
          fxRatePreference:
            parsed.fxRatePreference === "LIVE_PUBLIC_API"
              ? "LIVE_PUBLIC_API"
              : "FALLBACK_DEFAULT_RATE",
          importedDatasets: Array.isArray(parsed.importedDatasets)
            ? parsed.importedDatasets
            : [],
          adoptionRegistry:
            Array.isArray(parsed.adoptionRegistry) &&
            parsed.adoptionRegistry.length > 0
              ? parsed.adoptionRegistry
              : fallback.adoptionRegistry,
          conformancePassports:
            Array.isArray(parsed.conformancePassports) &&
            parsed.conformancePassports.length > 0
              ? parsed.conformancePassports
              : fallback.conformancePassports,
          merchantCatalogItems:
            Array.isArray(parsed.merchantCatalogItems) &&
            parsed.merchantCatalogItems.length > 0
              ? parsed.merchantCatalogItems
              : fallback.merchantCatalogItems,
          pqSourceSuite: parsed.pqSourceSuite ?? fallback.pqSourceSuite,
          pqTargetSuite: parsed.pqTargetSuite ?? fallback.pqTargetSuite,
          replayTranscript:
            Array.isArray(parsed.replayTranscript) &&
            parsed.replayTranscript.length > 0
              ? parsed.replayTranscript
              : fallback.replayTranscript,
        };
        validateCoreBigIntFields(merged);
        BigInt(merged.chaosSeed);
        validatePilotBigIntFields(merged);
        validateFederationBigIntFields(merged.federationLegs);
        validateSolvencyBigIntFields(merged.solvencyAccounts);
        BigInt(merged.marketNcbUsdMicro);
        BigInt(merged.fuzzSeed);
        BigInt(merged.stressRedemptionWaveBps);
        BigInt(merged.stressIdrReserveMicro);
        return merged;
      }
    }

    const migrateEntries: ReadonlyArray<{
      key: string;
      version: number;
      run: (p: Record<string, unknown>) => PersistedOrionStateV13;
    }> = [
      { key: STORAGE_KEY_V12, version: 12, run: (p) => migrateV12ToV13({ ...createDefaultPersistedStateV12(), ...(p as Partial<PersistedOrionStateV12>), version: 12 }) },
      { key: STORAGE_KEY_V11, version: 11, run: (p) => migrateV11ToV13({ ...createDefaultPersistedStateV11(), ...(p as Partial<PersistedOrionStateV11>), version: 11 }) },
      { key: STORAGE_KEY_V10, version: 10, run: (p) => migrateV10ToV13({ ...createDefaultPersistedStateV10(), ...(p as Partial<PersistedOrionStateV10>), version: 10 }) },
      { key: STORAGE_KEY_V9, version: 9, run: (p) => migrateV9ToV13({ ...createDefaultPersistedStateV9(), ...(p as Partial<PersistedOrionStateV9>), version: 9 }) },
      { key: STORAGE_KEY_V8, version: 8, run: (p) => migrateV8ToV13({ ...createDefaultPersistedStateV8(), ...(p as Partial<PersistedOrionStateV8>), version: 8 }) },
      { key: STORAGE_KEY_V7, version: 7, run: (p) => migrateV7ToV13({ ...createDefaultPersistedStateV7(), ...(p as Partial<PersistedOrionStateV7>), version: 7 }) },
      { key: STORAGE_KEY_V6, version: 6, run: (p) => migrateV6ToV13({ ...createDefaultPersistedStateV6(), ...(p as Partial<PersistedOrionStateV6>), version: 6 }) },
      { key: STORAGE_KEY_V5, version: 5, run: (p) => migrateV5ToV13({ ...createDefaultPersistedStateV5(), ...(p as Partial<PersistedOrionStateV5>), version: 5 }) },
      { key: STORAGE_KEY_V4, version: 4, run: (p) => migrateV4ToV13({ ...createDefaultPersistedStateV4(), ...(p as Partial<PersistedOrionStateV4>), version: 4 }) },
      { key: STORAGE_KEY_V3, version: 3, run: (p) => migrateV3ToV13({ ...createDefaultPersistedStateV3(), ...(p as Partial<PersistedOrionStateV3>), version: 3 }) },
      { key: STORAGE_KEY_V2, version: 2, run: (p) => migrateV2ToV13({ ...createDefaultPersistedStateV2(), ...(p as Partial<PersistedOrionStateV2>), version: 2 }) },
      { key: STORAGE_KEY_V1, version: 1, run: (p) => migrateV1ToV13({ ...createDefaultPersistedStateV1(), ...(p as Partial<PersistedOrionStateV1>), version: 1 }) },
    ];

    for (const entry of migrateEntries) {
      const raw = window.localStorage.getItem(entry.key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.version === entry.version) {
        const migrated = entry.run(parsed);
        window.localStorage.setItem(STORAGE_KEY_V13, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV13(state: PersistedOrionStateV13): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V13, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function loadPersistedStateV15(): PersistedOrionStateV15 {
  const fallback = createDefaultPersistedStateV15();
  try {
    const rawV15 = window.localStorage.getItem(STORAGE_KEY_V15);
    if (rawV15) {
      const parsed = JSON.parse(rawV15) as Partial<PersistedOrionStateV15>;
      if (parsed.version === 15) {
        const merged: PersistedOrionStateV15 = {
          ...fallback,
          ...parsed,
          version: 15,
          pilotConfig: parsed.pilotConfig ?? fallback.pilotConfig,
          pilotState: parsed.pilotState ?? fallback.pilotState,
          federationLegs: parsed.federationLegs ?? fallback.federationLegs,
          bftOnlineValidators:
            parsed.bftOnlineValidators ?? fallback.bftOnlineValidators,
          solvencyAccounts:
            parsed.solvencyAccounts ?? fallback.solvencyAccounts,
          healerSignals: parsed.healerSignals ?? fallback.healerSignals,
          liveFeedSnapshot: parsed.liveFeedSnapshot ?? null,
          fxRatePreference:
            parsed.fxRatePreference === "LIVE_PUBLIC_API"
              ? "LIVE_PUBLIC_API"
              : "FALLBACK_DEFAULT_RATE",
          importedDatasets: Array.isArray(parsed.importedDatasets)
            ? parsed.importedDatasets
            : [],
          adoptionRegistry:
            Array.isArray(parsed.adoptionRegistry) &&
            parsed.adoptionRegistry.length > 0
              ? parsed.adoptionRegistry
              : fallback.adoptionRegistry,
          conformancePassports:
            Array.isArray(parsed.conformancePassports) &&
            parsed.conformancePassports.length > 0
              ? parsed.conformancePassports
              : fallback.conformancePassports,
          merchantCatalogItems:
            Array.isArray(parsed.merchantCatalogItems) &&
            parsed.merchantCatalogItems.length > 0
              ? parsed.merchantCatalogItems
              : fallback.merchantCatalogItems,
          pqSourceSuite: parsed.pqSourceSuite ?? fallback.pqSourceSuite,
          pqTargetSuite: parsed.pqTargetSuite ?? fallback.pqTargetSuite,
          replayTranscript:
            Array.isArray(parsed.replayTranscript) &&
            parsed.replayTranscript.length > 0
              ? parsed.replayTranscript
              : fallback.replayTranscript,
          streamChunkBytes:
            typeof parsed.streamChunkBytes === "number" && parsed.streamChunkBytes > 0
              ? parsed.streamChunkBytes
              : fallback.streamChunkBytes,
          lastStreamSourceKind:
            parsed.lastStreamSourceKind === "NDJSON_LOG" ||
            parsed.lastStreamSourceKind === "WAL_ARCHIVE"
              ? parsed.lastStreamSourceKind
              : "CAPSULE_ARCHIVE",
          policyDiffMinReserveBps:
            typeof parsed.policyDiffMinReserveBps === "string"
              ? parsed.policyDiffMinReserveBps
              : fallback.policyDiffMinReserveBps,
          policyDiffPegUsdMicro:
            typeof parsed.policyDiffPegUsdMicro === "string"
              ? parsed.policyDiffPegUsdMicro
              : fallback.policyDiffPegUsdMicro,
          policyDiffAiDirectSigning: Boolean(parsed.policyDiffAiDirectSigning),
          policyDiffAllowPromotion: Boolean(parsed.policyDiffAllowPromotion),
          policyDiffMergeRails: Boolean(parsed.policyDiffMergeRails),
        };
        validateCoreBigIntFields(merged);
        BigInt(merged.chaosSeed);
        validatePilotBigIntFields(merged);
        validateFederationBigIntFields(merged.federationLegs);
        validateSolvencyBigIntFields(merged.solvencyAccounts);
        BigInt(merged.marketNcbUsdMicro);
        BigInt(merged.fuzzSeed);
        BigInt(merged.stressRedemptionWaveBps);
        BigInt(merged.stressIdrReserveMicro);
        return merged;
      }
    }

    const migrateEntries: ReadonlyArray<{
      key: string;
      version: number;
      run: (p: Record<string, unknown>) => PersistedOrionStateV15;
    }> = [
      { key: STORAGE_KEY_V14, version: 14, run: (p) => migrateV14ToV15({ ...createDefaultPersistedStateV14(), ...(p as Partial<PersistedOrionStateV14>), version: 14 }) },
      { key: STORAGE_KEY_V13, version: 13, run: (p) => migrateV13ToV15({ ...createDefaultPersistedStateV13(), ...(p as Partial<PersistedOrionStateV13>), version: 13 }) },
      { key: STORAGE_KEY_V12, version: 12, run: (p) => migrateV12ToV15({ ...createDefaultPersistedStateV12(), ...(p as Partial<PersistedOrionStateV12>), version: 12 }) },
      { key: STORAGE_KEY_V11, version: 11, run: (p) => migrateV11ToV15({ ...createDefaultPersistedStateV11(), ...(p as Partial<PersistedOrionStateV11>), version: 11 }) },
      { key: STORAGE_KEY_V10, version: 10, run: (p) => migrateV10ToV15({ ...createDefaultPersistedStateV10(), ...(p as Partial<PersistedOrionStateV10>), version: 10 }) },
      { key: STORAGE_KEY_V9, version: 9, run: (p) => migrateV9ToV15({ ...createDefaultPersistedStateV9(), ...(p as Partial<PersistedOrionStateV9>), version: 9 }) },
      { key: STORAGE_KEY_V8, version: 8, run: (p) => migrateV8ToV15({ ...createDefaultPersistedStateV8(), ...(p as Partial<PersistedOrionStateV8>), version: 8 }) },
      { key: STORAGE_KEY_V7, version: 7, run: (p) => migrateV7ToV15({ ...createDefaultPersistedStateV7(), ...(p as Partial<PersistedOrionStateV7>), version: 7 }) },
      { key: STORAGE_KEY_V6, version: 6, run: (p) => migrateV6ToV15({ ...createDefaultPersistedStateV6(), ...(p as Partial<PersistedOrionStateV6>), version: 6 }) },
      { key: STORAGE_KEY_V5, version: 5, run: (p) => migrateV5ToV15({ ...createDefaultPersistedStateV5(), ...(p as Partial<PersistedOrionStateV5>), version: 5 }) },
      { key: STORAGE_KEY_V4, version: 4, run: (p) => migrateV4ToV15({ ...createDefaultPersistedStateV4(), ...(p as Partial<PersistedOrionStateV4>), version: 4 }) },
      { key: STORAGE_KEY_V3, version: 3, run: (p) => migrateV3ToV15({ ...createDefaultPersistedStateV3(), ...(p as Partial<PersistedOrionStateV3>), version: 3 }) },
      { key: STORAGE_KEY_V2, version: 2, run: (p) => migrateV2ToV15({ ...createDefaultPersistedStateV2(), ...(p as Partial<PersistedOrionStateV2>), version: 2 }) },
      { key: STORAGE_KEY_V1, version: 1, run: (p) => migrateV1ToV15({ ...createDefaultPersistedStateV1(), ...(p as Partial<PersistedOrionStateV1>), version: 1 }) },
    ];

    for (const entry of migrateEntries) {
      const raw = window.localStorage.getItem(entry.key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.version === entry.version) {
        const migrated = entry.run(parsed);
        window.localStorage.setItem(STORAGE_KEY_V15, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV15(state: PersistedOrionStateV15): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V15, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function loadPersistedStateV16(): PersistedOrionStateV16 {
  const fallback = createDefaultPersistedStateV16();
  try {
    const rawV16 = window.localStorage.getItem(STORAGE_KEY_V16);
    if (rawV16) {
      const parsed = JSON.parse(rawV16) as Partial<PersistedOrionStateV16>;
      if (parsed.version === 16) {
        const merged: PersistedOrionStateV16 = {
          ...fallback,
          ...parsed,
          version: 16,
          pilotConfig: parsed.pilotConfig ?? fallback.pilotConfig,
          pilotState: parsed.pilotState ?? fallback.pilotState,
          federationLegs: parsed.federationLegs ?? fallback.federationLegs,
          bftOnlineValidators:
            parsed.bftOnlineValidators ?? fallback.bftOnlineValidators,
          solvencyAccounts:
            parsed.solvencyAccounts ?? fallback.solvencyAccounts,
          healerSignals: parsed.healerSignals ?? fallback.healerSignals,
          liveFeedSnapshot: parsed.liveFeedSnapshot ?? null,
          fxRatePreference:
            parsed.fxRatePreference === "LIVE_PUBLIC_API"
              ? "LIVE_PUBLIC_API"
              : "FALLBACK_DEFAULT_RATE",
          importedDatasets: Array.isArray(parsed.importedDatasets)
            ? parsed.importedDatasets
            : [],
          adoptionRegistry:
            Array.isArray(parsed.adoptionRegistry) &&
            parsed.adoptionRegistry.length > 0
              ? parsed.adoptionRegistry
              : fallback.adoptionRegistry,
          conformancePassports:
            Array.isArray(parsed.conformancePassports) &&
            parsed.conformancePassports.length > 0
              ? parsed.conformancePassports
              : fallback.conformancePassports,
          merchantCatalogItems:
            Array.isArray(parsed.merchantCatalogItems) &&
            parsed.merchantCatalogItems.length > 0
              ? parsed.merchantCatalogItems
              : fallback.merchantCatalogItems,
          pqSourceSuite: parsed.pqSourceSuite ?? fallback.pqSourceSuite,
          pqTargetSuite: parsed.pqTargetSuite ?? fallback.pqTargetSuite,
          replayTranscript:
            Array.isArray(parsed.replayTranscript) &&
            parsed.replayTranscript.length > 0
              ? parsed.replayTranscript
              : fallback.replayTranscript,
          streamChunkBytes:
            typeof parsed.streamChunkBytes === "number" && parsed.streamChunkBytes > 0
              ? parsed.streamChunkBytes
              : fallback.streamChunkBytes,
          lastStreamSourceKind:
            parsed.lastStreamSourceKind === "NDJSON_LOG" ||
            parsed.lastStreamSourceKind === "WAL_ARCHIVE"
              ? parsed.lastStreamSourceKind
              : "CAPSULE_ARCHIVE",
          policyDiffMinReserveBps:
            typeof parsed.policyDiffMinReserveBps === "string"
              ? parsed.policyDiffMinReserveBps
              : fallback.policyDiffMinReserveBps,
          policyDiffPegUsdMicro:
            typeof parsed.policyDiffPegUsdMicro === "string"
              ? parsed.policyDiffPegUsdMicro
              : fallback.policyDiffPegUsdMicro,
          policyDiffAiDirectSigning: Boolean(parsed.policyDiffAiDirectSigning),
          policyDiffAllowPromotion: Boolean(parsed.policyDiffAllowPromotion),
          policyDiffMergeRails: Boolean(parsed.policyDiffMergeRails),
          clockMaxBackwardSkewSec:
            typeof parsed.clockMaxBackwardSkewSec === "string"
              ? parsed.clockMaxBackwardSkewSec
              : fallback.clockMaxBackwardSkewSec,
          replicaSiteAReserveBps:
            typeof parsed.replicaSiteAReserveBps === "string"
              ? parsed.replicaSiteAReserveBps
              : fallback.replicaSiteAReserveBps,
          replicaSiteBReserveBps:
            typeof parsed.replicaSiteBReserveBps === "string"
              ? parsed.replicaSiteBReserveBps
              : fallback.replicaSiteBReserveBps,
          replicaSiteBTainted:
            typeof parsed.replicaSiteBTainted === "boolean"
              ? parsed.replicaSiteBTainted
              : fallback.replicaSiteBTainted,
        };
        validateCoreBigIntFields(merged);
        BigInt(merged.chaosSeed);
        validatePilotBigIntFields(merged);
        validateFederationBigIntFields(merged.federationLegs);
        validateSolvencyBigIntFields(merged.solvencyAccounts);
        BigInt(merged.marketNcbUsdMicro);
        BigInt(merged.fuzzSeed);
        BigInt(merged.stressRedemptionWaveBps);
        BigInt(merged.stressIdrReserveMicro);
        BigInt(merged.clockMaxBackwardSkewSec);
        BigInt(merged.replicaSiteAReserveBps);
        BigInt(merged.replicaSiteBReserveBps);
        return merged;
      }
    }

    const migrateEntries: ReadonlyArray<{
      key: string;
      version: number;
      run: (p: Record<string, unknown>) => PersistedOrionStateV16;
    }> = [
      { key: STORAGE_KEY_V15, version: 15, run: (p) => migrateV15ToV16({ ...createDefaultPersistedStateV15(), ...(p as Partial<PersistedOrionStateV15>), version: 15 }) },
      { key: STORAGE_KEY_V14, version: 14, run: (p) => migrateV14ToV16({ ...createDefaultPersistedStateV14(), ...(p as Partial<PersistedOrionStateV14>), version: 14 }) },
      { key: STORAGE_KEY_V13, version: 13, run: (p) => migrateV13ToV16({ ...createDefaultPersistedStateV13(), ...(p as Partial<PersistedOrionStateV13>), version: 13 }) },
      { key: STORAGE_KEY_V12, version: 12, run: (p) => migrateV12ToV16({ ...createDefaultPersistedStateV12(), ...(p as Partial<PersistedOrionStateV12>), version: 12 }) },
      { key: STORAGE_KEY_V11, version: 11, run: (p) => migrateV11ToV16({ ...createDefaultPersistedStateV11(), ...(p as Partial<PersistedOrionStateV11>), version: 11 }) },
      { key: STORAGE_KEY_V10, version: 10, run: (p) => migrateV10ToV16({ ...createDefaultPersistedStateV10(), ...(p as Partial<PersistedOrionStateV10>), version: 10 }) },
      { key: STORAGE_KEY_V9, version: 9, run: (p) => migrateV9ToV16({ ...createDefaultPersistedStateV9(), ...(p as Partial<PersistedOrionStateV9>), version: 9 }) },
      { key: STORAGE_KEY_V8, version: 8, run: (p) => migrateV8ToV16({ ...createDefaultPersistedStateV8(), ...(p as Partial<PersistedOrionStateV8>), version: 8 }) },
      { key: STORAGE_KEY_V7, version: 7, run: (p) => migrateV7ToV16({ ...createDefaultPersistedStateV7(), ...(p as Partial<PersistedOrionStateV7>), version: 7 }) },
      { key: STORAGE_KEY_V6, version: 6, run: (p) => migrateV6ToV16({ ...createDefaultPersistedStateV6(), ...(p as Partial<PersistedOrionStateV6>), version: 6 }) },
      { key: STORAGE_KEY_V5, version: 5, run: (p) => migrateV5ToV16({ ...createDefaultPersistedStateV5(), ...(p as Partial<PersistedOrionStateV5>), version: 5 }) },
      { key: STORAGE_KEY_V4, version: 4, run: (p) => migrateV4ToV16({ ...createDefaultPersistedStateV4(), ...(p as Partial<PersistedOrionStateV4>), version: 4 }) },
      { key: STORAGE_KEY_V3, version: 3, run: (p) => migrateV3ToV16({ ...createDefaultPersistedStateV3(), ...(p as Partial<PersistedOrionStateV3>), version: 3 }) },
      { key: STORAGE_KEY_V2, version: 2, run: (p) => migrateV2ToV16({ ...createDefaultPersistedStateV2(), ...(p as Partial<PersistedOrionStateV2>), version: 2 }) },
      { key: STORAGE_KEY_V1, version: 1, run: (p) => migrateV1ToV16({ ...createDefaultPersistedStateV1(), ...(p as Partial<PersistedOrionStateV1>), version: 1 }) },
    ];

    for (const entry of migrateEntries) {
      const raw = window.localStorage.getItem(entry.key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.version === entry.version) {
        const migrated = entry.run(parsed);
        window.localStorage.setItem(STORAGE_KEY_V16, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV16(state: PersistedOrionStateV16): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V16, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function loadPersistedStateV17(): PersistedOrionStateV17 {
  const fallback = createDefaultPersistedStateV17();
  try {
    const rawV17 = window.localStorage.getItem(STORAGE_KEY_V17);
    if (rawV17) {
      const parsed = JSON.parse(rawV17) as Partial<PersistedOrionStateV17>;
      if (parsed.version === 17) {
        const merged: PersistedOrionStateV17 = {
          ...fallback,
          ...parsed,
          version: 17,
          pilotConfig: parsed.pilotConfig ?? fallback.pilotConfig,
          pilotState: parsed.pilotState ?? fallback.pilotState,
          federationLegs: parsed.federationLegs ?? fallback.federationLegs,
          bftOnlineValidators:
            parsed.bftOnlineValidators ?? fallback.bftOnlineValidators,
          solvencyAccounts:
            parsed.solvencyAccounts ?? fallback.solvencyAccounts,
          healerSignals: parsed.healerSignals ?? fallback.healerSignals,
          liveFeedSnapshot: parsed.liveFeedSnapshot ?? null,
          fxRatePreference:
            parsed.fxRatePreference === "LIVE_PUBLIC_API"
              ? "LIVE_PUBLIC_API"
              : "FALLBACK_DEFAULT_RATE",
          importedDatasets: Array.isArray(parsed.importedDatasets)
            ? parsed.importedDatasets
            : [],
          adoptionRegistry:
            Array.isArray(parsed.adoptionRegistry) &&
            parsed.adoptionRegistry.length > 0
              ? parsed.adoptionRegistry
              : fallback.adoptionRegistry,
          conformancePassports:
            Array.isArray(parsed.conformancePassports) &&
            parsed.conformancePassports.length > 0
              ? parsed.conformancePassports
              : fallback.conformancePassports,
          merchantCatalogItems:
            Array.isArray(parsed.merchantCatalogItems) &&
            parsed.merchantCatalogItems.length > 0
              ? parsed.merchantCatalogItems
              : fallback.merchantCatalogItems,
          pqSourceSuite: parsed.pqSourceSuite ?? fallback.pqSourceSuite,
          pqTargetSuite: parsed.pqTargetSuite ?? fallback.pqTargetSuite,
          replayTranscript:
            Array.isArray(parsed.replayTranscript) &&
            parsed.replayTranscript.length > 0
              ? parsed.replayTranscript
              : fallback.replayTranscript,
          streamChunkBytes:
            typeof parsed.streamChunkBytes === "number" && parsed.streamChunkBytes > 0
              ? parsed.streamChunkBytes
              : fallback.streamChunkBytes,
          lastStreamSourceKind:
            parsed.lastStreamSourceKind === "NDJSON_LOG" ||
            parsed.lastStreamSourceKind === "WAL_ARCHIVE"
              ? parsed.lastStreamSourceKind
              : "CAPSULE_ARCHIVE",
          policyDiffMinReserveBps:
            typeof parsed.policyDiffMinReserveBps === "string"
              ? parsed.policyDiffMinReserveBps
              : fallback.policyDiffMinReserveBps,
          policyDiffPegUsdMicro:
            typeof parsed.policyDiffPegUsdMicro === "string"
              ? parsed.policyDiffPegUsdMicro
              : fallback.policyDiffPegUsdMicro,
          policyDiffAiDirectSigning: Boolean(parsed.policyDiffAiDirectSigning),
          policyDiffAllowPromotion: Boolean(parsed.policyDiffAllowPromotion),
          policyDiffMergeRails: Boolean(parsed.policyDiffMergeRails),
          clockMaxBackwardSkewSec:
            typeof parsed.clockMaxBackwardSkewSec === "string"
              ? parsed.clockMaxBackwardSkewSec
              : fallback.clockMaxBackwardSkewSec,
          replicaSiteAReserveBps:
            typeof parsed.replicaSiteAReserveBps === "string"
              ? parsed.replicaSiteAReserveBps
              : fallback.replicaSiteAReserveBps,
          replicaSiteBReserveBps:
            typeof parsed.replicaSiteBReserveBps === "string"
              ? parsed.replicaSiteBReserveBps
              : fallback.replicaSiteBReserveBps,
          replicaSiteBTainted:
            typeof parsed.replicaSiteBTainted === "boolean"
              ? parsed.replicaSiteBTainted
              : fallback.replicaSiteBTainted,
          freezeTimelockDurationEpochs:
            typeof parsed.freezeTimelockDurationEpochs === "number" &&
            parsed.freezeTimelockDurationEpochs >= 1
              ? parsed.freezeTimelockDurationEpochs
              : fallback.freezeTimelockDurationEpochs,
          freezeReserveBps:
            typeof parsed.freezeReserveBps === "string"
              ? parsed.freezeReserveBps
              : fallback.freezeReserveBps,
          bridgeReplayAttempted: Boolean(parsed.bridgeReplayAttempted),
        };
        validateCoreBigIntFields(merged);
        BigInt(merged.chaosSeed);
        validatePilotBigIntFields(merged);
        validateFederationBigIntFields(merged.federationLegs);
        validateSolvencyBigIntFields(merged.solvencyAccounts);
        BigInt(merged.marketNcbUsdMicro);
        BigInt(merged.fuzzSeed);
        BigInt(merged.stressRedemptionWaveBps);
        BigInt(merged.stressIdrReserveMicro);
        BigInt(merged.clockMaxBackwardSkewSec);
        BigInt(merged.replicaSiteAReserveBps);
        BigInt(merged.replicaSiteBReserveBps);
        BigInt(merged.freezeReserveBps);
        return merged;
      }
    }

    const migrateEntries: ReadonlyArray<{
      key: string;
      version: number;
      run: (p: Record<string, unknown>) => PersistedOrionStateV17;
    }> = [
      { key: STORAGE_KEY_V16, version: 16, run: (p) => migrateV16ToV17({ ...createDefaultPersistedStateV16(), ...(p as Partial<PersistedOrionStateV16>), version: 16 }) },
      { key: STORAGE_KEY_V15, version: 15, run: (p) => migrateV15ToV17({ ...createDefaultPersistedStateV15(), ...(p as Partial<PersistedOrionStateV15>), version: 15 }) },
      { key: STORAGE_KEY_V14, version: 14, run: (p) => migrateV14ToV17({ ...createDefaultPersistedStateV14(), ...(p as Partial<PersistedOrionStateV14>), version: 14 }) },
      { key: STORAGE_KEY_V13, version: 13, run: (p) => migrateV13ToV17({ ...createDefaultPersistedStateV13(), ...(p as Partial<PersistedOrionStateV13>), version: 13 }) },
      { key: STORAGE_KEY_V12, version: 12, run: (p) => migrateV12ToV17({ ...createDefaultPersistedStateV12(), ...(p as Partial<PersistedOrionStateV12>), version: 12 }) },
      { key: STORAGE_KEY_V11, version: 11, run: (p) => migrateV11ToV17({ ...createDefaultPersistedStateV11(), ...(p as Partial<PersistedOrionStateV11>), version: 11 }) },
      { key: STORAGE_KEY_V10, version: 10, run: (p) => migrateV10ToV17({ ...createDefaultPersistedStateV10(), ...(p as Partial<PersistedOrionStateV10>), version: 10 }) },
      { key: STORAGE_KEY_V9, version: 9, run: (p) => migrateV9ToV17({ ...createDefaultPersistedStateV9(), ...(p as Partial<PersistedOrionStateV9>), version: 9 }) },
      { key: STORAGE_KEY_V8, version: 8, run: (p) => migrateV8ToV17({ ...createDefaultPersistedStateV8(), ...(p as Partial<PersistedOrionStateV8>), version: 8 }) },
      { key: STORAGE_KEY_V7, version: 7, run: (p) => migrateV7ToV17({ ...createDefaultPersistedStateV7(), ...(p as Partial<PersistedOrionStateV7>), version: 7 }) },
      { key: STORAGE_KEY_V6, version: 6, run: (p) => migrateV6ToV17({ ...createDefaultPersistedStateV6(), ...(p as Partial<PersistedOrionStateV6>), version: 6 }) },
      { key: STORAGE_KEY_V5, version: 5, run: (p) => migrateV5ToV17({ ...createDefaultPersistedStateV5(), ...(p as Partial<PersistedOrionStateV5>), version: 5 }) },
      { key: STORAGE_KEY_V4, version: 4, run: (p) => migrateV4ToV17({ ...createDefaultPersistedStateV4(), ...(p as Partial<PersistedOrionStateV4>), version: 4 }) },
      { key: STORAGE_KEY_V3, version: 3, run: (p) => migrateV3ToV17({ ...createDefaultPersistedStateV3(), ...(p as Partial<PersistedOrionStateV3>), version: 3 }) },
      { key: STORAGE_KEY_V2, version: 2, run: (p) => migrateV2ToV17({ ...createDefaultPersistedStateV2(), ...(p as Partial<PersistedOrionStateV2>), version: 2 }) },
      { key: STORAGE_KEY_V1, version: 1, run: (p) => migrateV1ToV17({ ...createDefaultPersistedStateV1(), ...(p as Partial<PersistedOrionStateV1>), version: 1 }) },
    ];

    for (const entry of migrateEntries) {
      const raw = window.localStorage.getItem(entry.key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.version === entry.version) {
        const migrated = entry.run(parsed);
        window.localStorage.setItem(STORAGE_KEY_V17, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV17(state: PersistedOrionStateV17): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V17, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function loadPersistedStateV18(): PersistedOrionStateV18 {
  const fallback = createDefaultPersistedStateV18();
  try {
    const rawV18 = window.localStorage.getItem(STORAGE_KEY_V18);
    if (rawV18) {
      const parsed = JSON.parse(rawV18) as Partial<PersistedOrionStateV18>;
      if (parsed.version === 18) {
        const merged: PersistedOrionStateV18 = {
          ...fallback,
          ...parsed,
          version: 18,
          pilotConfig: parsed.pilotConfig ?? fallback.pilotConfig,
          pilotState: parsed.pilotState ?? fallback.pilotState,
          federationLegs: parsed.federationLegs ?? fallback.federationLegs,
          bftOnlineValidators:
            parsed.bftOnlineValidators ?? fallback.bftOnlineValidators,
          solvencyAccounts:
            parsed.solvencyAccounts ?? fallback.solvencyAccounts,
          healerSignals: parsed.healerSignals ?? fallback.healerSignals,
          liveFeedSnapshot: parsed.liveFeedSnapshot ?? null,
          fxRatePreference:
            parsed.fxRatePreference === "LIVE_PUBLIC_API"
              ? "LIVE_PUBLIC_API"
              : "FALLBACK_DEFAULT_RATE",
          importedDatasets: Array.isArray(parsed.importedDatasets)
            ? parsed.importedDatasets
            : [],
          adoptionRegistry:
            Array.isArray(parsed.adoptionRegistry) &&
            parsed.adoptionRegistry.length > 0
              ? parsed.adoptionRegistry
              : fallback.adoptionRegistry,
          conformancePassports:
            Array.isArray(parsed.conformancePassports) &&
            parsed.conformancePassports.length > 0
              ? parsed.conformancePassports
              : fallback.conformancePassports,
          merchantCatalogItems:
            Array.isArray(parsed.merchantCatalogItems) &&
            parsed.merchantCatalogItems.length > 0
              ? parsed.merchantCatalogItems
              : fallback.merchantCatalogItems,
          pqSourceSuite: parsed.pqSourceSuite ?? fallback.pqSourceSuite,
          pqTargetSuite: parsed.pqTargetSuite ?? fallback.pqTargetSuite,
          replayTranscript:
            Array.isArray(parsed.replayTranscript) &&
            parsed.replayTranscript.length > 0
              ? parsed.replayTranscript
              : fallback.replayTranscript,
          streamChunkBytes:
            typeof parsed.streamChunkBytes === "number" && parsed.streamChunkBytes > 0
              ? parsed.streamChunkBytes
              : fallback.streamChunkBytes,
          lastStreamSourceKind:
            parsed.lastStreamSourceKind === "NDJSON_LOG" ||
            parsed.lastStreamSourceKind === "WAL_ARCHIVE"
              ? parsed.lastStreamSourceKind
              : "CAPSULE_ARCHIVE",
          policyDiffMinReserveBps:
            typeof parsed.policyDiffMinReserveBps === "string"
              ? parsed.policyDiffMinReserveBps
              : fallback.policyDiffMinReserveBps,
          policyDiffPegUsdMicro:
            typeof parsed.policyDiffPegUsdMicro === "string"
              ? parsed.policyDiffPegUsdMicro
              : fallback.policyDiffPegUsdMicro,
          policyDiffAiDirectSigning: Boolean(parsed.policyDiffAiDirectSigning),
          policyDiffAllowPromotion: Boolean(parsed.policyDiffAllowPromotion),
          policyDiffMergeRails: Boolean(parsed.policyDiffMergeRails),
          clockMaxBackwardSkewSec:
            typeof parsed.clockMaxBackwardSkewSec === "string"
              ? parsed.clockMaxBackwardSkewSec
              : fallback.clockMaxBackwardSkewSec,
          replicaSiteAReserveBps:
            typeof parsed.replicaSiteAReserveBps === "string"
              ? parsed.replicaSiteAReserveBps
              : fallback.replicaSiteAReserveBps,
          replicaSiteBReserveBps:
            typeof parsed.replicaSiteBReserveBps === "string"
              ? parsed.replicaSiteBReserveBps
              : fallback.replicaSiteBReserveBps,
          replicaSiteBTainted:
            typeof parsed.replicaSiteBTainted === "boolean"
              ? parsed.replicaSiteBTainted
              : fallback.replicaSiteBTainted,
          freezeTimelockDurationEpochs:
            typeof parsed.freezeTimelockDurationEpochs === "number" &&
            parsed.freezeTimelockDurationEpochs >= 1
              ? parsed.freezeTimelockDurationEpochs
              : fallback.freezeTimelockDurationEpochs,
          freezeReserveBps:
            typeof parsed.freezeReserveBps === "string"
              ? parsed.freezeReserveBps
              : fallback.freezeReserveBps,
          bridgeReplayAttempted: Boolean(parsed.bridgeReplayAttempted),
          deploySmokeTargetUrl:
            typeof parsed.deploySmokeTargetUrl === "string" &&
            parsed.deploySmokeTargetUrl.trim().length > 0
              ? parsed.deploySmokeTargetUrl
              : fallback.deploySmokeTargetUrl,
          selectedContributorFixture:
            typeof parsed.selectedContributorFixture === "string" &&
            parsed.selectedContributorFixture.trim().length > 0
              ? parsed.selectedContributorFixture
              : fallback.selectedContributorFixture,
        };
        validateCoreBigIntFields(merged);
        BigInt(merged.chaosSeed);
        validatePilotBigIntFields(merged);
        validateFederationBigIntFields(merged.federationLegs);
        validateSolvencyBigIntFields(merged.solvencyAccounts);
        BigInt(merged.marketNcbUsdMicro);
        BigInt(merged.fuzzSeed);
        BigInt(merged.stressRedemptionWaveBps);
        BigInt(merged.stressIdrReserveMicro);
        BigInt(merged.clockMaxBackwardSkewSec);
        BigInt(merged.replicaSiteAReserveBps);
        BigInt(merged.replicaSiteBReserveBps);
        BigInt(merged.freezeReserveBps);
        return merged;
      }
    }

    const migrateEntries: ReadonlyArray<{
      key: string;
      version: number;
      run: (p: Record<string, unknown>) => PersistedOrionStateV18;
    }> = [
      { key: STORAGE_KEY_V17, version: 17, run: (p) => migrateV17ToV18({ ...createDefaultPersistedStateV17(), ...(p as Partial<PersistedOrionStateV17>), version: 17 }) },
      { key: STORAGE_KEY_V16, version: 16, run: (p) => migrateV16ToV18({ ...createDefaultPersistedStateV16(), ...(p as Partial<PersistedOrionStateV16>), version: 16 }) },
      { key: STORAGE_KEY_V15, version: 15, run: (p) => migrateV15ToV18({ ...createDefaultPersistedStateV15(), ...(p as Partial<PersistedOrionStateV15>), version: 15 }) },
      { key: STORAGE_KEY_V14, version: 14, run: (p) => migrateV14ToV18({ ...createDefaultPersistedStateV14(), ...(p as Partial<PersistedOrionStateV14>), version: 14 }) },
      { key: STORAGE_KEY_V13, version: 13, run: (p) => migrateV13ToV18({ ...createDefaultPersistedStateV13(), ...(p as Partial<PersistedOrionStateV13>), version: 13 }) },
      { key: STORAGE_KEY_V12, version: 12, run: (p) => migrateV12ToV18({ ...createDefaultPersistedStateV12(), ...(p as Partial<PersistedOrionStateV12>), version: 12 }) },
      { key: STORAGE_KEY_V11, version: 11, run: (p) => migrateV11ToV18({ ...createDefaultPersistedStateV11(), ...(p as Partial<PersistedOrionStateV11>), version: 11 }) },
      { key: STORAGE_KEY_V10, version: 10, run: (p) => migrateV10ToV18({ ...createDefaultPersistedStateV10(), ...(p as Partial<PersistedOrionStateV10>), version: 10 }) },
      { key: STORAGE_KEY_V9, version: 9, run: (p) => migrateV9ToV18({ ...createDefaultPersistedStateV9(), ...(p as Partial<PersistedOrionStateV9>), version: 9 }) },
      { key: STORAGE_KEY_V8, version: 8, run: (p) => migrateV8ToV18({ ...createDefaultPersistedStateV8(), ...(p as Partial<PersistedOrionStateV8>), version: 8 }) },
      { key: STORAGE_KEY_V7, version: 7, run: (p) => migrateV7ToV18({ ...createDefaultPersistedStateV7(), ...(p as Partial<PersistedOrionStateV7>), version: 7 }) },
      { key: STORAGE_KEY_V6, version: 6, run: (p) => migrateV6ToV18({ ...createDefaultPersistedStateV6(), ...(p as Partial<PersistedOrionStateV6>), version: 6 }) },
      { key: STORAGE_KEY_V5, version: 5, run: (p) => migrateV5ToV18({ ...createDefaultPersistedStateV5(), ...(p as Partial<PersistedOrionStateV5>), version: 5 }) },
      { key: STORAGE_KEY_V4, version: 4, run: (p) => migrateV4ToV18({ ...createDefaultPersistedStateV4(), ...(p as Partial<PersistedOrionStateV4>), version: 4 }) },
      { key: STORAGE_KEY_V3, version: 3, run: (p) => migrateV3ToV18({ ...createDefaultPersistedStateV3(), ...(p as Partial<PersistedOrionStateV3>), version: 3 }) },
      { key: STORAGE_KEY_V2, version: 2, run: (p) => migrateV2ToV18({ ...createDefaultPersistedStateV2(), ...(p as Partial<PersistedOrionStateV2>), version: 2 }) },
      { key: STORAGE_KEY_V1, version: 1, run: (p) => migrateV1ToV18({ ...createDefaultPersistedStateV1(), ...(p as Partial<PersistedOrionStateV1>), version: 1 }) },
    ];

    for (const entry of migrateEntries) {
      const raw = window.localStorage.getItem(entry.key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.version === entry.version) {
        const migrated = entry.run(parsed);
        window.localStorage.setItem(STORAGE_KEY_V18, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV18(state: PersistedOrionStateV18): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V18, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function loadPersistedStateV19(): PersistedOrionStateV19 {
  const fallback = createDefaultPersistedStateV19();
  try {
    const rawV19 = window.localStorage.getItem(STORAGE_KEY_V19);
    if (rawV19) {
      const parsed = JSON.parse(rawV19) as Partial<PersistedOrionStateV19>;
      if (parsed.version === 19) {
        const faultMode: SchemaDiffFaultMode =
          parsed.schemaDiffFaultMode === "REMOVE_REQUIRED" ||
          parsed.schemaDiffFaultMode === "LOOSEN_SIGNING" ||
          parsed.schemaDiffFaultMode === "TYPE_CHANGE" ||
          parsed.schemaDiffFaultMode === "ADDITIVE_OPTIONAL"
            ? parsed.schemaDiffFaultMode
            : "NONE";
        const merged: PersistedOrionStateV19 = {
          ...fallback,
          ...parsed,
          version: 19,
          pilotConfig: parsed.pilotConfig ?? fallback.pilotConfig,
          pilotState: parsed.pilotState ?? fallback.pilotState,
          federationLegs:
            Array.isArray(parsed.federationLegs) && parsed.federationLegs.length > 0
              ? parsed.federationLegs
              : fallback.federationLegs,
          solvencyAccounts:
            Array.isArray(parsed.solvencyAccounts) && parsed.solvencyAccounts.length > 0
              ? parsed.solvencyAccounts
              : fallback.solvencyAccounts,
          adoptionRegistry:
            Array.isArray(parsed.adoptionRegistry) && parsed.adoptionRegistry.length > 0
              ? parsed.adoptionRegistry
              : fallback.adoptionRegistry,
          conformancePassports:
            Array.isArray(parsed.conformancePassports) && parsed.conformancePassports.length > 0
              ? parsed.conformancePassports
              : fallback.conformancePassports,
          merchantCatalogItems:
            Array.isArray(parsed.merchantCatalogItems) && parsed.merchantCatalogItems.length > 0
              ? parsed.merchantCatalogItems
              : fallback.merchantCatalogItems,
          replayTranscript:
            Array.isArray(parsed.replayTranscript) && parsed.replayTranscript.length > 0
              ? parsed.replayTranscript
              : fallback.replayTranscript,
          schemaDiffFaultMode: faultMode,
          releaseNotesLang: parsed.releaseNotesLang === "ID" ? "ID" : "EN",
        };
        validateCoreBigIntFields(merged);
        BigInt(merged.chaosSeed);
        validatePilotBigIntFields(merged);
        validateFederationBigIntFields(merged.federationLegs);
        validateSolvencyBigIntFields(merged.solvencyAccounts);
        BigInt(merged.marketNcbUsdMicro);
        BigInt(merged.fuzzSeed);
        BigInt(merged.stressRedemptionWaveBps);
        BigInt(merged.stressIdrReserveMicro);
        BigInt(merged.clockMaxBackwardSkewSec);
        BigInt(merged.replicaSiteAReserveBps);
        BigInt(merged.replicaSiteBReserveBps);
        BigInt(merged.freezeReserveBps);
        return merged;
      }
    }

    const migrateEntries: ReadonlyArray<{
      key: string;
      version: number;
      run: (p: Record<string, unknown>) => PersistedOrionStateV19;
    }> = [
      { key: STORAGE_KEY_V18, version: 18, run: (p) => migrateV18ToV19({ ...createDefaultPersistedStateV18(), ...(p as Partial<PersistedOrionStateV18>), version: 18 }) },
      { key: STORAGE_KEY_V17, version: 17, run: (p) => migrateV17ToV19({ ...createDefaultPersistedStateV17(), ...(p as Partial<PersistedOrionStateV17>), version: 17 }) },
      { key: STORAGE_KEY_V16, version: 16, run: (p) => migrateV16ToV19({ ...createDefaultPersistedStateV16(), ...(p as Partial<PersistedOrionStateV16>), version: 16 }) },
      { key: STORAGE_KEY_V15, version: 15, run: (p) => migrateV15ToV19({ ...createDefaultPersistedStateV15(), ...(p as Partial<PersistedOrionStateV15>), version: 15 }) },
      { key: STORAGE_KEY_V14, version: 14, run: (p) => migrateV14ToV19({ ...createDefaultPersistedStateV14(), ...(p as Partial<PersistedOrionStateV14>), version: 14 }) },
      { key: STORAGE_KEY_V13, version: 13, run: (p) => migrateV13ToV19({ ...createDefaultPersistedStateV13(), ...(p as Partial<PersistedOrionStateV13>), version: 13 }) },
      { key: STORAGE_KEY_V12, version: 12, run: (p) => migrateV12ToV19({ ...createDefaultPersistedStateV12(), ...(p as Partial<PersistedOrionStateV12>), version: 12 }) },
      { key: STORAGE_KEY_V11, version: 11, run: (p) => migrateV11ToV19({ ...createDefaultPersistedStateV11(), ...(p as Partial<PersistedOrionStateV11>), version: 11 }) },
      { key: STORAGE_KEY_V10, version: 10, run: (p) => migrateV10ToV19({ ...createDefaultPersistedStateV10(), ...(p as Partial<PersistedOrionStateV10>), version: 10 }) },
      { key: STORAGE_KEY_V9, version: 9, run: (p) => migrateV9ToV19({ ...createDefaultPersistedStateV9(), ...(p as Partial<PersistedOrionStateV9>), version: 9 }) },
      { key: STORAGE_KEY_V8, version: 8, run: (p) => migrateV8ToV19({ ...createDefaultPersistedStateV8(), ...(p as Partial<PersistedOrionStateV8>), version: 8 }) },
      { key: STORAGE_KEY_V7, version: 7, run: (p) => migrateV7ToV19({ ...createDefaultPersistedStateV7(), ...(p as Partial<PersistedOrionStateV7>), version: 7 }) },
      { key: STORAGE_KEY_V6, version: 6, run: (p) => migrateV6ToV19({ ...createDefaultPersistedStateV6(), ...(p as Partial<PersistedOrionStateV6>), version: 6 }) },
      { key: STORAGE_KEY_V5, version: 5, run: (p) => migrateV5ToV19({ ...createDefaultPersistedStateV5(), ...(p as Partial<PersistedOrionStateV5>), version: 5 }) },
      { key: STORAGE_KEY_V4, version: 4, run: (p) => migrateV4ToV19({ ...createDefaultPersistedStateV4(), ...(p as Partial<PersistedOrionStateV4>), version: 4 }) },
      { key: STORAGE_KEY_V3, version: 3, run: (p) => migrateV3ToV19({ ...createDefaultPersistedStateV3(), ...(p as Partial<PersistedOrionStateV3>), version: 3 }) },
      { key: STORAGE_KEY_V2, version: 2, run: (p) => migrateV2ToV19({ ...createDefaultPersistedStateV2(), ...(p as Partial<PersistedOrionStateV2>), version: 2 }) },
      { key: STORAGE_KEY_V1, version: 1, run: (p) => migrateV1ToV19({ ...createDefaultPersistedStateV1(), ...(p as Partial<PersistedOrionStateV1>), version: 1 }) },
    ];

    for (const entry of migrateEntries) {
      const raw = window.localStorage.getItem(entry.key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.version === entry.version) {
        const migrated = entry.run(parsed);
        window.localStorage.setItem(STORAGE_KEY_V19, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV19(state: PersistedOrionStateV19): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V19, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function loadPersistedStateV20(): PersistedOrionStateV20 {
  const fallback = createDefaultPersistedStateV20();
  try {
    const rawV20 = window.localStorage.getItem(STORAGE_KEY_V20);
    if (rawV20) {
      const parsed = JSON.parse(rawV20) as Partial<PersistedOrionStateV20>;
      if (parsed.version === 20) {
        const preset: SupplyChainPreset =
          parsed.supplyChainPreset === "INSECURE_HTTP" ||
          parsed.supplyChainPreset === "WILDCARD_RANGE" ||
          parsed.supplyChainPreset === "LEAKED_KEY_BUNDLE"
            ? parsed.supplyChainPreset
            : "WORKSPACE_CLEAN";
        const merged: PersistedOrionStateV20 = {
          ...fallback,
          ...parsed,
          version: 20,
          pilotConfig: parsed.pilotConfig ?? fallback.pilotConfig,
          pilotState: parsed.pilotState ?? fallback.pilotState,
          federationLegs:
            Array.isArray(parsed.federationLegs) && parsed.federationLegs.length > 0
              ? parsed.federationLegs
              : fallback.federationLegs,
          solvencyAccounts:
            Array.isArray(parsed.solvencyAccounts) && parsed.solvencyAccounts.length > 0
              ? parsed.solvencyAccounts
              : fallback.solvencyAccounts,
          adoptionRegistry:
            Array.isArray(parsed.adoptionRegistry) && parsed.adoptionRegistry.length > 0
              ? parsed.adoptionRegistry
              : fallback.adoptionRegistry,
          conformancePassports:
            Array.isArray(parsed.conformancePassports) && parsed.conformancePassports.length > 0
              ? parsed.conformancePassports
              : fallback.conformancePassports,
          merchantCatalogItems:
            Array.isArray(parsed.merchantCatalogItems) && parsed.merchantCatalogItems.length > 0
              ? parsed.merchantCatalogItems
              : fallback.merchantCatalogItems,
          replayTranscript:
            Array.isArray(parsed.replayTranscript) && parsed.replayTranscript.length > 0
              ? parsed.replayTranscript
              : fallback.replayTranscript,
          supplyChainPreset: preset,
          catalogIndexQuery:
            typeof parsed.catalogIndexQuery === "string"
              ? parsed.catalogIndexQuery
              : "",
        };
        validateCoreBigIntFields(merged);
        BigInt(merged.chaosSeed);
        validatePilotBigIntFields(merged);
        validateFederationBigIntFields(merged.federationLegs);
        validateSolvencyBigIntFields(merged.solvencyAccounts);
        BigInt(merged.marketNcbUsdMicro);
        BigInt(merged.fuzzSeed);
        BigInt(merged.stressRedemptionWaveBps);
        BigInt(merged.stressIdrReserveMicro);
        BigInt(merged.clockMaxBackwardSkewSec);
        BigInt(merged.replicaSiteAReserveBps);
        BigInt(merged.replicaSiteBReserveBps);
        BigInt(merged.freezeReserveBps);
        return merged;
      }
    }

    const migrateEntries: ReadonlyArray<{
      key: string;
      version: number;
      run: (p: Record<string, unknown>) => PersistedOrionStateV20;
    }> = [
      { key: STORAGE_KEY_V19, version: 19, run: (p) => migrateV19ToV20({ ...createDefaultPersistedStateV19(), ...(p as Partial<PersistedOrionStateV19>), version: 19 }) },
      { key: STORAGE_KEY_V18, version: 18, run: (p) => migrateV18ToV20({ ...createDefaultPersistedStateV18(), ...(p as Partial<PersistedOrionStateV18>), version: 18 }) },
      { key: STORAGE_KEY_V17, version: 17, run: (p) => migrateV17ToV20({ ...createDefaultPersistedStateV17(), ...(p as Partial<PersistedOrionStateV17>), version: 17 }) },
      { key: STORAGE_KEY_V16, version: 16, run: (p) => migrateV16ToV20({ ...createDefaultPersistedStateV16(), ...(p as Partial<PersistedOrionStateV16>), version: 16 }) },
      { key: STORAGE_KEY_V15, version: 15, run: (p) => migrateV15ToV20({ ...createDefaultPersistedStateV15(), ...(p as Partial<PersistedOrionStateV15>), version: 15 }) },
      { key: STORAGE_KEY_V14, version: 14, run: (p) => migrateV14ToV20({ ...createDefaultPersistedStateV14(), ...(p as Partial<PersistedOrionStateV14>), version: 14 }) },
      { key: STORAGE_KEY_V13, version: 13, run: (p) => migrateV13ToV20({ ...createDefaultPersistedStateV13(), ...(p as Partial<PersistedOrionStateV13>), version: 13 }) },
      { key: STORAGE_KEY_V12, version: 12, run: (p) => migrateV12ToV20({ ...createDefaultPersistedStateV12(), ...(p as Partial<PersistedOrionStateV12>), version: 12 }) },
      { key: STORAGE_KEY_V11, version: 11, run: (p) => migrateV11ToV20({ ...createDefaultPersistedStateV11(), ...(p as Partial<PersistedOrionStateV11>), version: 11 }) },
      { key: STORAGE_KEY_V10, version: 10, run: (p) => migrateV10ToV20({ ...createDefaultPersistedStateV10(), ...(p as Partial<PersistedOrionStateV10>), version: 10 }) },
      { key: STORAGE_KEY_V9, version: 9, run: (p) => migrateV9ToV20({ ...createDefaultPersistedStateV9(), ...(p as Partial<PersistedOrionStateV9>), version: 9 }) },
      { key: STORAGE_KEY_V8, version: 8, run: (p) => migrateV8ToV20({ ...createDefaultPersistedStateV8(), ...(p as Partial<PersistedOrionStateV8>), version: 8 }) },
      { key: STORAGE_KEY_V7, version: 7, run: (p) => migrateV7ToV20({ ...createDefaultPersistedStateV7(), ...(p as Partial<PersistedOrionStateV7>), version: 7 }) },
      { key: STORAGE_KEY_V6, version: 6, run: (p) => migrateV6ToV20({ ...createDefaultPersistedStateV6(), ...(p as Partial<PersistedOrionStateV6>), version: 6 }) },
      { key: STORAGE_KEY_V5, version: 5, run: (p) => migrateV5ToV20({ ...createDefaultPersistedStateV5(), ...(p as Partial<PersistedOrionStateV5>), version: 5 }) },
      { key: STORAGE_KEY_V4, version: 4, run: (p) => migrateV4ToV20({ ...createDefaultPersistedStateV4(), ...(p as Partial<PersistedOrionStateV4>), version: 4 }) },
      { key: STORAGE_KEY_V3, version: 3, run: (p) => migrateV3ToV20({ ...createDefaultPersistedStateV3(), ...(p as Partial<PersistedOrionStateV3>), version: 3 }) },
      { key: STORAGE_KEY_V2, version: 2, run: (p) => migrateV2ToV20({ ...createDefaultPersistedStateV2(), ...(p as Partial<PersistedOrionStateV2>), version: 2 }) },
      { key: STORAGE_KEY_V1, version: 1, run: (p) => migrateV1ToV20({ ...createDefaultPersistedStateV1(), ...(p as Partial<PersistedOrionStateV1>), version: 1 }) },
    ];

    for (const entry of migrateEntries) {
      const raw = window.localStorage.getItem(entry.key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.version === entry.version) {
        const migrated = entry.run(parsed);
        window.localStorage.setItem(STORAGE_KEY_V20, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV20(state: PersistedOrionStateV20): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V20, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}
