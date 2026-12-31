/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * Versioned localStorage persistence for V3.0 (orion-parity-state-v3) with lossless
 * automatic migration from V2.0 (orion-parity-state-v2) and direct V1.0 fallback
 * (orion-parity-state-v1), plus rollback JSON export for prior snapshots.
 */

import {
  type CurrencyDisplay,
  DEFAULT_USD_IDR_RATE,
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

export const STORAGE_KEY_V1 = STORAGE_KEY; // "orion-parity-state-v1"
export const STORAGE_KEY_V2 = "orion-parity-state-v2" as const;
export const STORAGE_KEY_V3 = "orion-parity-state-v3" as const;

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

export function exportV1RollbackSnapshot(
  state: PersistedOrionStateV2 | PersistedOrionStateV3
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
  state: PersistedOrionStateV3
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
        BigInt(merged.pilotConfig.perTxCapMicroPi);
        BigInt(merged.pilotConfig.dailyCapMicroPi);
        BigInt(merged.pilotConfig.epochGlobalCapMicroPi);
        BigInt(merged.pilotState.merchantDailyUsedMicroPi);
        BigInt(merged.pilotState.epochGlobalUsedMicroPi);
        return merged;
      }
    }

    // Attempt lossless migration from v2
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

    // Attempt direct lossless migration from v1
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
