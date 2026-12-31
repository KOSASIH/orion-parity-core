/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V5.0 Deterministic BFT Finality Kernel (N = 5, f = 1, quorum = 2f + 1 = 4).
 * Single-process Byzantine Fault Tolerant checkpoint simulator mapped to explicit
 * human/hardware attestation slots with aiDirectSigning locked to false.
 *
 * Guarantees:
 *   - Two conflicting epoch roots can never both finalize under N = 5, f = 1
 *   - Equivocation by any validator triggers ERR_BFT_EQUIVOCATION_DETECTED
 *   - Finality halts (FINALITY_HALTED_QUORUM_SHORTFALL) whenever active honest
 *     attestations drop below 4 (2f + 1)
 *   - TAINTED_EXCHANGE (NCB) flags persist irreversibly across every finalized
 *     checkpoint and view change (ERR_BFT_TAINT_REVERSION_BLOCKED)
 *   - Automated / AI votes are rejected unconditionally (ERR_AI_SIGNING_FORBIDDEN)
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

export const BFT_VALIDATOR_COUNT = 5 as const;
export const BFT_MAX_FAULTS = 1 as const;
export const BFT_QUORUM_SIZE = 4 as const; // 2f + 1

export const ERR_BFT_EQUIVOCATION_DETECTED = "ERR_BFT_EQUIVOCATION_DETECTED" as const;
export const ERR_BFT_QUORUM_SHORTFALL = "ERR_BFT_QUORUM_SHORTFALL" as const;
export const ERR_BFT_TAINT_REVERSION_BLOCKED = "ERR_BFT_TAINT_REVERSION_BLOCKED" as const;
export const ERR_BFT_UNKNOWN_VALIDATOR = "ERR_BFT_UNKNOWN_VALIDATOR" as const;
export const ERR_AI_SIGNING_FORBIDDEN = "ERR_AI_SIGNING_FORBIDDEN" as const;

export interface BftValidatorSlot {
  readonly validatorId: string;
  readonly label: string;
  readonly custodianRole: string;
  readonly offline: boolean;
}

export interface BftVote {
  readonly validatorId: string;
  readonly epoch: number;
  readonly view: number;
  readonly proposedRootSha256: string;
  readonly provenanceClass: ProvenanceClass;
  readonly diodeState: DiodeState;
  readonly aiDirectSigning: false;
  readonly voteDigestSha256: string;
}

export interface BftCheckpointRecord {
  readonly schema: "op-bft-checkpoint/5.0";
  readonly mode: "SIMULATION / SANDBOX";
  readonly aiDirectSigning: false;
  readonly epoch: number;
  readonly view: number;
  readonly finalizedRootSha256: string;
  readonly quorumThreshold: 4;
  readonly validatorCount: 5;
  readonly maxByzantineFaults: 1;
  readonly honestVotesCount: number;
  readonly signingValidators: ReadonlyArray<string>;
  readonly provenanceClass: ProvenanceClass;
  readonly diodeState: DiodeState;
  readonly permanentlyTainted: boolean;
  readonly checkpointDigestSha256: string;
}

export type BftRoundStatus =
  | "FINALIZED"
  | "HALTED_QUORUM_SHORTFALL"
  | "HALTED_EQUIVOCATION"
  | "REJECTED_TAINT_REVERSION"
  | "REJECTED_AI_SIGNING";

export interface BftRoundResult {
  readonly ok: boolean;
  readonly status: BftRoundStatus;
  readonly epoch: number;
  readonly view: number;
  readonly honestVotesCount: number;
  readonly quorumRequired: 4;
  readonly equivocatingValidators: ReadonlyArray<string>;
  readonly checkpoint?: BftCheckpointRecord;
  readonly error?: StructuredError;
}

export const DEFAULT_BFT_VALIDATORS: ReadonlyArray<BftValidatorSlot> = [
  {
    validatorId: "VAL-01-TREASURY",
    label: "HSM-01 Treasury",
    custodianRole: "Treasury Reserve Custodian",
    offline: false,
  },
  {
    validatorId: "VAL-02-CLEARING",
    label: "HSM-02 Clearing",
    custodianRole: "Ecosystem Clearing Desk",
    offline: false,
  },
  {
    validatorId: "VAL-03-COMPLIANCE",
    label: "HSM-03 Compliance",
    custodianRole: "Independent Compliance Officer",
    offline: false,
  },
  {
    validatorId: "VAL-04-AUDIT",
    label: "HSM-04 Audit",
    custodianRole: "External Audit Observer",
    offline: false,
  },
  {
    validatorId: "VAL-05-MERCHANT",
    label: "HSM-05 Merchant",
    custodianRole: "Merchant Guild Representative",
    offline: false,
  },
];

const VALID_VALIDATOR_IDS = new Set<string>(
  DEFAULT_BFT_VALIDATORS.map((v) => v.validatorId)
);

export function createValidatorVote(input: {
  readonly validatorId: string;
  readonly epoch: number;
  readonly view: number;
  readonly proposedRootSha256: string;
  readonly provenanceClass: ProvenanceClass;
  readonly diodeState: DiodeState;
  readonly aiDirectSigning?: boolean;
}): BftVote {
  if (input.aiDirectSigning === true) {
    throw new Error(
      `[${ERR_AI_SIGNING_FORBIDDEN}] Automated or AI agents cannot cast BFT validator votes.`
    );
  }
  const body = {
    validatorId: input.validatorId,
    epoch: input.epoch,
    view: input.view,
    proposedRootSha256: input.proposedRootSha256,
    provenanceClass: input.provenanceClass,
    diodeState: input.diodeState,
    aiDirectSigning: AI_DIRECT_SIGNING,
  };
  return {
    ...body,
    voteDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}

/**
 * Evaluates a single deterministic BFT finality round under N = 5, f = 1, quorum = 4.
 * Accepts optional priorCheckpoint to enforce irreversible TAINTED_EXCHANGE persistence
 * across epochs and view changes, and detects conflicting votes from the same validator
 * or split-root attempts across the quorum.
 */
export function runBftFinalityRound(input: {
  readonly epoch: number;
  readonly view: number;
  readonly votes: ReadonlyArray<BftVote | (Omit<BftVote, "aiDirectSigning"> & { readonly aiDirectSigning: boolean })>;
  readonly priorCheckpoint?: BftCheckpointRecord;
}): BftRoundResult {
  const seenValidatorRoots = new Map<string, Set<string>>();
  const equivocatingValidators = new Set<string>();
  const votesByRoot = new Map<string, Set<string>>();

  let anyTainted = Boolean(input.priorCheckpoint?.permanentlyTainted);
  let anyNcb = input.priorCheckpoint?.provenanceClass === "NCB";

  for (const vote of input.votes) {
    if (vote.aiDirectSigning === true) {
      return {
        ok: false,
        status: "REJECTED_AI_SIGNING",
        epoch: input.epoch,
        view: input.view,
        honestVotesCount: 0,
        quorumRequired: BFT_QUORUM_SIZE,
        equivocatingValidators: [],
        error: {
          code: ERR_AI_SIGNING_FORBIDDEN,
          message: `Rejected BFT vote from "${vote.validatorId}": aiDirectSigning must be false.`,
        },
      };
    }

    if (!VALID_VALIDATOR_IDS.has(vote.validatorId)) {
      return {
        ok: false,
        status: "HALTED_QUORUM_SHORTFALL",
        epoch: input.epoch,
        view: input.view,
        honestVotesCount: 0,
        quorumRequired: BFT_QUORUM_SIZE,
        equivocatingValidators: [],
        error: {
          code: ERR_BFT_UNKNOWN_VALIDATOR,
          message: `Unknown validator slot "${vote.validatorId}".`,
        },
      };
    }

    // Track roots voted by each validator to detect equivocation (double-voting)
    let validatorRoots = seenValidatorRoots.get(vote.validatorId);
    if (!validatorRoots) {
      validatorRoots = new Set<string>();
      seenValidatorRoots.set(vote.validatorId, validatorRoots);
    }
    validatorRoots.add(vote.proposedRootSha256);
    if (validatorRoots.size > 1) {
      equivocatingValidators.add(vote.validatorId);
    }

    if (
      vote.diodeState === "TAINTED_EXCHANGE" ||
      vote.provenanceClass === "NCB"
    ) {
      anyTainted = true;
      anyNcb = true;
    }

    // Enforce irreversible taint persistence across view changes / epochs
    if (
      input.priorCheckpoint &&
      (input.priorCheckpoint.permanentlyTainted ||
        input.priorCheckpoint.diodeState === "TAINTED_EXCHANGE") &&
      (vote.diodeState === "LOCKED_INTERNAL" || vote.provenanceClass === "CB")
    ) {
      return {
        ok: false,
        status: "REJECTED_TAINT_REVERSION",
        epoch: input.epoch,
        view: input.view,
        honestVotesCount: 0,
        quorumRequired: BFT_QUORUM_SIZE,
        equivocatingValidators: Array.from(equivocatingValidators),
        error: {
          code: ERR_BFT_TAINT_REVERSION_BLOCKED,
          message: `Validator "${vote.validatorId}" proposed CB/LOCKED_INTERNAL after a TAINTED_EXCHANGE checkpoint in epoch ${input.priorCheckpoint.epoch} view ${input.priorCheckpoint.view}.`,
        },
      };
    }

    if (vote.epoch === input.epoch && vote.view === input.view) {
      let voters = votesByRoot.get(vote.proposedRootSha256);
      if (!voters) {
        voters = new Set<string>();
        votesByRoot.set(vote.proposedRootSha256, voters);
      }
      voters.add(vote.validatorId);
    }
  }

  // Strip equivocating validators from honest quorum counts
  const equivList = Array.from(equivocatingValidators);
  if (equivList.length > 0) {
    return {
      ok: false,
      status: "HALTED_EQUIVOCATION",
      epoch: input.epoch,
      view: input.view,
      honestVotesCount: 0,
      quorumRequired: BFT_QUORUM_SIZE,
      equivocatingValidators: equivList,
      error: {
        code: ERR_BFT_EQUIVOCATION_DETECTED,
        message: `Equivocation detected across validator(s): ${equivList.join(", ")}. Conflicting epoch roots halted before finality.`,
        details: {
          epoch: String(input.epoch),
          view: String(input.view),
          equivocatingValidators: equivList.join(","),
        },
      },
    };
  }

  // Detect split-root conflict when multiple distinct roots exist in the same epoch/view
  if (votesByRoot.size > 1) {
    return {
      ok: false,
      status: "HALTED_EQUIVOCATION",
      epoch: input.epoch,
      view: input.view,
      honestVotesCount: 0,
      quorumRequired: BFT_QUORUM_SIZE,
      equivocatingValidators: [],
      error: {
        code: ERR_BFT_EQUIVOCATION_DETECTED,
        message: `Split epoch roots (${votesByRoot.size} conflicting roots) detected in epoch ${input.epoch} view ${input.view}. Finality halted to preserve BFT safety.`,
        details: {
          epoch: String(input.epoch),
          view: String(input.view),
          conflictingRootsCount: String(votesByRoot.size),
        },
      },
    };
  }

  const singleEntry = votesByRoot.entries().next();
  if (singleEntry.done) {
    return {
      ok: false,
      status: "HALTED_QUORUM_SHORTFALL",
      epoch: input.epoch,
      view: input.view,
      honestVotesCount: 0,
      quorumRequired: BFT_QUORUM_SIZE,
      equivocatingValidators: [],
      error: {
        code: ERR_BFT_QUORUM_SHORTFALL,
        message: `No validator attestations received for epoch ${input.epoch} view ${input.view}. Need ${BFT_QUORUM_SIZE}/${BFT_VALIDATOR_COUNT}.`,
      },
    };
  }

  const [candidateRoot, honestVotersSet] = singleEntry.value;
  const honestVoters = Array.from(honestVotersSet).sort();

  if (honestVoters.length < BFT_QUORUM_SIZE) {
    return {
      ok: false,
      status: "HALTED_QUORUM_SHORTFALL",
      epoch: input.epoch,
      view: input.view,
      honestVotesCount: honestVoters.length,
      quorumRequired: BFT_QUORUM_SIZE,
      equivocatingValidators: [],
      error: {
        code: ERR_BFT_QUORUM_SHORTFALL,
        message: `Only ${honestVoters.length}/${BFT_VALIDATOR_COUNT} honest attestations received; BFT finality requires at least ${BFT_QUORUM_SIZE} (2f + 1).`,
        details: {
          honestVotesCount: String(honestVoters.length),
          quorumRequired: String(BFT_QUORUM_SIZE),
        },
      },
    };
  }

  const resolvedClass: ProvenanceClass = anyNcb || anyTainted ? "NCB" : "CB";
  const resolvedDiodeState: DiodeState = anyTainted
    ? "TAINTED_EXCHANGE"
    : "LOCKED_INTERNAL";

  const body = {
    schema: "op-bft-checkpoint/5.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    epoch: input.epoch,
    view: input.view,
    finalizedRootSha256: candidateRoot,
    quorumThreshold: BFT_QUORUM_SIZE,
    validatorCount: BFT_VALIDATOR_COUNT,
    maxByzantineFaults: BFT_MAX_FAULTS,
    honestVotesCount: honestVoters.length,
    signingValidators: honestVoters,
    provenanceClass: resolvedClass,
    diodeState: resolvedDiodeState,
    permanentlyTainted: anyTainted,
  };

  return {
    ok: true,
    status: "FINALIZED",
    epoch: input.epoch,
    view: input.view,
    honestVotesCount: honestVoters.length,
    quorumRequired: BFT_QUORUM_SIZE,
    equivocatingValidators: [],
    checkpoint: {
      ...body,
      checkpointDigestSha256: sha256Hex(canonicalJsonStringify(body)),
    },
  };
}
