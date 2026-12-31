/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * Layer 1 — ZK-MLN (Zero-Knowledge Merkle Lineage) proof builder & verifier.
 * Distinguishes CB (Clean/Bound) origin from NCB (Non-Clean/Exchange) origin using
 * domain-separated SHA-256 Merkle trees without exposing raw user identifiers.
 */

import {
  OrionParityError,
  type ProvenanceClass,
  sha256Hex,
} from "../../shared/src/index.ts";

export interface LineageEventInput {
  readonly eventId: string;
  /** Raw user identifier — hashed with a deterministic salt and NEVER stored in leaves. */
  readonly rawSubjectId: string;
  readonly originClass: ProvenanceClass;
  readonly amountMicroPi: bigint;
  readonly epoch: number;
  readonly channelTag: string;
}

export interface BlindedLineageLeaf {
  readonly index: number;
  readonly eventId: string;
  readonly blindedSubjectCommitment: string;
  readonly originClass: ProvenanceClass;
  readonly amountMicroPi: string;
  readonly epoch: number;
  readonly channelTag: string;
  readonly leafHash: string;
}

export interface MerkleSiblingStep {
  readonly position: "left" | "right";
  readonly siblingHash: string;
}

export interface LineageMerkleProof {
  readonly leafIndex: number;
  readonly leafHash: string;
  readonly root: string;
  readonly originClass: ProvenanceClass;
  readonly blindedSubjectCommitment: string;
  readonly amountMicroPi: string;
  readonly epoch: number;
  readonly path: ReadonlyArray<MerkleSiblingStep>;
}

export interface LineageMerkleTree {
  readonly root: string;
  readonly commitmentSaltHash: string;
  readonly leaves: ReadonlyArray<BlindedLineageLeaf>;
  readonly levels: ReadonlyArray<ReadonlyArray<string>>;
}

export interface LineageVerificationResult {
  readonly valid: boolean;
  readonly computedRoot: string;
  readonly expectedRoot: string;
  readonly reason: string;
  readonly errorCode?: string;
}

const LEAF_DOMAIN_PREFIX = "ORION-PARITY:ZK-MLN:LEAF:v1|";
const NODE_DOMAIN_PREFIX = "ORION-PARITY:ZK-MLN:NODE:v1|";
const SUBJECT_DOMAIN_PREFIX = "ORION-PARITY:ZK-MLN:SUBJ:v1|";

export function deriveBlindedSubjectCommitment(
  rawSubjectId: string,
  domainSalt: string
): string {
  return sha256Hex(`${SUBJECT_DOMAIN_PREFIX}${domainSalt}|${rawSubjectId}`);
}

export function hashLineageLeaf(leaf: {
  readonly eventId: string;
  readonly blindedSubjectCommitment: string;
  readonly originClass: ProvenanceClass;
  readonly amountMicroPi: string;
  readonly epoch: number;
  readonly channelTag: string;
}): string {
  return sha256Hex(
    `${LEAF_DOMAIN_PREFIX}${leaf.eventId}|${leaf.blindedSubjectCommitment}|${leaf.originClass}|${leaf.amountMicroPi}|${leaf.epoch}|${leaf.channelTag}`
  );
}

export function hashInternalNode(leftHex: string, rightHex: string): string {
  return sha256Hex(`${NODE_DOMAIN_PREFIX}${leftHex}|${rightHex}`);
}

export function buildLineageMerkleTree(
  events: ReadonlyArray<LineageEventInput>,
  domainSalt = "SDCS-OMEGA-SANDBOX-EPOCH-SALT"
): LineageMerkleTree {
  if (events.length === 0) {
    throw new OrionParityError(
      "ERR_EMPTY_LINEAGE_TREE",
      "At least one lineage event is required to construct a ZK-MLN Merkle tree."
    );
  }

  const leaves: BlindedLineageLeaf[] = events.map((event, index) => {
    if (event.amountMicroPi < 0n) {
      throw new OrionParityError(
        "ERR_NEGATIVE_AMOUNT",
        "Lineage event amountMicroPi cannot be negative.",
        { eventId: event.eventId }
      );
    }
    const blindedSubjectCommitment = deriveBlindedSubjectCommitment(
      event.rawSubjectId,
      domainSalt
    );
    const amountStr = event.amountMicroPi.toString(10);
    const leafHash = hashLineageLeaf({
      eventId: event.eventId,
      blindedSubjectCommitment,
      originClass: event.originClass,
      amountMicroPi: amountStr,
      epoch: event.epoch,
      channelTag: event.channelTag,
    });
    return {
      index,
      eventId: event.eventId,
      blindedSubjectCommitment,
      originClass: event.originClass,
      amountMicroPi: amountStr,
      epoch: event.epoch,
      channelTag: event.channelTag,
      leafHash,
    };
  });

  const levels: string[][] = [leaves.map((l) => l.leafHash)];
  let current = levels[0] ?? [];

  while (current.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < current.length; i += 2) {
      const left = current[i] ?? "";
      const right = current[i + 1] ?? left;
      next.push(hashInternalNode(left, right));
    }
    levels.push(next);
    current = next;
  }

  const root = current[0] ?? "";
  return {
    root,
    commitmentSaltHash: sha256Hex(`SALT|${domainSalt}`),
    leaves,
    levels,
  };
}

export function generateLineageProof(
  tree: LineageMerkleTree,
  leafIndex: number
): LineageMerkleProof {
  const leaf = tree.leaves[leafIndex];
  if (!leaf) {
    throw new OrionParityError(
      "ERR_LEAF_OUT_OF_RANGE",
      `Leaf index ${leafIndex} does not exist in ZK-MLN tree.`,
      { leafIndex: String(leafIndex), leafCount: String(tree.leaves.length) }
    );
  }

  const path: MerkleSiblingStep[] = [];
  let idx = leafIndex;

  for (let lvl = 0; lvl < tree.levels.length - 1; lvl += 1) {
    const levelNodes = tree.levels[lvl] ?? [];
    const isRightChild = idx % 2 === 1;
    const siblingIdx = isRightChild ? idx - 1 : idx + 1;
    const siblingHash = levelNodes[siblingIdx] ?? levelNodes[idx] ?? "";
    path.push({
      position: isRightChild ? "left" : "right",
      siblingHash,
    });
    idx = Math.floor(idx / 2);
  }

  return {
    leafIndex,
    leafHash: leaf.leafHash,
    root: tree.root,
    originClass: leaf.originClass,
    blindedSubjectCommitment: leaf.blindedSubjectCommitment,
    amountMicroPi: leaf.amountMicroPi,
    epoch: leaf.epoch,
    path,
  };
}

export function verifyLineageProof(
  proof: LineageMerkleProof,
  expectedRoot: string,
  expectedLeaf?: {
    readonly eventId: string;
    readonly channelTag: string;
    readonly originClass: ProvenanceClass;
    readonly amountMicroPi: string;
    readonly epoch: number;
    readonly blindedSubjectCommitment: string;
  }
): LineageVerificationResult {
  if (expectedLeaf) {
    const recomputedLeafHash = hashLineageLeaf(expectedLeaf);
    if (recomputedLeafHash !== proof.leafHash) {
      return {
        valid: false,
        computedRoot: "",
        expectedRoot,
        reason:
          "Leaf payload hash mismatch — provenance class, amount, or commitment was tampered.",
        errorCode: "ERR_ZK_MLN_LEAF_TAMPERED",
      };
    }
  }

  let acc = proof.leafHash;
  for (const step of proof.path) {
    if (step.position === "left") {
      acc = hashInternalNode(step.siblingHash, acc);
    } else {
      acc = hashInternalNode(acc, step.siblingHash);
    }
  }

  if (acc !== expectedRoot) {
    return {
      valid: false,
      computedRoot: acc,
      expectedRoot,
      reason:
        "Merkle root mismatch — proof path or leaf digest does not match anchored ZK-MLN root.",
      errorCode: "ERR_ZK_MLN_ROOT_MISMATCH",
    };
  }

  return {
    valid: true,
    computedRoot: acc,
    expectedRoot,
    reason: `ZK-MLN proof verified for ${proof.originClass} provenance without exposing raw user identifiers.`,
  };
}

/**
 * Guarantees that a leaf collection never leaks raw user identifiers.
 */
export function containsRawIdentifier(
  tree: LineageMerkleTree,
  rawSubjectId: string
): boolean {
  const serialized = JSON.stringify(tree);
  return serialized.includes(rawSubjectId);
}
