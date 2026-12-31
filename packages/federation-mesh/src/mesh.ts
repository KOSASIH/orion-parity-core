/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V4.0 Federated Cross-Venue Clearing Mesh.
 * Bilateral & multilateral BigInt netting engine across simulated venues:
 *   - Internal Merchant Clearing
 *   - Custodian Vault
 *   - External Exchange A
 *   - External Exchange B
 *
 * Enforces:
 *   - Strict book isolation (CB and NCB never merge across venues)
 *   - Irreversible cross-venue TAINTED_EXCHANGE propagation (even 1n μPI through an external exchange taints outbound relays permanently)
 *   - Zero-discrepancy multilateral conservation (sum(net CB) === 0n, sum(net NCB) === 0n)
 *   - Deterministic fork detection (ERR_FEDERATION_FORK_DETECTED) on conflicting epoch checkpoint roots
 *   - Zero IEEE-754 floating-point math
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  type DiodeState,
  EXECUTION_MODE,
  type ProvenanceClass,
  sha256Hex,
  type StructuredError,
} from "../../shared/src/index.ts";

export const ERR_FEDERATION_FORK_DETECTED = "ERR_FEDERATION_FORK_DETECTED" as const;
export const ERR_FEDERATION_TAINT_STRIPPED = "ERR_FEDERATION_TAINT_STRIPPED" as const;
export const ERR_FEDERATION_UNKNOWN_VENUE = "ERR_FEDERATION_UNKNOWN_VENUE" as const;

export type VenueKind =
  | "INTERNAL_CLEARING"
  | "CUSTODIAN_VAULT"
  | "EXTERNAL_EXCHANGE";

export interface FederationVenue {
  readonly venueId: string;
  readonly name: string;
  readonly kind: VenueKind;
  readonly jurisdiction: string;
}

export interface FederationTransferLeg {
  readonly legId: string;
  readonly fromVenueId: string;
  readonly toVenueId: string;
  readonly originClass: ProvenanceClass;
  readonly originDiodeState: DiodeState;
  readonly amountMicroPi: bigint;
  /** Optional NCB dust mixed into this leg (>= 1n micro-PI taints the entire leg). */
  readonly ncbMixedDustMicroPi?: bigint;
  /** Previous relay diodeState when forwarding across multiple hops. */
  readonly priorRelayState?: DiodeState;
}

export interface ResolvedFederationLeg {
  readonly legId: string;
  readonly fromVenueId: string;
  readonly toVenueId: string;
  readonly amountMicroPi: string;
  readonly resolvedClass: ProvenanceClass;
  readonly resolvedDiodeState: DiodeState;
  readonly taintedByExchangeHop: boolean;
  readonly taintedByMixedDust: boolean;
  readonly legDigestSha256: string;
}

export interface BilateralObligation {
  readonly book: ProvenanceClass;
  readonly debtorVenueId: string;
  readonly creditorVenueId: string;
  readonly netAmountMicroPi: string;
}

export interface VenueNetPosition {
  readonly venueId: string;
  readonly cbNetMicroPi: string;
  readonly ncbNetMicroPi: string;
  readonly inboundTaintedCount: number;
  readonly outboundTaintedCount: number;
}

export interface FederationEpochCheckpoint {
  readonly schema: "op-federation-checkpoint/4.0";
  readonly mode: "SIMULATION / SANDBOX";
  readonly aiDirectSigning: false;
  readonly epoch: number;
  readonly venues: ReadonlyArray<FederationVenue>;
  readonly resolvedLegs: ReadonlyArray<ResolvedFederationLeg>;
  readonly bilateralObligations: ReadonlyArray<BilateralObligation>;
  readonly venuePositions: ReadonlyArray<VenueNetPosition>;
  readonly cbNetSumMicroPi: string;
  readonly ncbNetSumMicroPi: string;
  readonly conservationExactZero: boolean;
  readonly stateRootSha256: string;
}

export interface FederationNettingResult {
  readonly ok: boolean;
  readonly checkpoint?: FederationEpochCheckpoint;
  readonly error?: StructuredError;
}

export const DEFAULT_FEDERATION_VENUES: ReadonlyArray<FederationVenue> = [
  {
    venueId: "VENUE-MERCHANT-HUB",
    name: "Internal Merchant Clearing",
    kind: "INTERNAL_CLEARING",
    jurisdiction: "ID-SANDBOX",
  },
  {
    venueId: "VENUE-CUSTODIAN-01",
    name: "Custodian Vault",
    kind: "CUSTODIAN_VAULT",
    jurisdiction: "SG-SANDBOX",
  },
  {
    venueId: "VENUE-CEX-A",
    name: "External Exchange A",
    kind: "EXTERNAL_EXCHANGE",
    jurisdiction: "GLOBAL-CEX",
  },
  {
    venueId: "VENUE-CEX-B",
    name: "External Exchange B",
    kind: "EXTERNAL_EXCHANGE",
    jurisdiction: "GLOBAL-CEX",
  },
];

export function createSampleFederationLegs(): ReadonlyArray<FederationTransferLeg> {
  return [
    {
      legId: "FED-LEG-01",
      fromVenueId: "VENUE-MERCHANT-HUB",
      toVenueId: "VENUE-CUSTODIAN-01",
      originClass: "CB",
      originDiodeState: "LOCKED_INTERNAL",
      amountMicroPi: 2_000_000n,
    },
    {
      legId: "FED-LEG-02",
      fromVenueId: "VENUE-CUSTODIAN-01",
      toVenueId: "VENUE-CEX-A",
      originClass: "CB",
      originDiodeState: "LOCKED_INTERNAL",
      amountMicroPi: 750_000n,
    },
    {
      legId: "FED-LEG-03",
      fromVenueId: "VENUE-CEX-A",
      toVenueId: "VENUE-CEX-B",
      originClass: "NCB",
      originDiodeState: "TAINTED_EXCHANGE",
      priorRelayState: "TAINTED_EXCHANGE",
      amountMicroPi: 500_000n,
    },
    {
      legId: "FED-LEG-04",
      fromVenueId: "VENUE-CEX-B",
      toVenueId: "VENUE-MERCHANT-HUB",
      originClass: "CB",
      originDiodeState: "LOCKED_INTERNAL",
      priorRelayState: "TAINTED_EXCHANGE",
      amountMicroPi: 250_000n,
      ncbMixedDustMicroPi: 1n,
    },
  ];
}

/**
 * Evaluates a cross-venue multilateral netting epoch across isolated CB and NCB books.
 * Also supports fork detection when a peer submits an incompatible prior checkpoint root.
 */
export function computeFederationNetting(input: {
  readonly epoch: number;
  readonly venues: ReadonlyArray<FederationVenue>;
  readonly legs: ReadonlyArray<FederationTransferLeg>;
  readonly peerCheckpointRoots?: Readonly<Record<string, string>>;
}): FederationNettingResult {
  const venueMap = new Map<string, FederationVenue>();
  for (const v of input.venues) {
    venueMap.set(v.venueId, v);
  }

  // Deterministic fork detection across peer checkpoint roots
  if (input.peerCheckpointRoots) {
    const roots = new Set<string>();
    for (const root of Object.values(input.peerCheckpointRoots)) {
      if (root) roots.add(root);
    }
    if (roots.size > 1) {
      return {
        ok: false,
        error: {
          code: ERR_FEDERATION_FORK_DETECTED,
          message: `Federation epoch checkpoint fork detected across peers: ${Array.from(roots).length} conflicting SHA-256 roots submitted.`,
          details: input.peerCheckpointRoots,
        },
      };
    }
  }

  // Per-venue isolated CB / NCB net balances (positive = net receivable, negative = net payable)
  const cbNet = new Map<string, bigint>();
  const ncbNet = new Map<string, bigint>();
  const inboundTainted = new Map<string, number>();
  const outboundTainted = new Map<string, number>();

  for (const v of input.venues) {
    cbNet.set(v.venueId, 0n);
    ncbNet.set(v.venueId, 0n);
    inboundTainted.set(v.venueId, 0);
    outboundTainted.set(v.venueId, 0);
  }

  // Track bilateral gross flows separately per book
  const bilateralMap = new Map<string, bigint>();
  const resolvedLegs: ResolvedFederationLeg[] = [];

  for (const leg of input.legs) {
    const fromVenue = venueMap.get(leg.fromVenueId);
    const toVenue = venueMap.get(leg.toVenueId);
    if (!fromVenue || !toVenue) {
      return {
        ok: false,
        error: {
          code: ERR_FEDERATION_UNKNOWN_VENUE,
          message: `Transfer leg "${leg.legId}" references unknown venue (${leg.fromVenueId} -> ${leg.toVenueId}).`,
        },
      };
    }

    if (leg.amountMicroPi <= 0n) {
      return {
        ok: false,
        error: {
          code: "ERR_INVALID_AMOUNT",
          message: `Transfer leg "${leg.legId}" amountMicroPi must be strictly positive.`,
        },
      };
    }

    const dust = leg.ncbMixedDustMicroPi ?? 0n;
    const taintedByMixedDust = dust >= 1n;
    const taintedByExchangeHop =
      fromVenue.kind === "EXTERNAL_EXCHANGE" ||
      toVenue.kind === "EXTERNAL_EXCHANGE" ||
      leg.priorRelayState === "TAINTED_EXCHANGE" ||
      leg.originDiodeState === "TAINTED_EXCHANGE" ||
      leg.originClass === "NCB";

    const isTainted = taintedByExchangeHop || taintedByMixedDust;
    const resolvedClass: ProvenanceClass = isTainted ? "NCB" : "CB";
    const resolvedDiodeState: DiodeState = isTainted
      ? "TAINTED_EXCHANGE"
      : "LOCKED_INTERNAL";

    const legBody = {
      legId: leg.legId,
      fromVenueId: leg.fromVenueId,
      toVenueId: leg.toVenueId,
      amountMicroPi: leg.amountMicroPi.toString(10),
      resolvedClass,
      resolvedDiodeState,
      taintedByExchangeHop,
      taintedByMixedDust,
    };
    resolvedLegs.push({
      ...legBody,
      legDigestSha256: sha256Hex(canonicalJsonStringify(legBody)),
    });

    const bookMap = resolvedClass === "CB" ? cbNet : ncbNet;
    bookMap.set(leg.fromVenueId, (bookMap.get(leg.fromVenueId) ?? 0n) - leg.amountMicroPi);
    bookMap.set(leg.toVenueId, (bookMap.get(leg.toVenueId) ?? 0n) + leg.amountMicroPi);

    if (isTainted) {
      outboundTainted.set(
        leg.fromVenueId,
        (outboundTainted.get(leg.fromVenueId) ?? 0) + 1
      );
      inboundTainted.set(
        leg.toVenueId,
        (inboundTainted.get(leg.toVenueId) ?? 0) + 1
      );
    }

    // Canonical undirected bilateral pair key per book so A->B and B->A net cleanly
    const [a, b] =
      leg.fromVenueId < leg.toVenueId
        ? [leg.fromVenueId, leg.toVenueId]
        : [leg.toVenueId, leg.fromVenueId];
    const pairKey = `${resolvedClass}|${a}|${b}`;
    const signedDelta =
      leg.fromVenueId === a ? leg.amountMicroPi : -leg.amountMicroPi;
    bilateralMap.set(pairKey, (bilateralMap.get(pairKey) ?? 0n) + signedDelta);
  }

  const bilateralObligations: BilateralObligation[] = [];
  for (const [pairKey, netVal] of bilateralMap.entries()) {
    if (netVal === 0n) continue;
    const parts = pairKey.split("|");
    const book = (parts[0] ?? "CB") as ProvenanceClass;
    const vA = parts[1] ?? "";
    const vB = parts[2] ?? "";
    bilateralObligations.push({
      book,
      debtorVenueId: netVal > 0n ? vA : vB,
      creditorVenueId: netVal > 0n ? vB : vA,
      netAmountMicroPi: (netVal > 0n ? netVal : -netVal).toString(10),
    });
  }

  let cbSum = 0n;
  let ncbSum = 0n;
  const venuePositions: VenueNetPosition[] = input.venues.map((v) => {
    const cVal = cbNet.get(v.venueId) ?? 0n;
    const nVal = ncbNet.get(v.venueId) ?? 0n;
    cbSum += cVal;
    ncbSum += nVal;
    return {
      venueId: v.venueId,
      cbNetMicroPi: cVal.toString(10),
      ncbNetMicroPi: nVal.toString(10),
      inboundTaintedCount: inboundTainted.get(v.venueId) ?? 0,
      outboundTaintedCount: outboundTainted.get(v.venueId) ?? 0,
    };
  });

  const body = {
    schema: "op-federation-checkpoint/4.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    epoch: input.epoch,
    venues: input.venues,
    resolvedLegs,
    bilateralObligations,
    venuePositions,
    cbNetSumMicroPi: cbSum.toString(10),
    ncbNetSumMicroPi: ncbSum.toString(10),
    conservationExactZero: cbSum === 0n && ncbSum === 0n,
  };

  return {
    ok: true,
    checkpoint: {
      ...body,
      stateRootSha256: sha256Hex(canonicalJsonStringify(body)),
    },
  };
}

/**
 * Verifies that relaying a previously tainted leg never strips TAINTED_EXCHANGE.
 */
export function verifyRelayPreservesTaint(
  priorLeg: ResolvedFederationLeg,
  nextHop: FederationTransferLeg
): { readonly ok: boolean; readonly error?: StructuredError } {
  if (
    priorLeg.resolvedDiodeState === "TAINTED_EXCHANGE" &&
    (nextHop.originClass === "CB" || nextHop.originDiodeState === "LOCKED_INTERNAL") &&
    nextHop.priorRelayState !== "TAINTED_EXCHANGE"
  ) {
    return {
      ok: false,
      error: {
        code: ERR_FEDERATION_TAINT_STRIPPED,
        message: `Relay leg "${nextHop.legId}" attempted to strip TAINTED_EXCHANGE originating from "${priorLeg.legId}".`,
      },
    };
  }
  return { ok: true };
}
