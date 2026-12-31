/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * Layer 2 — One-Way Parity Diode State Machine.
 * Enforces strictly irreversible tainting:
 *   - CB -> CB allowed only inside internal merchant/ecosystem clearing (LOCKED_INTERNAL)
 *   - CB -> NCB allowed and permanently irreversible on external exchange hop (TAINTED_EXCHANGE)
 *   - NCB -> CB always rejected with ERR_DIODE_IRREVERSIBLE_PROMOTION
 */

import {
  type DiodeState,
  type HopType,
  type ProvenanceClass,
  type StructuredError,
} from "../../shared/src/index.ts";

export interface DiodeAssetToken {
  readonly tokenId: string;
  readonly provenanceClass: ProvenanceClass;
  readonly diodeState: DiodeState;
  readonly amountMicroPi: bigint;
  readonly hopCount: number;
  readonly permanentlyTainted: boolean;
  readonly history: ReadonlyArray<DiodeTransitionRecord>;
}

export interface DiodeTransitionRecord {
  readonly step: number;
  readonly hopType: HopType;
  readonly fromClass: ProvenanceClass;
  readonly toClass: ProvenanceClass;
  readonly fromState: DiodeState;
  readonly toState: DiodeState;
  readonly allowed: boolean;
  readonly errorCode?: string;
  readonly reason: string;
}

export interface DiodeTransitionResult {
  readonly allowed: boolean;
  readonly token: DiodeAssetToken;
  readonly record: DiodeTransitionRecord;
  readonly error?: StructuredError;
}

export const ERR_DIODE_IRREVERSIBLE_PROMOTION =
  "ERR_DIODE_IRREVERSIBLE_PROMOTION" as const;
export const ERR_DIODE_INVALID_EXCHANGE_CLAIM =
  "ERR_DIODE_INVALID_EXCHANGE_CLAIM" as const;

export function createDiodeToken(
  tokenId: string,
  initialClass: ProvenanceClass,
  amountMicroPi: bigint
): DiodeAssetToken {
  const isNcb = initialClass === "NCB";
  return {
    tokenId,
    provenanceClass: initialClass,
    diodeState: isNcb ? "TAINTED_EXCHANGE" : "LOCKED_INTERNAL",
    amountMicroPi: amountMicroPi < 0n ? 0n : amountMicroPi,
    hopCount: 0,
    permanentlyTainted: isNcb,
    history: [],
  };
}

/**
 * Evaluates a single deterministic hop through the one-way parity diode.
 */
export function evaluateDiodeHop(
  token: DiodeAssetToken,
  hopType: HopType,
  requestedTargetClass?: ProvenanceClass
): DiodeTransitionResult {
  const step = token.hopCount + 1;
  const fromClass = token.provenanceClass;
  const fromState = token.diodeState;

  // Hard invariant: once NCB / TAINTED_EXCHANGE, promotion back to CB is strictly impossible.
  if (
    (fromClass === "NCB" || token.permanentlyTainted) &&
    (requestedTargetClass === "CB" || hopType === "ATTEMPT_PROMOTION_CB")
  ) {
    const reason =
      "Parity diode blocks NCB -> CB promotion. Assets that have entered TAINTED_EXCHANGE are permanently non-clean.";
    const record: DiodeTransitionRecord = {
      step,
      hopType,
      fromClass,
      toClass: "NCB",
      fromState,
      toState: "TAINTED_EXCHANGE",
      allowed: false,
      errorCode: ERR_DIODE_IRREVERSIBLE_PROMOTION,
      reason,
    };
    return {
      allowed: false,
      token: {
        ...token,
        history: [...token.history, record],
      },
      record,
      error: {
        code: ERR_DIODE_IRREVERSIBLE_PROMOTION,
        message: reason,
        details: {
          tokenId: token.tokenId,
          fromClass,
          requestedTargetClass: "CB",
          diodeState: fromState,
        },
      },
    };
  }

  // CB attempting explicit promotion flag is redundant/neutral inside internal clearing unless exchange hop.
  if (hopType === "ATTEMPT_PROMOTION_CB") {
    const record: DiodeTransitionRecord = {
      step,
      hopType,
      fromClass,
      toClass: fromClass,
      fromState,
      toState: fromState,
      allowed: true,
      reason:
        "Asset already holds CB / LOCKED_INTERNAL classification; no promotion required.",
    };
    return {
      allowed: true,
      token: {
        ...token,
        hopCount: step,
        history: [...token.history, record],
      },
      record,
    };
  }

  // Crossing an external exchange hop permanently taints CB -> NCB.
  if (hopType === "EXTERNAL_EXCHANGE") {
    if (requestedTargetClass === "CB") {
      const reason =
        "External exchange hop cannot preserve or grant CB classification.";
      const record: DiodeTransitionRecord = {
        step,
        hopType,
        fromClass,
        toClass: "NCB",
        fromState,
        toState: "TAINTED_EXCHANGE",
        allowed: false,
        errorCode: ERR_DIODE_IRREVERSIBLE_PROMOTION,
        reason,
      };
      return {
        allowed: false,
        token: {
          ...token,
          history: [...token.history, record],
        },
        record,
        error: {
          code: ERR_DIODE_IRREVERSIBLE_PROMOTION,
          message: reason,
          details: { tokenId: token.tokenId, hopType },
        },
      };
    }

    const reason =
      fromClass === "CB"
        ? "One-way diode latched: CB -> NCB transition applied permanently on external exchange hop (TAINTED_EXCHANGE)."
        : "Asset remains NCB / TAINTED_EXCHANGE across subsequent external exchange hop.";
    const record: DiodeTransitionRecord = {
      step,
      hopType,
      fromClass,
      toClass: "NCB",
      fromState,
      toState: "TAINTED_EXCHANGE",
      allowed: true,
      reason,
    };
    return {
      allowed: true,
      token: {
        ...token,
        provenanceClass: "NCB",
        diodeState: "TAINTED_EXCHANGE",
        permanentlyTainted: true,
        hopCount: step,
        history: [...token.history, record],
      },
      record,
    };
  }

  // Internal merchant / ecosystem clearing preserves existing class (CB stays CB, NCB stays NCB).
  const targetClass: ProvenanceClass =
    fromClass === "NCB" || token.permanentlyTainted
      ? "NCB"
      : requestedTargetClass ?? "CB";
  const targetState: DiodeState =
    targetClass === "NCB" ? "TAINTED_EXCHANGE" : "LOCKED_INTERNAL";

  const record: DiodeTransitionRecord = {
    step,
    hopType,
    fromClass,
    toClass: targetClass,
    fromState,
    toState: targetState,
    allowed: true,
    reason:
      targetClass === "CB"
        ? `Internal ${hopType} clearing preserved CB / LOCKED_INTERNAL state.`
        : `Internal ${hopType} routing kept tainted asset quarantined in NCB / TAINTED_EXCHANGE.`,
  };

  return {
    allowed: true,
    token: {
      ...token,
      provenanceClass: targetClass,
      diodeState: targetState,
      permanentlyTainted: targetClass === "NCB" || token.permanentlyTainted,
      hopCount: step,
      history: [...token.history, record],
    },
    record,
  };
}
