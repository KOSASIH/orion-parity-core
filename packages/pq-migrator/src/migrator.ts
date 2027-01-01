/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V13.0 Crypto-Agile Post-Quantum Envelope Migrator (op-attest-v13/13.0).
 * Upgrades legacy op-envelope/1.0 through op-passport/12.0 digests across
 * ED25519_SIM -> HYBRID_ED25519_ML_DSA_65_SIM -> ML_DSA_65_SIM while strictly
 * rejecting downgrades, < 3 reviewer quorum, and automated AI signing flags.
 *
 * SIMULATION NOTICE: All suites below are deterministic software digest
 * simulations only — never hardware HSM certification in browser memory.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  OrionParityError,
  sha256Hex,
} from "../../shared/src/index.ts";

export const ATTEST_V13_SCHEMA = "op-attest-v13/13.0" as const;
export const REQUIRED_PQ_QUORUM = 3 as const;

export const ERR_PQ_DOWNGRADE_FORBIDDEN = "ERR_PQ_DOWNGRADE_FORBIDDEN" as const;
export const ERR_PQ_QUORUM_SHORTFALL = "ERR_PQ_QUORUM_SHORTFALL" as const;
export const ERR_PQ_AI_SIGNING_FORBIDDEN = "ERR_PQ_AI_SIGNING_FORBIDDEN" as const;
export const ERR_PQ_INVALID_SOURCE_DIGEST = "ERR_PQ_INVALID_SOURCE_DIGEST" as const;

export type PqAlgorithmSuite =
  | "ED25519_SIM"
  | "HYBRID_ED25519_ML_DSA_65_SIM"
  | "ML_DSA_65_SIM";

export const PQ_SUITE_RANK: Readonly<Record<PqAlgorithmSuite, number>> = {
  ED25519_SIM: 1,
  HYBRID_ED25519_ML_DSA_65_SIM: 2,
  ML_DSA_65_SIM: 3,
};

export const PQ_SUITE_SIMULATION_DISCLAIMER =
  "SIMULATION_ONLY: Deterministic SHA-256 domain-separated digest simulation; does not claim FIPS/HSM hardware certification inside browser memory." as const;

export interface PqReviewerSlotDef {
  readonly slotId: string;
  readonly role: string;
}

export const PQ_REVIEWER_SLOTS: ReadonlyArray<PqReviewerSlotDef> = [
  { slotId: "PQ-HW-01", role: "Root Cryptographic Custodian (Offline)" },
  { slotId: "PQ-HW-02", role: "Independent Protocol Auditor (HSM Slot)" },
  { slotId: "PQ-HW-03", role: "Post-Quantum Migration Steward (Air-Gapped)" },
  { slotId: "PQ-HW-04", role: "Reserve Custody Observer (Cold Verification)" },
  { slotId: "PQ-HW-05", role: "Regional Compliance Liaison (Read-Verify)" },
];

export interface PqReviewerSlot {
  readonly slotId: string;
  readonly role: string;
  readonly approved: boolean;
  readonly slotDigestSha256: string;
}

export interface AttestV13Body {
  readonly schema: typeof ATTEST_V13_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly simulationOnly: true;
  readonly hsmCertifiedInBrowser: false;
  readonly simulationDisclaimer: typeof PQ_SUITE_SIMULATION_DISCLAIMER;
  readonly migrationId: string;
  readonly legacySchema: string;
  readonly legacyDigestSha256: string;
  readonly sourceSuite: PqAlgorithmSuite;
  readonly targetSuite: PqAlgorithmSuite;
  readonly sourceSuiteRank: number;
  readonly targetSuiteRank: number;
  readonly migratedAtIso: string;
  readonly epoch: number;
  readonly replayRootSha256: string;
  readonly sourceSuiteDigestSha256: string;
  readonly targetSuiteDigestSha256: string;
  readonly requiredQuorum: typeof REQUIRED_PQ_QUORUM;
  readonly approvedCount: number;
  readonly reviewerSlots: ReadonlyArray<PqReviewerSlot>;
  readonly domesticRailsDecoupled: ReadonlyArray<"BI-FAST" | "QRIS">;
}

export interface AttestV13Envelope extends AttestV13Body {
  readonly contentDigestSha256: string;
}

export interface MigrateEnvelopeV13Input {
  readonly legacySchema: string;
  readonly legacyDigestSha256: string;
  readonly sourceSuite: PqAlgorithmSuite;
  readonly targetSuite: PqAlgorithmSuite;
  readonly approvedReviewerIds: ReadonlyArray<string>;
  readonly epoch: number;
  readonly replayRootSha256: string;
  readonly migratedAtIso?: string;
  readonly aiDirectSigning?: boolean;
}

export interface VerifyAttestV13Result {
  readonly valid: boolean;
  readonly errorCodes: ReadonlyArray<string>;
  readonly errors: ReadonlyArray<string>;
  readonly nonDowngradeOk: boolean;
  readonly quorumMet: boolean;
  readonly digestMatch: boolean;
  readonly approvedCount: number;
}

const HEX_64_RE = /^[0-9a-f]{64}$/;

function computeSuiteDigest(
  suite: PqAlgorithmSuite,
  legacySchema: string,
  legacyDigestSha256: string,
  replayRootSha256: string
): string {
  return sha256Hex(
    canonicalJsonStringify({
      domain: `ORION_PQ_${suite}`,
      legacySchema,
      legacyDigestSha256,
      replayRootSha256,
      mode: EXECUTION_MODE,
      aiDirectSigning: AI_DIRECT_SIGNING,
      simulationOnly: true,
    })
  );
}

function computePqSlotDigest(
  slotId: string,
  approved: boolean,
  targetSuiteDigestSha256: string,
  epoch: number
): string {
  return sha256Hex(
    canonicalJsonStringify({
      domain: "ORION_PQ_REVIEWER_SLOT",
      slotId,
      approved,
      targetSuiteDigestSha256,
      epoch,
      aiDirectSigning: AI_DIRECT_SIGNING,
    })
  );
}

export function migrateEnvelopeToV13(
  input: MigrateEnvelopeV13Input
): AttestV13Envelope {
  if (input.aiDirectSigning === true) {
    throw new OrionParityError(
      ERR_PQ_AI_SIGNING_FORBIDDEN,
      "Automated AI signing is forbidden during crypto-agile PQ migration."
    );
  }
  const sourceRank = PQ_SUITE_RANK[input.sourceSuite];
  const targetRank = PQ_SUITE_RANK[input.targetSuite];
  if (targetRank < sourceRank) {
    throw new OrionParityError(
      ERR_PQ_DOWNGRADE_FORBIDDEN,
      `Algorithm downgrade forbidden: ${input.sourceSuite} (rank ${String(sourceRank)}) -> ${input.targetSuite} (rank ${String(targetRank)}).`
    );
  }
  if (!HEX_64_RE.test(input.legacyDigestSha256)) {
    throw new OrionParityError(
      ERR_PQ_INVALID_SOURCE_DIGEST,
      "legacyDigestSha256 must be a lowercase 64-character SHA-256 hex string."
    );
  }
  if (!HEX_64_RE.test(input.replayRootSha256)) {
    throw new OrionParityError(
      ERR_PQ_INVALID_SOURCE_DIGEST,
      "replayRootSha256 must be a lowercase 64-character SHA-256 hex string."
    );
  }

  const approvedSet = new Set(input.approvedReviewerIds);
  const validSlotIds = new Set(PQ_REVIEWER_SLOTS.map((s) => s.slotId));
  let uniqueApproved = 0;
  for (const id of approvedSet) {
    if (validSlotIds.has(id)) {
      uniqueApproved += 1;
    }
  }
  if (uniqueApproved < REQUIRED_PQ_QUORUM) {
    throw new OrionParityError(
      ERR_PQ_QUORUM_SHORTFALL,
      `PQ migration requires >= ${String(REQUIRED_PQ_QUORUM)} unique human/hardware reviewer approvals (got ${String(uniqueApproved)}).`
    );
  }

  const sourceSuiteDigestSha256 = computeSuiteDigest(
    input.sourceSuite,
    input.legacySchema,
    input.legacyDigestSha256,
    input.replayRootSha256
  );
  const targetSuiteDigestSha256 = computeSuiteDigest(
    input.targetSuite,
    input.legacySchema,
    input.legacyDigestSha256,
    input.replayRootSha256
  );

  const reviewerSlots: ReadonlyArray<PqReviewerSlot> = PQ_REVIEWER_SLOTS.map(
    (slot) => {
      const approved = approvedSet.has(slot.slotId);
      return {
        slotId: slot.slotId,
        role: slot.role,
        approved,
        slotDigestSha256: computePqSlotDigest(
          slot.slotId,
          approved,
          targetSuiteDigestSha256,
          input.epoch
        ),
      };
    }
  );

  const approvedCount = reviewerSlots.filter((s) => s.approved).length;
  const migrationId = `OP-PQ13-EP${String(input.epoch)}-${input.targetSuite.slice(0, 6)}-${input.legacyDigestSha256.slice(0, 8).toUpperCase()}`;

  const body: AttestV13Body = {
    schema: ATTEST_V13_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    simulationOnly: true,
    hsmCertifiedInBrowser: false,
    simulationDisclaimer: PQ_SUITE_SIMULATION_DISCLAIMER,
    migrationId,
    legacySchema: input.legacySchema,
    legacyDigestSha256: input.legacyDigestSha256,
    sourceSuite: input.sourceSuite,
    targetSuite: input.targetSuite,
    sourceSuiteRank: sourceRank,
    targetSuiteRank: targetRank,
    migratedAtIso: input.migratedAtIso ?? "2027-01-01T04:22:00.000Z",
    epoch: input.epoch,
    replayRootSha256: input.replayRootSha256,
    sourceSuiteDigestSha256,
    targetSuiteDigestSha256,
    requiredQuorum: REQUIRED_PQ_QUORUM,
    approvedCount,
    reviewerSlots,
    domesticRailsDecoupled: ["BI-FAST", "QRIS"],
  };

  const contentDigestSha256 = sha256Hex(canonicalJsonStringify(body));
  return { ...body, contentDigestSha256 };
}

export function verifyAttestV13(
  envelope: AttestV13Envelope
): VerifyAttestV13Result {
  const errorCodes: string[] = [];
  const errors: string[] = [];

  if ((envelope as { readonly aiDirectSigning?: unknown }).aiDirectSigning !== false) {
    errorCodes.push(ERR_PQ_AI_SIGNING_FORBIDDEN);
    errors.push("aiDirectSigning must be strictly false.");
  }

  const expectedSrcRank = PQ_SUITE_RANK[envelope.sourceSuite];
  const expectedTgtRank = PQ_SUITE_RANK[envelope.targetSuite];
  const nonDowngradeOk =
    expectedSrcRank !== undefined &&
    expectedTgtRank !== undefined &&
    envelope.sourceSuiteRank === expectedSrcRank &&
    envelope.targetSuiteRank === expectedTgtRank &&
    expectedTgtRank >= expectedSrcRank;
  if (!nonDowngradeOk) {
    errorCodes.push(ERR_PQ_DOWNGRADE_FORBIDDEN);
    errors.push("Algorithm suite downgrade or invalid suite rank detected.");
  }

  const expectedSrcDigest = computeSuiteDigest(
    envelope.sourceSuite,
    envelope.legacySchema,
    envelope.legacyDigestSha256,
    envelope.replayRootSha256
  );
  const expectedTgtDigest = computeSuiteDigest(
    envelope.targetSuite,
    envelope.legacySchema,
    envelope.legacyDigestSha256,
    envelope.replayRootSha256
  );

  const seenSlots = new Set<string>();
  let verifiedApproved = 0;
  let slotTampered = false;
  for (const slot of envelope.reviewerSlots) {
    if (seenSlots.has(slot.slotId)) {
      slotTampered = true;
      continue;
    }
    seenSlots.add(slot.slotId);
    const expectedSlotDigest = computePqSlotDigest(
      slot.slotId,
      slot.approved,
      expectedTgtDigest,
      envelope.epoch
    );
    if (slot.slotDigestSha256 !== expectedSlotDigest) {
      slotTampered = true;
    }
    if (slot.approved) {
      verifiedApproved += 1;
    }
  }

  const quorumMet =
    verifiedApproved >= REQUIRED_PQ_QUORUM &&
    envelope.approvedCount === verifiedApproved;
  if (!quorumMet) {
    errorCodes.push(ERR_PQ_QUORUM_SHORTFALL);
    errors.push(
      `Reviewer quorum shortfall: ${String(verifiedApproved)}/${String(REQUIRED_PQ_QUORUM)}.`
    );
  }

  const { contentDigestSha256, ...body } = envelope;
  const expectedContentDigest = sha256Hex(canonicalJsonStringify(body));
  const digestMatch =
    envelope.schema === ATTEST_V13_SCHEMA &&
    envelope.mode === EXECUTION_MODE &&
    envelope.simulationOnly === true &&
    envelope.hsmCertifiedInBrowser === false &&
    envelope.sourceSuiteDigestSha256 === expectedSrcDigest &&
    envelope.targetSuiteDigestSha256 === expectedTgtDigest &&
    !slotTampered &&
    contentDigestSha256 === expectedContentDigest;

  if (!digestMatch) {
    errorCodes.push(ERR_PQ_INVALID_SOURCE_DIGEST);
    errors.push("One or more SHA-256 digests or simulation headers failed verification.");
  }

  return {
    valid: errorCodes.length === 0,
    errorCodes,
    errors,
    nonDowngradeOk,
    quorumMet,
    digestMatch,
    approvedCount: verifiedApproved,
  };
}
