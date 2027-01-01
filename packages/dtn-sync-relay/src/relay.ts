/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V16.0 Delay-Tolerant Offline Sync Relay (op-dtn-bundle/16.0).
 * Deterministic store-and-forward bundle builder & verifier for intermittent
 * links and removable media transfer (zero background network sockets).
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  OrionParityError,
  parseUnsignedBigInt,
  sha256Hex,
} from "../../shared/src/index.ts";

export const DTN_GENESIS_DIGEST =
  "0000000000000000000000000000000000000000000000000000000000000000" as const;

export interface DtnSyncBundleV16 {
  readonly schema: "op-dtn-bundle/16.0";
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: typeof AI_DIRECT_SIGNING;
  readonly bundleId: string;
  readonly epoch: number;
  readonly sequence: number;
  readonly parentBundleDigestSha256: string;
  readonly replayNonce: string;
  readonly cbStateRootSha256: string;
  readonly ncbStateRootSha256: string;
  readonly cbDeltaMicroPi: string;
  readonly ncbDeltaMicroPi: string;
  readonly taintedExchangeLatched: boolean;
  readonly reserveCoverageBps: string;
  readonly hlcWallUnixSec: string;
  readonly hlcLogical: number;
  readonly domesticRailsDecoupled: ReadonlyArray<"BI-FAST" | "QRIS">;
  readonly contentDigestSha256: string;
}

export interface DtnRelayState {
  readonly headDigestSha256: string;
  readonly knownBundleDigests: ReadonlyArray<string>;
  readonly seenNonces: ReadonlyArray<string>;
  readonly lastEpoch: number;
  readonly lastSequence: number;
  readonly cumulativeCbMicroPi: bigint;
  readonly cumulativeNcbMicroPi: bigint;
  readonly taintLatched: boolean;
}

export function createInitialDtnRelayState(): DtnRelayState {
  return {
    headDigestSha256: DTN_GENESIS_DIGEST,
    knownBundleDigests: [DTN_GENESIS_DIGEST],
    seenNonces: [],
    lastEpoch: 0,
    lastSequence: 0,
    cumulativeCbMicroPi: 0n,
    cumulativeNcbMicroPi: 0n,
    taintLatched: false,
  };
}

export function createDtnSyncBundle(input: {
  readonly bundleId: string;
  readonly epoch: number;
  readonly sequence: number;
  readonly parentBundleDigestSha256: string;
  readonly replayNonce: string;
  readonly cbStateRootSha256: string;
  readonly ncbStateRootSha256: string;
  readonly cbDeltaMicroPi: bigint | string;
  readonly ncbDeltaMicroPi: bigint | string;
  readonly taintedExchangeLatched: boolean;
  readonly reserveCoverageBps: bigint | string;
  readonly hlcWallUnixSec: bigint | string;
  readonly hlcLogical: number;
}): DtnSyncBundleV16 {
  const cbDelta =
    typeof input.cbDeltaMicroPi === "bigint"
      ? input.cbDeltaMicroPi
      : parseUnsignedBigInt(input.cbDeltaMicroPi, "cbDeltaMicroPi");
  const ncbDelta =
    typeof input.ncbDeltaMicroPi === "bigint"
      ? input.ncbDeltaMicroPi
      : parseUnsignedBigInt(input.ncbDeltaMicroPi, "ncbDeltaMicroPi");
  const reserveBps =
    typeof input.reserveCoverageBps === "bigint"
      ? input.reserveCoverageBps
      : parseUnsignedBigInt(input.reserveCoverageBps, "reserveCoverageBps");
  const wallSec =
    typeof input.hlcWallUnixSec === "bigint"
      ? input.hlcWallUnixSec
      : parseUnsignedBigInt(input.hlcWallUnixSec, "hlcWallUnixSec");

  const base = {
    schema: "op-dtn-bundle/16.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    bundleId: input.bundleId,
    epoch: input.epoch,
    sequence: input.sequence,
    parentBundleDigestSha256: input.parentBundleDigestSha256,
    replayNonce: input.replayNonce,
    cbStateRootSha256: input.cbStateRootSha256,
    ncbStateRootSha256: input.ncbStateRootSha256,
    cbDeltaMicroPi: cbDelta.toString(10),
    ncbDeltaMicroPi: ncbDelta.toString(10),
    taintedExchangeLatched: input.taintedExchangeLatched,
    reserveCoverageBps: reserveBps.toString(10),
    hlcWallUnixSec: wallSec.toString(10),
    hlcLogical: input.hlcLogical,
    domesticRailsDecoupled: ["BI-FAST", "QRIS"] as const,
  };

  return {
    ...base,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(base)),
  };
}

function computeExpectedDtnDigest(bundle: Record<string, unknown>): string {
  const { contentDigestSha256: _ignored, ...rest } = bundle;
  return sha256Hex(canonicalJsonStringify(rest));
}

export function verifyAndApplyDtnBundle(
  state: DtnRelayState,
  candidate: DtnSyncBundleV16 | Record<string, unknown>
): DtnRelayState {
  const raw = candidate as Record<string, unknown>;

  if (raw.aiDirectSigning === true) {
    throw new OrionParityError(
      "ERR_DTN_AI_SIGNING_FORBIDDEN",
      "DTN sync bundle rejected: automated AI signing flag must remain false."
    );
  }

  if (
    raw.schema !== "op-dtn-bundle/16.0" ||
    raw.mode !== EXECUTION_MODE ||
    raw.aiDirectSigning !== false ||
    typeof raw.contentDigestSha256 !== "string"
  ) {
    throw new OrionParityError(
      "ERR_DTN_BUNDLE_CORRUPT",
      "DTN sync bundle header or schema invalid."
    );
  }

  const expectedDigest = computeExpectedDtnDigest(raw);
  if (raw.contentDigestSha256 !== expectedDigest) {
    throw new OrionParityError(
      "ERR_DTN_BUNDLE_CORRUPT",
      `DTN bundle checksum mismatch: expected ${expectedDigest}, received ${raw.contentDigestSha256}.`,
      { expectedDigest, receivedDigest: raw.contentDigestSha256 }
    );
  }

  const nonce = raw.replayNonce;
  if (typeof nonce !== "string" || nonce.trim().length === 0) {
    throw new OrionParityError(
      "ERR_DTN_BUNDLE_CORRUPT",
      "DTN bundle is missing a valid replayNonce."
    );
  }
  if (state.seenNonces.includes(nonce)) {
    throw new OrionParityError(
      "ERR_DTN_REPLAY_NONCE",
      `Duplicate DTN replay nonce rejected: ${nonce}.`,
      { replayNonce: nonce }
    );
  }

  const parentDigest = raw.parentBundleDigestSha256;
  if (
    typeof parentDigest !== "string" ||
    !state.knownBundleDigests.includes(parentDigest)
  ) {
    throw new OrionParityError(
      "ERR_DTN_ORPHAN_BUNDLE",
      `DTN bundle parent link not found in local relay store: ${String(parentDigest)}.`,
      { parentBundleDigestSha256: String(parentDigest) }
    );
  }

  if (
    typeof raw.cbDeltaMicroPi !== "string" ||
    typeof raw.ncbDeltaMicroPi !== "string" ||
    typeof raw.reserveCoverageBps !== "string" ||
    typeof raw.hlcWallUnixSec !== "string"
  ) {
    throw new OrionParityError(
      "ERR_DTN_BUNDLE_CORRUPT",
      "DTN monetary and clock fields must be unsigned base-10 decimal strings."
    );
  }

  const cbDelta = parseUnsignedBigInt(raw.cbDeltaMicroPi, "cbDeltaMicroPi");
  const ncbDelta = parseUnsignedBigInt(raw.ncbDeltaMicroPi, "ncbDeltaMicroPi");
  parseUnsignedBigInt(raw.reserveCoverageBps, "reserveCoverageBps");
  parseUnsignedBigInt(raw.hlcWallUnixSec, "hlcWallUnixSec");

  const nextEpoch = typeof raw.epoch === "number" ? raw.epoch : state.lastEpoch;
  const nextSeq = typeof raw.sequence === "number" ? raw.sequence : state.lastSequence;
  const bundleTaint = raw.taintedExchangeLatched === true || ncbDelta >= 1n;

  return {
    headDigestSha256: raw.contentDigestSha256,
    knownBundleDigests: [...state.knownBundleDigests, raw.contentDigestSha256],
    seenNonces: [...state.seenNonces, nonce],
    lastEpoch: nextEpoch > state.lastEpoch ? nextEpoch : state.lastEpoch,
    lastSequence: nextSeq > state.lastSequence ? nextSeq : state.lastSequence,
    cumulativeCbMicroPi: state.cumulativeCbMicroPi + cbDelta,
    cumulativeNcbMicroPi: state.cumulativeNcbMicroPi + ncbDelta,
    taintLatched: state.taintLatched || bundleTaint,
  };
}

export function createDefaultDtnChain(): ReadonlyArray<DtnSyncBundleV16> {
  const b1 = createDtnSyncBundle({
    bundleId: "DTN-SITE-KNG-001",
    epoch: 16,
    sequence: 1,
    parentBundleDigestSha256: DTN_GENESIS_DIGEST,
    replayNonce: "NONCE-KNG-EP16-0001",
    cbStateRootSha256: sha256Hex("CB-ROOT-EP16-1"),
    ncbStateRootSha256: sha256Hex("NCB-ROOT-EP16-1"),
    cbDeltaMicroPi: 2_000_000n,
    ncbDeltaMicroPi: 0n,
    taintedExchangeLatched: false,
    reserveCoverageBps: 11_000n,
    hlcWallUnixSec: 1_798_800_000n,
    hlcLogical: 0,
  });

  const b2 = createDtnSyncBundle({
    bundleId: "DTN-SITE-JKT-002",
    epoch: 16,
    sequence: 2,
    parentBundleDigestSha256: b1.contentDigestSha256,
    replayNonce: "NONCE-JKT-EP16-0002",
    cbStateRootSha256: sha256Hex("CB-ROOT-EP16-2"),
    ncbStateRootSha256: sha256Hex("NCB-ROOT-EP16-2"),
    cbDeltaMicroPi: 500_000n,
    ncbDeltaMicroPi: 250_000n,
    taintedExchangeLatched: true,
    reserveCoverageBps: 10_500n,
    hlcWallUnixSec: 1_798_800_060n,
    hlcLogical: 1,
  });

  return [b1, b2];
}
