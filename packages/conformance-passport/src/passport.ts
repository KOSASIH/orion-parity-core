/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V12.0 Cross-Project Conformance Passport (op-passport/12.0).
 * Deterministically binds an adapter profile, op-conformance/4.0 vector digest,
 * op-ecosystem/11.0 integer compatibility score (0..100), epoch validity window,
 * and 3-of-5 human/hardware reviewer slot hashes with AI_DIRECT_SIGNING = false.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  OrionParityError,
  sha256Hex,
} from "../../shared/src/index.ts";
import {
  runConformanceSuite,
  type VenueConformanceProfile,
} from "../../conformance-suite/src/index.ts";
import type { BridgeProfile } from "../../ecosystem-bridge/src/index.ts";
import { evaluateAdoptionChecklist } from "../../adoption-kit/src/index.ts";
import { ECOSYSTEM_SCHEMA } from "../../adoption-registry/src/index.ts";

export const PASSPORT_SCHEMA = "op-passport/12.0" as const;
export const REQUIRED_REVIEWER_QUORUM = 3 as const;

export const ERR_PASSPORT_EXPIRED = "ERR_PASSPORT_EXPIRED" as const;
export const ERR_PASSPORT_DIGEST_INVALID = "ERR_PASSPORT_DIGEST_INVALID" as const;
export const ERR_PASSPORT_QUORUM_SHORTFALL = "ERR_PASSPORT_QUORUM_SHORTFALL" as const;
export const ERR_PASSPORT_AI_SIGNING_FORBIDDEN = "ERR_PASSPORT_AI_SIGNING_FORBIDDEN" as const;
export const ERR_PASSPORT_INVALID_WINDOW = "ERR_PASSPORT_INVALID_WINDOW" as const;

export type PassportSourceLabel =
  | "SANDBOX_DETERMINISTIC"
  | "USER_IMPORTED_FILE";

export interface ReviewerSlotDef {
  readonly slotId: string;
  readonly role: string;
}

export const PASSPORT_REVIEWER_SLOTS: ReadonlyArray<ReviewerSlotDef> = [
  { slotId: "HW-REV-01", role: "Lead Protocol Architect (Hardware Key)" },
  { slotId: "HW-REV-02", role: "Independent Security Auditor (HSM)" },
  { slotId: "HW-REV-03", role: "Ecosystem Bridge Steward (Air-Gapped)" },
  { slotId: "HW-REV-04", role: "Reserve Custody Observer (Cold Slot)" },
  { slotId: "HW-REV-05", role: "Regional Compliance Liaison (Read-Verify)" },
];

export interface PassportReviewerSlot {
  readonly slotId: string;
  readonly role: string;
  readonly approved: boolean;
  readonly slotDigestSha256: string;
}

export interface ConformancePassportBodyV12 {
  readonly schema: typeof PASSPORT_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly sourceLabel: PassportSourceLabel;
  readonly passportId: string;
  readonly projectSlug: string;
  readonly projectName: string;
  readonly adapterProfile: BridgeProfile;
  readonly conformanceVenue: VenueConformanceProfile;
  readonly conformanceSchema: "op-conformance/4.0";
  readonly conformanceDigestSha256: string;
  readonly ecosystemSchema: typeof ECOSYSTEM_SCHEMA;
  readonly compatibilityScorePercent: string;
  readonly issuedAtIso: string;
  readonly validFromEpoch: number;
  readonly validUntilEpoch: number;
  readonly requiredQuorum: typeof REQUIRED_REVIEWER_QUORUM;
  readonly approvedCount: number;
  readonly reviewerSlots: ReadonlyArray<PassportReviewerSlot>;
  readonly domesticRailsDecoupled: ReadonlyArray<"BI-FAST" | "QRIS">;
}

export interface ConformancePassportV12 extends ConformancePassportBodyV12 {
  readonly contentDigestSha256: string;
}

export interface IssuePassportInput {
  readonly projectSlug: string;
  readonly projectName: string;
  readonly adapterProfile: BridgeProfile;
  readonly conformanceVenue: VenueConformanceProfile;
  readonly approvedReviewerIds: ReadonlyArray<string>;
  readonly validFromEpoch: number;
  readonly validUntilEpoch: number;
  readonly issuedAtIso?: string;
  readonly sourceLabel?: PassportSourceLabel;
  readonly aiDirectSigning?: boolean;
}

export interface PassportVerificationResult {
  readonly valid: boolean;
  readonly digestMatch: boolean;
  readonly quorumMet: boolean;
  readonly expired: boolean;
  readonly notYetValid: boolean;
  readonly aiDirectSigningForbidden: boolean;
  readonly approvedCount: number;
  readonly requiredQuorum: number;
  readonly currentEpoch: number;
  readonly errorCodes: ReadonlyArray<string>;
  readonly errors: ReadonlyArray<string>;
}

function computeSlotDigest(
  slotId: string,
  approved: boolean,
  conformanceDigestSha256: string,
  validFromEpoch: number,
  validUntilEpoch: number
): string {
  return sha256Hex(
    canonicalJsonStringify({
      slotId,
      approved,
      conformanceDigestSha256,
      validFromEpoch,
      validUntilEpoch,
      aiDirectSigning: AI_DIRECT_SIGNING,
    })
  );
}

export function issueConformancePassport(
  input: IssuePassportInput
): ConformancePassportV12 {
  if (input.aiDirectSigning === true) {
    throw new OrionParityError(
      ERR_PASSPORT_AI_SIGNING_FORBIDDEN,
      "Automated AI signing is forbidden for op-passport/12.0 issuance."
    );
  }
  if (
    !Number.isInteger(input.validFromEpoch) ||
    !Number.isInteger(input.validUntilEpoch) ||
    input.validFromEpoch < 1 ||
    input.validUntilEpoch < input.validFromEpoch
  ) {
    throw new OrionParityError(
      ERR_PASSPORT_INVALID_WINDOW,
      "validUntilEpoch must be an integer >= validFromEpoch (>= 1)."
    );
  }

  const slug = input.projectSlug.trim().toLowerCase().replace(/[^a-z0-9-_]/g, "-");
  if (!slug) {
    throw new OrionParityError(
      ERR_PASSPORT_DIGEST_INVALID,
      "projectSlug must be non-empty."
    );
  }

  const report = runConformanceSuite(input.conformanceVenue);
  const checklist = evaluateAdoptionChecklist(input.conformanceVenue);
  const approvedSet = new Set(input.approvedReviewerIds);

  const reviewerSlots: ReadonlyArray<PassportReviewerSlot> =
    PASSPORT_REVIEWER_SLOTS.map((slot) => {
      const approved = approvedSet.has(slot.slotId);
      return {
        slotId: slot.slotId,
        role: slot.role,
        approved,
        slotDigestSha256: computeSlotDigest(
          slot.slotId,
          approved,
          report.contentDigestSha256,
          input.validFromEpoch,
          input.validUntilEpoch
        ),
      };
    });

  const approvedCount = reviewerSlots.filter((s) => s.approved).length;
  const passportId = `OP-PASS-${slug.toUpperCase().slice(0, 18)}-${String(input.validFromEpoch)}-${String(input.validUntilEpoch)}`;

  const body: ConformancePassportBodyV12 = {
    schema: PASSPORT_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    sourceLabel: input.sourceLabel ?? "SANDBOX_DETERMINISTIC",
    passportId,
    projectSlug: slug,
    projectName: input.projectName.trim() || slug,
    adapterProfile: input.adapterProfile,
    conformanceVenue: input.conformanceVenue,
    conformanceSchema: "op-conformance/4.0",
    conformanceDigestSha256: report.contentDigestSha256,
    ecosystemSchema: ECOSYSTEM_SCHEMA,
    compatibilityScorePercent: checklist.scorePercent,
    issuedAtIso: input.issuedAtIso ?? "2026-12-31T04:22:00.000Z",
    validFromEpoch: input.validFromEpoch,
    validUntilEpoch: input.validUntilEpoch,
    requiredQuorum: REQUIRED_REVIEWER_QUORUM,
    approvedCount,
    reviewerSlots,
    domesticRailsDecoupled: ["BI-FAST", "QRIS"],
  };

  const contentDigestSha256 = sha256Hex(canonicalJsonStringify(body));
  return { ...body, contentDigestSha256 };
}

export function verifyConformancePassport(
  passport: ConformancePassportV12,
  options?: { readonly currentEpoch?: number }
): PassportVerificationResult {
  const currentEpoch = options?.currentEpoch ?? passport.validFromEpoch;
  const errorCodes: string[] = [];
  const errors: string[] = [];

  const aiDirectSigningForbidden =
    (passport as { readonly aiDirectSigning?: unknown }).aiDirectSigning !== false;
  if (aiDirectSigningForbidden) {
    errorCodes.push(ERR_PASSPORT_AI_SIGNING_FORBIDDEN);
    errors.push("Passport rejected: aiDirectSigning must be strictly false.");
  }

  const { contentDigestSha256, ...body } = passport;
  const expectedDigest = sha256Hex(canonicalJsonStringify(body));
  const digestMatch =
    typeof contentDigestSha256 === "string" &&
    expectedDigest === contentDigestSha256 &&
    passport.schema === PASSPORT_SCHEMA &&
    passport.mode === EXECUTION_MODE;

  if (!digestMatch) {
    errorCodes.push(ERR_PASSPORT_DIGEST_INVALID);
    errors.push("Passport SHA-256 contentDigestSha256 mismatch or invalid envelope header.");
  }

  // Re-verify unique known reviewer slots and their deterministic slot hashes
  const seenSlots = new Set<string>();
  let verifiedApprovedCount = 0;
  let slotTampered = false;
  for (const slot of passport.reviewerSlots) {
    if (seenSlots.has(slot.slotId)) {
      slotTampered = true;
      continue;
    }
    seenSlots.add(slot.slotId);
    const expectedSlotDigest = computeSlotDigest(
      slot.slotId,
      slot.approved,
      passport.conformanceDigestSha256,
      passport.validFromEpoch,
      passport.validUntilEpoch
    );
    if (slot.slotDigestSha256 !== expectedSlotDigest) {
      slotTampered = true;
    }
    if (slot.approved) {
      verifiedApprovedCount += 1;
    }
  }
  if (slotTampered && !errorCodes.includes(ERR_PASSPORT_DIGEST_INVALID)) {
    errorCodes.push(ERR_PASSPORT_DIGEST_INVALID);
    errors.push("Passport reviewer slot hash verification failed.");
  }

  const quorumMet =
    verifiedApprovedCount >= REQUIRED_REVIEWER_QUORUM &&
    passport.approvedCount === verifiedApprovedCount;
  if (!quorumMet) {
    errorCodes.push(ERR_PASSPORT_QUORUM_SHORTFALL);
    errors.push(
      `Reviewer quorum shortfall: ${String(verifiedApprovedCount)}/${String(REQUIRED_REVIEWER_QUORUM)} required approvals.`
    );
  }

  const windowValid =
    Number.isInteger(passport.validFromEpoch) &&
    Number.isInteger(passport.validUntilEpoch) &&
    passport.validFromEpoch >= 1 &&
    passport.validUntilEpoch >= passport.validFromEpoch;
  if (!windowValid) {
    errorCodes.push(ERR_PASSPORT_INVALID_WINDOW);
    errors.push("Passport epoch validity window is invalid.");
  }

  const expired = currentEpoch > passport.validUntilEpoch;
  const notYetValid = currentEpoch < passport.validFromEpoch;
  if (expired || notYetValid) {
    errorCodes.push(ERR_PASSPORT_EXPIRED);
    errors.push(
      expired
        ? `Passport expired at epoch ${String(passport.validUntilEpoch)} (current epoch ${String(currentEpoch)}).`
        : `Passport not valid until epoch ${String(passport.validFromEpoch)} (current epoch ${String(currentEpoch)}).`
    );
  }

  return {
    valid: errorCodes.length === 0,
    digestMatch: digestMatch && !slotTampered,
    quorumMet,
    expired,
    notYetValid,
    aiDirectSigningForbidden,
    approvedCount: verifiedApprovedCount,
    requiredQuorum: REQUIRED_REVIEWER_QUORUM,
    currentEpoch,
    errorCodes,
    errors,
  };
}

export function createDefaultPassports(
  validFromEpoch = 1,
  validUntilEpoch = 200
): ReadonlyArray<ConformancePassportV12> {
  const defaultSigners = ["HW-REV-01", "HW-REV-02", "HW-REV-03"];
  return [
    issueConformancePassport({
      projectSlug: "pidualtx-adapter",
      projectName: "PiDualTx Dual-Balance Adapter",
      adapterProfile: "pidualtx",
      conformanceVenue: "WALLET_PROVIDER_SDK",
      approvedReviewerIds: defaultSigners,
      validFromEpoch,
      validUntilEpoch,
    }),
    issueConformancePassport({
      projectSlug: "aether-pi-ap-osdc",
      projectName: "AETHER-PI (AP-OSDC) Bridge",
      adapterProfile: "aether-pi",
      conformanceVenue: "EXCHANGE_DEPOSIT_GATEWAY",
      approvedReviewerIds: defaultSigners,
      validFromEpoch,
      validUntilEpoch,
    }),
    issueConformancePassport({
      projectSlug: "pi-stable-revoluter-core",
      projectName: "pi-stable-revoluter-core Reserve Adapter",
      adapterProfile: "stable-revoluter",
      conformanceVenue: "CUSTODIAN_VAULT_ADAPTER",
      approvedReviewerIds: defaultSigners,
      validFromEpoch,
      validUntilEpoch,
    }),
    issueConformancePassport({
      projectSlug: "community-custom-dapp",
      projectName: "Community Custom DApp Profile",
      adapterProfile: "custom",
      conformanceVenue: "DOMESTIC_RAIL_SIMULATOR",
      approvedReviewerIds: defaultSigners,
      validFromEpoch,
      validUntilEpoch,
    }),
  ];
}
