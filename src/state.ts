/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * Versioned localStorage persistence (orion-parity-state-v1).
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

export interface StoredLineageEvent {
  readonly eventId: string;
  readonly originClass: ProvenanceClass;
  readonly amountMicroPi: string;
  readonly epoch: number;
  readonly channelTag: string;
  /** Salted opaque alias used solely to reproduce deterministic sandbox commitments. */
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

const DEFAULT_RESERVES_USD_MICRO = 3_455_749_000_000n; // ~US$3,455,749.00 (110.00% of 10 PI)
const DEFAULT_LIABILITIES_USD_MICRO = 3_141_590_000_000n; // 10 CB PI @ US$314,159

export function createDefaultPersistedState(): PersistedOrionStateV1 {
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

export function hydrateDiodeToken(
  stored: PersistedOrionStateV1["diodeToken"]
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
): PersistedOrionStateV1["diodeToken"] {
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

export function loadPersistedState(): PersistedOrionStateV1 {
  const fallback = createDefaultPersistedState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedOrionStateV1>;
    if (parsed.version !== 1 || typeof parsed !== "object" || parsed === null) {
      return fallback;
    }
    // Validate BigInt string fields parse cleanly before hydrating
    BigInt(parsed.pegUsdMicro ?? fallback.pegUsdMicro);
    BigInt(parsed.fxUsdIdr ?? fallback.fxUsdIdr);
    BigInt(parsed.activeAmountMicroPi ?? fallback.activeAmountMicroPi);
    BigInt(parsed.verifiedReservesUsdMicro ?? fallback.verifiedReservesUsdMicro);
    BigInt(
      parsed.circulatingCbLiabilitiesUsdMicro ??
        fallback.circulatingCbLiabilitiesUsdMicro
    );
    return {
      ...fallback,
      ...parsed,
      version: 1,
    };
  } catch {
    return fallback;
  }
}

export function savePersistedState(state: PersistedOrionStateV1): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}
