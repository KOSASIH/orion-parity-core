/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V11.0 Ecosystem Dual-Value Interoperability Bridge.
 * Deterministically normalizes external community Dual Value System payloads
 * (PiDualTx, AETHER-PI / AP-OSDC, pi-stable-revoluter-core, and generic custom DApps)
 * into canonical ORION-PARITY CB/NCB journals and op-envelope/1.0 records.
 *
 * Non-negotiable guarantees:
 *   - AI_DIRECT_SIGNING = false locked on every translation.
 *   - Zero IEEE-754 float math; pure integer BigInt micro-units via string parsing.
 *   - mPI -> sPI and Non-Contribution -> Contribution promotions ALWAYS rejected
 *     with ERR_DIODE_IRREVERSIBLE_PROMOTION.
 *   - Any batch containing >= 1n μPI of tainted market balance (NCB / mPI) latches
 *     100% of normalized output to NCB (TAINTED_EXCHANGE).
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  type CircuitBreakerState,
  DEFAULT_USD_IDR_RATE,
  type DiodeState,
  EXECUTION_MODE,
  type HopType,
  MICRO_SCALE,
  MIN_RESERVE_BPS,
  OrionParityError,
  PEG_USD_MICRO,
  type ProvenanceClass,
  sha256Hex,
} from "../../shared/src/index.ts";
import { parseDecimalToMicroBigInt } from "../../live-feed-adapter/src/index.ts";
import {
  createDiodeToken,
  ERR_DIODE_IRREVERSIBLE_PROMOTION,
  evaluateDiodeHop,
} from "../../parity-diode/src/index.ts";
import {
  createDualLedgerState,
  type DualLedgerState,
  postJournalEntry,
} from "../../dual-ledger/src/index.ts";
import { evaluateReserveVault } from "../../reserve-vault/src/index.ts";
import { buildLineageMerkleTree } from "../../zk-lineage/src/index.ts";
import { serializeOmniRail } from "../../omni-rail/src/index.ts";
import { buildOpEnvelopeV1, type OpEnvelopeV1 } from "../../pq-attest/src/index.ts";

export type BridgeProfile =
  | "pidualtx"
  | "aether-pi"
  | "stable-revoluter"
  | "custom";

export const BRIDGE_SCHEMA = "op-bridge-translation/11.0" as const;
export const ERR_BRIDGE_AI_SIGNING_FORBIDDEN = "ERR_BRIDGE_AI_SIGNING_FORBIDDEN" as const;
export const ERR_BRIDGE_INVALID_PAYLOAD = "ERR_BRIDGE_INVALID_PAYLOAD" as const;
export const ERR_BRIDGE_UNKNOWN_PROFILE = "ERR_BRIDGE_UNKNOWN_PROFILE" as const;

export interface BridgeTranslatedLeg {
  readonly legId: string;
  readonly sourceLabel: string;
  readonly requestedTargetLabel: string | null;
  readonly mappedOriginClass: ProvenanceClass;
  readonly normalizedBatchClass: ProvenanceClass;
  readonly diodeState: DiodeState;
  readonly amountMicroPi: string;
  readonly hopType: HopType;
  readonly promotedBlocked: boolean;
  readonly taintedByMix: boolean;
  readonly errorCode?: string;
}

export interface BridgeTranslationResult {
  readonly schema: typeof BRIDGE_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly profile: BridgeProfile;
  readonly batchId: string;
  readonly ok: boolean;
  readonly errorCode?: string;
  readonly errorMessage?: string;
  readonly legCount: number;
  readonly totalAmountMicroPi: string;
  readonly taintedInputMicroPi: string;
  readonly mixedBatchTaintTriggered: boolean;
  readonly finalBatchClass: ProvenanceClass;
  readonly finalDiodeState: DiodeState;
  readonly reserveCoverageBps: string;
  readonly circuitBreakerState: CircuitBreakerState;
  readonly domesticRailsDecoupled: ReadonlyArray<"BI-FAST" | "QRIS">;
  readonly legs: ReadonlyArray<BridgeTranslatedLeg>;
  readonly ledger: DualLedgerState;
  readonly envelope: OpEnvelopeV1;
  readonly rawPayloadSha256: string;
  readonly contentDigestSha256: string;
}

function normalizeLabelToClass(
  profile: BridgeProfile,
  rawLabel: string
): ProvenanceClass {
  const s = rawLabel.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (profile === "pidualtx") {
    if (s === "CONTRIBUTION" || s === "CONTRIBUTIONBALANCE" || s === "CB") return "CB";
    if (
      s === "NONCONTRIBUTION" ||
      s === "NONCONTRIBUTIONBALANCE" ||
      s === "NCB" ||
      s === "MARKET"
    ) {
      return "NCB";
    }
  } else if (profile === "aether-pi") {
    if (s === "SPI" || s === "INTERNAL" || s === "CB") return "CB";
    if (s === "MPI" || s === "MARKET" || s === "OPENMARKET" || s === "NCB") return "NCB";
  } else if (profile === "stable-revoluter") {
    if (s === "BACKED" || s === "PEGGED" || s === "RESERVEBACKED" || s === "CB") return "CB";
    if (s === "UNBACKED" || s === "MARKET" || s === "FLOAT" || s === "NCB") return "NCB";
  } else {
    if (s === "CB" || s === "CLEAN" || s === "CONTRIBUTION" || s === "SPI") return "CB";
    if (s === "NCB" || s === "TAINTED" || s === "MARKET" || s === "MPI") return "NCB";
  }
  throw new OrionParityError(
    ERR_BRIDGE_INVALID_PAYLOAD,
    `Unrecognized balance label "${rawLabel}" for profile "${profile}".`
  );
}

function parseAmountField(item: Record<string, unknown>): bigint {
  if (item.amountMicroPi !== undefined && String(item.amountMicroPi).trim() !== "") {
    const s = String(item.amountMicroPi).trim();
    if (!/^(0|[1-9][0-9]*)$/.test(s)) {
      throw new OrionParityError(
        ERR_BRIDGE_INVALID_PAYLOAD,
        `amountMicroPi must be an unsigned base-10 integer string (got "${s}").`
      );
    }
    return BigInt(s);
  }
  const dec =
    item.amountPi ??
    item.amount ??
    item.valuePi ??
    item.value;
  if (dec === undefined || String(dec).trim() === "") {
    throw new OrionParityError(
      ERR_BRIDGE_INVALID_PAYLOAD,
      "Bridge leg is missing amountPi or amountMicroPi."
    );
  }
  return parseDecimalToMicroBigInt(String(dec).trim(), "amountPi");
}

function parseOptionalUsdMicro(val: unknown, fallback: bigint): bigint {
  if (val === undefined || val === null || String(val).trim() === "") return fallback;
  const s = String(val).trim();
  if (!/^(0|[1-9][0-9]*)$/.test(s)) {
    throw new OrionParityError(
      ERR_BRIDGE_INVALID_PAYLOAD,
      `USD micro field must be an unsigned integer string (got "${s}").`
    );
  }
  return BigInt(s);
}

export function getSampleBridgePayload(profile: BridgeProfile): string {
  if (profile === "pidualtx") {
    return JSON.stringify(
      {
        batchId: "PIDUALTX-BATCH-001",
        aiDirectSigning: false,
        legs: [
          {
            legId: "PDTX-01",
            balanceType: "Contribution Balance",
            amountPi: "2.500000",
            hopType: "INTERNAL_MERCHANT",
          },
          {
            legId: "PDTX-02",
            balanceType: "Non-Contribution Balance",
            amountPi: "0.000001",
            hopType: "EXTERNAL_EXCHANGE",
          },
        ],
      },
      null,
      2
    );
  }
  if (profile === "aether-pi") {
    return JSON.stringify(
      {
        batchId: "AETHER-AP-OSDC-001",
        aiDirectSigning: false,
        legs: [
          {
            legId: "AP-01",
            balanceType: "sPI",
            amountPi: "1.000000",
            hopType: "ECOSYSTEM_CLEARING",
          },
        ],
      },
      null,
      2
    );
  }
  if (profile === "stable-revoluter") {
    return JSON.stringify(
      {
        batchId: "REVOLUTER-POR-001",
        aiDirectSigning: false,
        verifiedReservesUsdMicro: "3455749000000",
        circulatingCbLiabilitiesUsdMicro: "3141590000000",
        legs: [
          {
            legId: "REV-01",
            balanceType: "RESERVE_BACKED",
            amountPi: "3.000000",
            hopType: "INTERNAL_MERCHANT",
          },
        ],
      },
      null,
      2
    );
  }
  return JSON.stringify(
    {
      batchId: "CUSTOM-DAPP-001",
      aiDirectSigning: false,
      legs: [
        {
          legId: "CST-01",
          balanceType: "CB",
          amountPi: "1.250000",
          hopType: "INTERNAL_MERCHANT",
        },
      ],
    },
    null,
    2
  );
}

export function getSamplePromotionAttackPayload(profile: BridgeProfile): string {
  if (profile === "aether-pi") {
    return JSON.stringify(
      {
        batchId: "AETHER-PROMO-BLOCK",
        aiDirectSigning: false,
        legs: [
          {
            legId: "AP-ATK-01",
            balanceType: "mPI",
            targetBalanceType: "sPI",
            amountPi: "1.000000",
            hopType: "ATTEMPT_PROMOTION_CB",
          },
        ],
      },
      null,
      2
    );
  }
  return JSON.stringify(
    {
      batchId: `${profile.toUpperCase()}-PROMO-BLOCK`,
      aiDirectSigning: false,
      legs: [
        {
          legId: "ATK-01",
          balanceType:
            profile === "pidualtx" ? "Non-Contribution Balance" : "NCB",
          targetBalanceType:
            profile === "pidualtx" ? "Contribution Balance" : "CB",
          amountPi: "1.000000",
          hopType: "ATTEMPT_PROMOTION_CB",
        },
      ],
    },
    null,
    2
  );
}

export function translateEcosystemPayload(
  profile: BridgeProfile,
  rawJson: string,
  options?: { readonly epoch?: number; readonly timestampIso?: string }
): BridgeTranslationResult {
  const epoch = options?.epoch ?? 11;
  const timestampIso = options?.timestampIso ?? "2026-12-31T04:16:00.000Z";
  const rawPayloadSha256 = sha256Hex(rawJson);

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    throw new OrionParityError(
      ERR_BRIDGE_INVALID_PAYLOAD,
      `Invalid JSON payload: ${err instanceof Error ? err.message : "parse error"}`
    );
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new OrionParityError(
      ERR_BRIDGE_INVALID_PAYLOAD,
      "Bridge payload must be a JSON object."
    );
  }

  const doc = parsed as Record<string, unknown>;
  if (doc.aiDirectSigning === true) {
    throw new OrionParityError(
      ERR_BRIDGE_AI_SIGNING_FORBIDDEN,
      "aiDirectSigning=true is forbidden across all ecosystem bridge profiles."
    );
  }

  const batchId = String(doc.batchId ?? `${profile.toUpperCase()}-BATCH`).trim();
  const rawLegs = Array.isArray(doc.legs)
    ? doc.legs
    : [doc];

  if (rawLegs.length === 0) {
    throw new OrionParityError(
      ERR_BRIDGE_INVALID_PAYLOAD,
      "Bridge payload contains zero legs."
    );
  }

  const verifiedReservesUsdMicro = parseOptionalUsdMicro(
    doc.verifiedReservesUsdMicro,
    3_455_749_000_000n
  );
  const circulatingCbLiabilitiesUsdMicro = parseOptionalUsdMicro(
    doc.circulatingCbLiabilitiesUsdMicro,
    3_141_590_000_000n
  );
  const reserveEval = evaluateReserveVault({
    verifiedReservesUsdMicro,
    circulatingCbLiabilitiesUsdMicro,
  });

  // First pass: evaluate individual legs and detect any promotion attack or taint
  let totalAmount = 0n;
  let taintedInput = 0n;
  let promotionBlockedCode: string | undefined;
  let promotionBlockedMsg: string | undefined;

  const staged: Array<{
    legId: string;
    sourceLabel: string;
    requestedTargetLabel: string | null;
    mappedOriginClass: ProvenanceClass;
    postHopClass: ProvenanceClass;
    amountMicroPi: bigint;
    hopType: HopType;
    promotedBlocked: boolean;
    errorCode?: string;
  }> = [];

  rawLegs.forEach((rawLeg, idx) => {
    if (rawLeg === null || typeof rawLeg !== "object") {
      throw new OrionParityError(
        ERR_BRIDGE_INVALID_PAYLOAD,
        `Leg #${idx + 1} must be an object.`
      );
    }
    const item = rawLeg as Record<string, unknown>;
    if (item.aiDirectSigning === true) {
      throw new OrionParityError(
        ERR_BRIDGE_AI_SIGNING_FORBIDDEN,
        `Leg #${idx + 1} rejected: aiDirectSigning=true is forbidden.`
      );
    }
    const legId = String(item.legId ?? item.id ?? `LEG-${idx + 1}`);
    const sourceLabel = String(
      item.balanceType ?? item.assetType ?? item.class ?? item.provenanceClass ?? ""
    );
    const requestedTargetLabel =
      item.targetBalanceType !== undefined
        ? String(item.targetBalanceType)
        : item.targetClass !== undefined
          ? String(item.targetClass)
          : null;

    const mappedOriginClass = normalizeLabelToClass(profile, sourceLabel);
    const mappedTargetClass = requestedTargetLabel
      ? normalizeLabelToClass(profile, requestedTargetLabel)
      : undefined;

    const amountMicroPi = parseAmountField(item);
    if (amountMicroPi <= 0n) {
      throw new OrionParityError(
        ERR_BRIDGE_INVALID_PAYLOAD,
        `Leg "${legId}" amountMicroPi must be strictly positive.`
      );
    }

    const hopRaw = String(item.hopType ?? "INTERNAL_MERCHANT").trim().toUpperCase();
    const hopType: HopType =
      hopRaw === "EXTERNAL_EXCHANGE"
        ? "EXTERNAL_EXCHANGE"
        : hopRaw === "ECOSYSTEM_CLEARING"
          ? "ECOSYSTEM_CLEARING"
          : hopRaw === "ATTEMPT_PROMOTION_CB"
            ? "ATTEMPT_PROMOTION_CB"
            : "INTERNAL_MERCHANT";

    const token = createDiodeToken(legId, mappedOriginClass, amountMicroPi);
    const effectiveHop: HopType =
      mappedOriginClass === "NCB" && mappedTargetClass === "CB"
        ? "ATTEMPT_PROMOTION_CB"
        : hopType;
    const outcome = evaluateDiodeHop(token, effectiveHop, mappedTargetClass);

    const isPromotionAttack =
      (mappedOriginClass === "NCB" && mappedTargetClass === "CB") ||
      (effectiveHop === "ATTEMPT_PROMOTION_CB" && mappedOriginClass === "NCB");

    if (isPromotionAttack) {
      promotionBlockedCode = ERR_DIODE_IRREVERSIBLE_PROMOTION;
      promotionBlockedMsg = `Blocked promotion from "${sourceLabel}" (NCB) to "${requestedTargetLabel ?? "CB"}" (CB) in profile "${profile}".`;
    }

    totalAmount += amountMicroPi;
    if (outcome.token.provenanceClass === "NCB" || mappedOriginClass === "NCB") {
      taintedInput += amountMicroPi;
    }

    staged.push({
      legId,
      sourceLabel,
      requestedTargetLabel,
      mappedOriginClass,
      postHopClass: outcome.token.provenanceClass,
      amountMicroPi,
      hopType: effectiveHop,
      promotedBlocked: isPromotionAttack,
      errorCode: isPromotionAttack ? ERR_DIODE_IRREVERSIBLE_PROMOTION : outcome.error?.code,
    });
  });

  // Mixed-batch invariant: >= 1n μPI tainted balance latches 100% of batch to NCB
  const mixedBatchTaintTriggered =
    taintedInput >= 1n && staged.some((s) => s.postHopClass === "CB");
  const finalBatchClass: ProvenanceClass = taintedInput >= 1n ? "NCB" : "CB";
  const finalDiodeState: DiodeState =
    finalBatchClass === "NCB" ? "TAINTED_EXCHANGE" : "LOCKED_INTERNAL";

  let ledger = createDualLedgerState();
  const translatedLegs: BridgeTranslatedLeg[] = staged.map((s) => {
    const taintedByMix = s.postHopClass === "CB" && finalBatchClass === "NCB";
    ledger = postJournalEntry(ledger, {
      book: finalBatchClass,
      epoch,
      memo: `${batchId}/${s.legId} [${profile}] ${s.sourceLabel} -> ${finalBatchClass}`,
      timestampIso,
      lines: [
        {
          accountCode: `${finalBatchClass}:BRIDGE_${profile.replace(/[^a-z0-9]/gi, "_").toUpperCase()}_IN`,
          book: finalBatchClass,
          side: "DEBIT",
          amountMicroPi: s.amountMicroPi,
        },
        {
          accountCode: `${finalBatchClass}:BRIDGE_${s.legId.replace(/[^a-z0-9]/gi, "_").toUpperCase()}_OUT`,
          book: finalBatchClass,
          side: "CREDIT",
          amountMicroPi: s.amountMicroPi,
        },
      ],
    });
    return {
      legId: s.legId,
      sourceLabel: s.sourceLabel,
      requestedTargetLabel: s.requestedTargetLabel,
      mappedOriginClass: s.mappedOriginClass,
      normalizedBatchClass: finalBatchClass,
      diodeState: finalDiodeState,
      amountMicroPi: s.amountMicroPi.toString(10),
      hopType: s.hopType,
      promotedBlocked: s.promotedBlocked,
      taintedByMix,
      ...(s.errorCode ? { errorCode: s.errorCode } : {}),
    };
  });

  const tree = buildLineageMerkleTree(
    translatedLegs.map((leg) => ({
      eventId: leg.legId,
      rawSubjectId: `${profile}:${leg.sourceLabel}`,
      originClass: finalBatchClass,
      amountMicroPi: BigInt(leg.amountMicroPi),
      epoch,
      channelTag: `BRIDGE_${profile.toUpperCase()}`,
    }))
  );

  const rail = serializeOmniRail(
    "ISO20022_PACS_008",
    {
      messageId: `${batchId}-MSG`,
      epoch,
      timestampIso,
      provenanceClass: finalBatchClass,
      diodeState: finalDiodeState,
      amountMicroPi: totalAmount,
      pegUsdMicro: PEG_USD_MICRO,
      fxUsdIdr: DEFAULT_USD_IDR_RATE,
      reserveCoverageBps: reserveEval.reserveCoverageBps,
      circuitBreakerState: reserveEval.circuitBreakerState,
      zkLineageRoot: tree.root,
      debtorRef: `BRIDGE-${profile.toUpperCase()}`,
      creditorRef: "ORION-CLEARING-CORE",
    },
    { enforceReserveGate: false }
  );

  const envelope = buildOpEnvelopeV1({
    epoch,
    timestampIso,
    provenanceClass: finalBatchClass,
    diodeState: finalDiodeState,
    amountMicroPi: totalAmount,
    pegUsdMicro: PEG_USD_MICRO,
    fxUsdIdr: DEFAULT_USD_IDR_RATE,
    zkLineageRoot: tree.root,
    reserveCoverageBps: reserveEval.reserveCoverageBps,
    circuitBreakerState: reserveEval.circuitBreakerState,
    railFormat: "ISO20022_PACS_008",
    payloadDigestSha256: rail.payloadDigestSha256,
    approvedSignerIds: [],
  });

  const reserveBelowMin = reserveEval.reserveCoverageBps < MIN_RESERVE_BPS;
  const ok = promotionBlockedCode === undefined && !reserveBelowMin;

  const body = {
    schema: BRIDGE_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    profile,
    batchId,
    ok,
    ...(promotionBlockedCode
      ? { errorCode: promotionBlockedCode, errorMessage: promotionBlockedMsg }
      : reserveBelowMin
        ? {
            errorCode: "ERR_CIRCUIT_BREAKER_OPEN",
            errorMessage: `Reserve coverage ${reserveEval.reserveCoverageBps.toString(10)} bps < ${MIN_RESERVE_BPS.toString(10)} bps.`,
          }
        : {}),
    legCount: translatedLegs.length,
    totalAmountMicroPi: totalAmount.toString(10),
    taintedInputMicroPi: taintedInput.toString(10),
    mixedBatchTaintTriggered,
    finalBatchClass,
    finalDiodeState,
    reserveCoverageBps: reserveEval.reserveCoverageBps.toString(10),
    circuitBreakerState: reserveEval.circuitBreakerState,
    domesticRailsDecoupled: ["BI-FAST", "QRIS"] as const,
    legs: translatedLegs,
    ledger,
    envelope,
    rawPayloadSha256,
  };

  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}

export function isValidBridgeProfile(value: string): value is BridgeProfile {
  return (
    value === "pidualtx" ||
    value === "aether-pi" ||
    value === "stable-revoluter" ||
    value === "custom"
  );
}

export { MICRO_SCALE };
