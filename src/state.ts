/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * Versioned localStorage persistence for V2.0 (orion-parity-state-v2) with lossless
 * automatic migration from V1.0 (orion-parity-state-v1) and one-click V1 rollback snapshot export.
 * All BigInt monetary, FX, and reserve fields are strictly serialized as base-10 decimal strings.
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

export const STORAGE_KEY_V1 = STORAGE_KEY; // "orion-parity-state-v1"
export const STORAGE_KEY_V2 = "orion-parity-state-v2" as const;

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

const DEFAULT_RESERVES_USD_MICRO = 3_455_749_000_000n;
const DEFAULT_LIABILITIES_USD_MICRO = 3_141_590_000_000n;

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
  const v1 = createDefaultPersistedStateV1();
  return {
    ...v1,
    version: 2,
    migratedFromV1: false,
    chaosSeed: "20261231",
    lastV1SnapshotJson: null,
  };
}

/**
 * Pure, testable migration function converting any valid V1.0 state snapshot
 * losslessly to V2.0 while preserving every BigInt decimal string field.
 */
export function migrateV1ToV2(
  v1: PersistedOrionStateV1
): PersistedOrionStateV2 {
  // Validate all BigInt string fields parse cleanly during migration
  BigInt(v1.pegUsdMicro);
  BigInt(v1.fxUsdIdr);
  BigInt(v1.activeAmountMicroPi);
  BigInt(v1.verifiedReservesUsdMicro);
  BigInt(v1.circulatingCbLiabilitiesUsdMicro);
  BigInt(v1.diodeToken.amountMicroPi);
  for (const ev of v1.lineageEvents) {
    BigInt(ev.amountMicroPi);
  }
  for (const entry of v1.ledger.entries) {
    BigInt(entry.totalDebitsMicroPi);
    BigInt(entry.totalCreditsMicroPi);
    for (const line of entry.lines) {
      BigInt(line.amountMicroPi);
    }
  }

  return {
    ...v1,
    version: 2,
    migratedFromV1: true,
    chaosSeed: "20261231",
    lastV1SnapshotJson: JSON.stringify(v1, null, 2),
  };
}

/**
 * Extracts a clean V1.0 rollback snapshot from the current V2.0 state.
 */
export function exportV1RollbackSnapshot(
  v2: PersistedOrionStateV2
): PersistedOrionStateV1 {
  return {
    version: 1,
    epoch: v2.epoch,
    language: v2.language,
    currency: v2.currency,
    auditorMode: v2.auditorMode,
    activeTab: v2.activeTab > 5 ? 0 : v2.activeTab,
    pegUsdMicro: v2.pegUsdMicro,
    fxUsdIdr: v2.fxUsdIdr,
    activeAmountMicroPi: v2.activeAmountMicroPi,
    lineageEvents: v2.lineageEvents,
    diodeToken: v2.diodeToken,
    ledger: v2.ledger,
    verifiedReservesUsdMicro: v2.verifiedReservesUsdMicro,
    circulatingCbLiabilitiesUsdMicro: v2.circulatingCbLiabilitiesUsdMicro,
    selectedRail: v2.selectedRail,
    approvedSignerIds: v2.approvedSignerIds,
  };
}

export function hydrateDiodeToken(
  stored: PersistedOrionStateV2["diodeToken"]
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
): PersistedOrionStateV2["diodeToken"] {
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

export function loadPersistedStateV2(): PersistedOrionStateV2 {
  const fallback = createDefaultPersistedStateV2();
  try {
    const rawV2 = window.localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsedV2 = JSON.parse(rawV2) as Partial<PersistedOrionStateV2>;
      if (parsedV2.version === 2) {
        BigInt(parsedV2.pegUsdMicro ?? fallback.pegUsdMicro);
        BigInt(parsedV2.fxUsdIdr ?? fallback.fxUsdIdr);
        BigInt(parsedV2.activeAmountMicroPi ?? fallback.activeAmountMicroPi);
        BigInt(parsedV2.verifiedReservesUsdMicro ?? fallback.verifiedReservesUsdMicro);
        BigInt(
          parsedV2.circulatingCbLiabilitiesUsdMicro ??
            fallback.circulatingCbLiabilitiesUsdMicro
        );
        BigInt(parsedV2.chaosSeed ?? fallback.chaosSeed);
        return {
          ...fallback,
          ...parsedV2,
          version: 2,
        };
      }
    }

    // Attempt lossless automatic migration from orion-parity-state-v1
    const rawV1 = window.localStorage.getItem(STORAGE_KEY_V1);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1) as Partial<PersistedOrionStateV1>;
      if (parsedV1.version === 1) {
        const completeV1: PersistedOrionStateV1 = {
          ...createDefaultPersistedStateV1(),
          ...parsedV1,
          version: 1,
        };
        const migrated = migrateV1ToV2(completeV1);
        window.localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(migrated));
        return migrated;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function savePersistedStateV2(state: PersistedOrionStateV2): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}
