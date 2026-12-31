/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V5.0 Zero-Downtime Shadow Migration Gateway.
 * Mirrors legacy exchange deposit handlers, wallets, and merchant checkout APIs
 * into orion-parity-core in strictly read-only shadow mode before strict cutover.
 *
 * Produces deterministic parity verdicts:
 *   - SHADOW_EXACT_MATCH
 *   - SHADOW_TAINT_DOWNGRADE
 *   - SHADOW_RESERVE_HOLD
 *   - SHADOW_RAIL_SEPARATION_ALERT
 *
 * Guarantees:
 *   - Zero mutation of upstream order books or caller fixture objects
 *   - Pure BigInt arithmetic (zero IEEE-754 floating-point math)
 *   - AI_DIRECT_SIGNING = false and EXECUTION_MODE = "SIMULATION / SANDBOX"
 */

import {
  AI_DIRECT_SIGNING,
  BPS_DENOMINATOR,
  canonicalJsonStringify,
  computeIdrMicroFromUsdMicro,
  computeUsdMicroFromMicroPi,
  DEFAULT_USD_IDR_RATE,
  type DiodeState,
  EXECUTION_MODE,
  MIN_RESERVE_BPS,
  PEG_USD_MICRO,
  type ProvenanceClass,
  sha256Hex,
} from "../../shared/src/index.ts";
import {
  type JurisdictionCode,
  type JurisdictionRouteFormat,
  routeJurisdictionSettlement,
} from "../../jurisdiction-router/src/index.ts";

export type ShadowParityDiffCode =
  | "SHADOW_EXACT_MATCH"
  | "SHADOW_TAINT_DOWNGRADE"
  | "SHADOW_RESERVE_HOLD"
  | "SHADOW_RAIL_SEPARATION_ALERT";

export type LegacyEventKind =
  | "EXCHANGE_DEPOSIT"
  | "WALLET_TRANSFER"
  | "MERCHANT_CHECKOUT";

export interface LegacyShadowEvent {
  readonly eventId: string;
  readonly kind: LegacyEventKind;
  readonly legacyReportedClass: ProvenanceClass;
  readonly legacyAllowsFiatPayout: boolean;
  readonly externalExchangeHop: boolean;
  readonly mixedNcbDustMicroPi: bigint;
  readonly amountMicroPi: bigint;
  readonly verifiedReservesUsdMicro: bigint;
  readonly requiredCbLiabilitiesUsdMicro: bigint;
  readonly targetRail: JurisdictionRouteFormat;
  readonly jurisdiction: JurisdictionCode;
  readonly railSeparated: boolean;
  readonly cryptoValuationConflatedWithFiat?: boolean;
}

export interface ShadowParityRecord {
  readonly eventId: string;
  readonly kind: LegacyEventKind;
  readonly targetRail: JurisdictionRouteFormat;
  readonly jurisdiction: JurisdictionCode;
  readonly currencyDisplay: "USD" | "IDR";
  readonly legacyClass: ProvenanceClass;
  readonly orionClass: ProvenanceClass;
  readonly orionDiodeState: DiodeState;
  readonly legacyAllowsFiatPayout: boolean;
  readonly orionAllowsFiatPayout: boolean;
  readonly reserveCoverageBps: string;
  readonly amountMicroPi: string;
  readonly valuationUsdMicro: string;
  readonly valuationIdrMicro: string;
  readonly diffCode: ShadowParityDiffCode;
  readonly reason: string;
  readonly routerErrorCode: string | null;
  readonly recordDigestSha256: string;
}

export interface ShadowReplayReportV5 {
  readonly schema: "op-shadow-replay/5.0";
  readonly mode: "SIMULATION / SANDBOX";
  readonly shadowReadOnly: true;
  readonly aiDirectSigning: false;
  readonly upstreamMutated: false;
  readonly inputFixtureDigestBefore: string;
  readonly inputFixtureDigestAfter: string;
  readonly inputImmutabilityVerified: boolean;
  readonly totalEvents: number;
  readonly exactMatches: number;
  readonly taintDowngrades: number;
  readonly reserveHolds: number;
  readonly railSeparationAlerts: number;
  readonly records: ReadonlyArray<ShadowParityRecord>;
  readonly contentDigestSha256: string;
}

export function createSampleLegacyShadowEvents(): ReadonlyArray<LegacyShadowEvent> {
  return [
    {
      eventId: "LEG-SHD-01",
      kind: "MERCHANT_CHECKOUT",
      legacyReportedClass: "CB",
      legacyAllowsFiatPayout: true,
      externalExchangeHop: false,
      mixedNcbDustMicroPi: 0n,
      amountMicroPi: 1_000_000n,
      verifiedReservesUsdMicro: 340_000_000_000n,
      requiredCbLiabilitiesUsdMicro: 314_159_000_000n,
      targetRail: "QRIS_SANDBOX",
      jurisdiction: "ID_DOMESTIC",
      railSeparated: true,
    },
    {
      eventId: "LEG-SHD-02",
      kind: "EXCHANGE_DEPOSIT",
      legacyReportedClass: "CB",
      legacyAllowsFiatPayout: true,
      externalExchangeHop: true,
      mixedNcbDustMicroPi: 1n,
      amountMicroPi: 500_000n,
      verifiedReservesUsdMicro: 340_000_000_000n,
      requiredCbLiabilitiesUsdMicro: 314_159_000_000n,
      targetRail: "ISO20022_PACS_008",
      jurisdiction: "GLOBAL_ISO",
      railSeparated: true,
    },
    {
      eventId: "LEG-SHD-03",
      kind: "WALLET_TRANSFER",
      legacyReportedClass: "CB",
      legacyAllowsFiatPayout: true,
      externalExchangeHop: false,
      mixedNcbDustMicroPi: 0n,
      amountMicroPi: 750_000n,
      verifiedReservesUsdMicro: 99_990_000_000n,
      requiredCbLiabilitiesUsdMicro: 100_000_000_000n,
      targetRail: "ISO20022_CAMT_054",
      jurisdiction: "SG_CUSTODY",
      railSeparated: true,
    },
    {
      eventId: "LEG-SHD-04",
      kind: "MERCHANT_CHECKOUT",
      legacyReportedClass: "CB",
      legacyAllowsFiatPayout: true,
      externalExchangeHop: false,
      mixedNcbDustMicroPi: 0n,
      amountMicroPi: 250_000n,
      verifiedReservesUsdMicro: 340_000_000_000n,
      requiredCbLiabilitiesUsdMicro: 314_159_000_000n,
      targetRail: "BI_FAST_SANDBOX",
      jurisdiction: "ID_DOMESTIC",
      railSeparated: false,
      cryptoValuationConflatedWithFiat: true,
    },
  ];
}

/**
 * Mirrors legacy traffic through ORION-PARITY provenance, reserve, and rail-separation
 * checks without mutating source events or upstream balances.
 */
export function replayShadowTraffic(
  events: ReadonlyArray<LegacyShadowEvent>,
  options?: {
    readonly epoch?: number;
    readonly timestampIso?: string;
    readonly pegUsdMicro?: bigint;
    readonly fxUsdIdr?: bigint;
  }
): ShadowReplayReportV5 {
  const epoch = options?.epoch ?? 5;
  const timestampIso = options?.timestampIso ?? "2026-12-31T02:50:00.000Z";
  const pegUsdMicro = options?.pegUsdMicro ?? PEG_USD_MICRO;
  const fxUsdIdr = options?.fxUsdIdr ?? DEFAULT_USD_IDR_RATE;

  const inputFixtureDigestBefore = sha256Hex(canonicalJsonStringify(events));
  const records: ShadowParityRecord[] = [];

  let exactMatches = 0;
  let taintDowngrades = 0;
  let reserveHolds = 0;
  let railSeparationAlerts = 0;

  for (const ev of events) {
    const usdMicro = computeUsdMicroFromMicroPi(ev.amountMicroPi, pegUsdMicro);
    const idrMicro = computeIdrMicroFromUsdMicro(usdMicro, fxUsdIdr);

    const coverageBps =
      ev.requiredCbLiabilitiesUsdMicro === 0n
        ? MIN_RESERVE_BPS
        : (ev.verifiedReservesUsdMicro * BPS_DENOMINATOR) /
          ev.requiredCbLiabilitiesUsdMicro;

    const reserveOpen = coverageBps < MIN_RESERVE_BPS;
    const isTainted =
      ev.legacyReportedClass === "NCB" ||
      ev.externalExchangeHop ||
      ev.mixedNcbDustMicroPi >= 1n;
    const orionClass: ProvenanceClass = isTainted ? "NCB" : "CB";
    const orionDiodeState: DiodeState = isTainted
      ? "TAINTED_EXCHANGE"
      : "LOCKED_INTERNAL";

    const routed = routeJurisdictionSettlement({
      batchId: `SHD-${ev.eventId}`,
      epoch,
      timestampIso,
      jurisdiction: ev.jurisdiction,
      routeFormat: ev.targetRail,
      provenanceClass: orionClass,
      diodeState: orionDiodeState,
      amountMicroPi: ev.amountMicroPi,
      pegUsdMicro,
      fxUsdIdr,
      reserveCoverageBps: coverageBps,
      circuitBreakerState: reserveOpen ? "CIRCUIT_BREAKER_OPEN" : "CLOSED",
      zkLineageRoot: sha256Hex(`SHADOW-ROOT|${ev.eventId}`),
      debtorRef: "LEGACY-MIRROR-SRC",
      creditorRef: "LEGACY-MIRROR-DST",
      railSeparated: ev.railSeparated,
      cryptoValuationConflatedWithFiat: ev.cryptoValuationConflatedWithFiat,
    });

    const railAlert =
      !ev.railSeparated ||
      ev.cryptoValuationConflatedWithFiat === true ||
      routed.error?.code === "ERR_JURISDICTION_RAIL_MIX";

    const orionAllowsFiatPayout =
      !railAlert && !reserveOpen && orionClass === "CB";

    let diffCode: ShadowParityDiffCode = "SHADOW_EXACT_MATCH";
    let reason = "Legacy classification, reserve gate, and rail separation match ORION-PARITY.";

    if (railAlert) {
      diffCode = "SHADOW_RAIL_SEPARATION_ALERT";
      reason =
        "Legacy payload conflated crypto valuation with domestic/cross-border fiat instructions (ERR_JURISDICTION_RAIL_MIX).";
      railSeparationAlerts += 1;
    } else if (reserveOpen && ev.legacyAllowsFiatPayout) {
      diffCode = "SHADOW_RESERVE_HOLD";
      reason = `Reserve coverage (${coverageBps.toString(10)} bps) below MIN_RESERVE_BPS (${MIN_RESERVE_BPS.toString(10)} bps); fiat payout held.`;
      reserveHolds += 1;
    } else if (ev.legacyReportedClass === "CB" && orionClass === "NCB") {
      diffCode = "SHADOW_TAINT_DOWNGRADE";
      reason =
        "External exchange hop or mixed NCB dust (>= 1n μPI) downgraded CB to NCB (TAINTED_EXCHANGE).";
      taintDowngrades += 1;
    } else {
      exactMatches += 1;
    }

    const currencyDisplay: "USD" | "IDR" =
      ev.jurisdiction === "ID_DOMESTIC" ||
      ev.targetRail === "BI_FAST_SANDBOX" ||
      ev.targetRail === "QRIS_SANDBOX"
        ? "IDR"
        : "USD";

    const recBody = {
      eventId: ev.eventId,
      kind: ev.kind,
      targetRail: ev.targetRail,
      jurisdiction: ev.jurisdiction,
      currencyDisplay,
      legacyClass: ev.legacyReportedClass,
      orionClass,
      orionDiodeState,
      legacyAllowsFiatPayout: ev.legacyAllowsFiatPayout,
      orionAllowsFiatPayout,
      reserveCoverageBps: coverageBps.toString(10),
      amountMicroPi: ev.amountMicroPi.toString(10),
      valuationUsdMicro: usdMicro.toString(10),
      valuationIdrMicro: idrMicro.toString(10),
      diffCode,
      reason,
      routerErrorCode: routed.ok ? null : (routed.error?.code ?? "ROUTE_REJECTED"),
    };

    records.push({
      ...recBody,
      recordDigestSha256: sha256Hex(canonicalJsonStringify(recBody)),
    });
  }

  const inputFixtureDigestAfter = sha256Hex(canonicalJsonStringify(events));
  const inputImmutabilityVerified =
    inputFixtureDigestBefore === inputFixtureDigestAfter;

  const body = {
    schema: "op-shadow-replay/5.0" as const,
    mode: EXECUTION_MODE,
    shadowReadOnly: true as const,
    aiDirectSigning: AI_DIRECT_SIGNING,
    upstreamMutated: false as const,
    inputFixtureDigestBefore,
    inputFixtureDigestAfter,
    inputImmutabilityVerified,
    totalEvents: records.length,
    exactMatches,
    taintDowngrades,
    reserveHolds,
    railSeparationAlerts,
    records,
  };

  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}
