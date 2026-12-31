/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V3.0 Append-Only SHA-256 Hash-Chained Proof Archive (op-proof-bundle/3.0).
 * Combines:
 *   - op-envelope/1.0 attestation receipt
 *   - packages/chaos-lab fault digest
 *   - op-readiness/2.0 readiness gate snapshot
 *   - packages/cold-ceremony batch seal (threshold 3-of-5)
 *
 * Offline verifier fails on ANY broken hash link, tampered BigInt string,
 * aiDirectSigning !== false, or missing/shortfall quorum approval.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  sha256Hex,
} from "../../shared/src/index.ts";
import {
  type OpEnvelopeV1,
  verifyOpEnvelopeReadOnly,
} from "../../pq-attest/src/index.ts";
import { type ChaosFaultReport } from "../../chaos-lab/src/index.ts";
import { type ReadinessBundleV2 } from "../../readiness-gate/src/index.ts";
import { type CeremonySealedSeal } from "../../cold-ceremony/src/index.ts";

export const PROOF_BUNDLE_SCHEMA = "op-proof-bundle/3.0" as const;
export const GENESIS_PREV_HASH = "0".repeat(64);

export interface ProofArchiveRecord {
  readonly seq: number;
  readonly epoch: number;
  readonly recordedAtIso: string;
  readonly prevHashSha256: string;
  readonly envelope: OpEnvelopeV1;
  readonly chaosReportDigestSha256: string;
  readonly readinessDigestSha256: string;
  readonly readinessOverallStatus: "PASS" | "FAIL";
  readonly ceremonySeal: CeremonySealedSeal;
  readonly entryHashSha256: string;
}

export interface ProofBundleV3 {
  readonly schema: "op-proof-bundle/3.0";
  readonly mode: "SIMULATION / SANDBOX";
  readonly aiDirectSigning: false;
  readonly entryCount: number;
  readonly genesisPrevHashSha256: string;
  readonly headHashSha256: string;
  readonly entries: ReadonlyArray<ProofArchiveRecord>;
  readonly bundleDigestSha256: string;
}

export interface ArchiveVerificationResult {
  readonly valid: boolean;
  readonly entryCount: number;
  readonly hashChainValid: boolean;
  readonly envelopesValid: boolean;
  readonly quorumSealsValid: boolean;
  readonly bundleDigestValid: boolean;
  readonly aiSigningLockedFalse: boolean;
  readonly errors: ReadonlyArray<string>;
}

const UINT_RE = /^(0|[1-9][0-9]*)$/;
const HEX64_RE = /^[0-9a-f]{64}$/;

function computeEntryHash(recordWithoutHash: Omit<ProofArchiveRecord, "entryHashSha256">): string {
  return sha256Hex(canonicalJsonStringify(recordWithoutHash));
}

function computeBundleDigest(bundleWithoutDigest: Omit<ProofBundleV3, "bundleDigestSha256">): string {
  return sha256Hex(canonicalJsonStringify(bundleWithoutDigest));
}

export function createEmptyProofBundle(): ProofBundleV3 {
  const body = {
    schema: PROOF_BUNDLE_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    entryCount: 0,
    genesisPrevHashSha256: GENESIS_PREV_HASH,
    headHashSha256: GENESIS_PREV_HASH,
    entries: [] as ReadonlyArray<ProofArchiveRecord>,
  };
  return {
    ...body,
    bundleDigestSha256: computeBundleDigest(body),
  };
}

export function appendProofArchiveEntry(
  bundle: ProofBundleV3,
  input: {
    readonly envelope: OpEnvelopeV1;
    readonly chaosReport: ChaosFaultReport;
    readonly readinessBundle: ReadinessBundleV2;
    readonly ceremonySeal: CeremonySealedSeal;
    readonly recordedAtIso?: string;
  }
): ProofBundleV3 {
  const seq = bundle.entries.length + 1;
  const prevHashSha256 =
    bundle.entries[bundle.entries.length - 1]?.entryHashSha256 ??
    GENESIS_PREV_HASH;
  const recordedAtIso = input.recordedAtIso ?? "2026-12-31T02:39:00.000Z";

  const recordBody: Omit<ProofArchiveRecord, "entryHashSha256"> = {
    seq,
    epoch: input.envelope.epoch,
    recordedAtIso,
    prevHashSha256,
    envelope: input.envelope,
    chaosReportDigestSha256: input.chaosReport.contentDigestSha256,
    readinessDigestSha256: input.readinessBundle.contentDigestSha256,
    readinessOverallStatus: input.readinessBundle.overallStatus,
    ceremonySeal: input.ceremonySeal,
  };

  const entryHashSha256 = computeEntryHash(recordBody);
  const fullRecord: ProofArchiveRecord = {
    ...recordBody,
    entryHashSha256,
  };

  const nextEntries = [...bundle.entries, fullRecord];
  const bundleBody = {
    schema: PROOF_BUNDLE_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    entryCount: nextEntries.length,
    genesisPrevHashSha256: GENESIS_PREV_HASH,
    headHashSha256: entryHashSha256,
    entries: nextEntries,
  };

  return {
    ...bundleBody,
    bundleDigestSha256: computeBundleDigest(bundleBody),
  };
}

/**
 * Offline deterministic verifier checking EVERY hash link, BigInt decimal string,
 * op-envelope/1.0 invariant, ceremony quorum seal, and bundle root digest.
 */
export function verifyProofBundleOffline(
  bundle: ProofBundleV3
): ArchiveVerificationResult {
  const errors: string[] = [];
  let hashChainValid = true;
  let envelopesValid = true;
  let quorumSealsValid = true;
  let aiSigningLockedFalse = true;

  if (bundle.schema !== PROOF_BUNDLE_SCHEMA) {
    errors.push(`Invalid schema: expected ${PROOF_BUNDLE_SCHEMA}.`);
  }
  if (bundle.mode !== EXECUTION_MODE) {
    errors.push(`Invalid execution mode: expected ${EXECUTION_MODE}.`);
  }
  if (bundle.aiDirectSigning !== false) {
    aiSigningLockedFalse = false;
    errors.push("Governance violation: bundle.aiDirectSigning must be false.");
  }
  if (bundle.entryCount !== bundle.entries.length) {
    hashChainValid = false;
    errors.push(
      `entryCount mismatch: declared ${bundle.entryCount}, actual ${bundle.entries.length}.`
    );
  }

  let expectedPrevHash = GENESIS_PREV_HASH;
  for (let i = 0; i < bundle.entries.length; i += 1) {
    const rec = bundle.entries[i];
    if (!rec) continue;

    if (rec.seq !== i + 1) {
      hashChainValid = false;
      errors.push(`Entry #${i} has unexpected sequence number ${rec.seq}.`);
    }

    if (rec.prevHashSha256 !== expectedPrevHash) {
      hashChainValid = false;
      errors.push(
        `Hash chain break at entry #${rec.seq}: prevHash mismatch.`
      );
    }

    const { entryHashSha256, ...body } = rec;
    const recomputedEntryHash = computeEntryHash(body);
    if (entryHashSha256 !== recomputedEntryHash) {
      hashChainValid = false;
      errors.push(
        `Entry #${rec.seq} hash mismatch: content appears tampered.`
      );
    }

    // Validate BigInt decimal string fields strictly
    const numericFields: ReadonlyArray<[string, string]> = [
      ["amountMicroPi", rec.envelope.amountMicroPi],
      ["pegUsdMicro", rec.envelope.pegUsdMicro],
      ["fxUsdIdr", rec.envelope.fxUsdIdr],
      ["valuationUsdMicro", rec.envelope.valuationUsdMicro],
      ["valuationIdrMicro", rec.envelope.valuationIdrMicro],
      ["reserveCoverageBps", rec.envelope.reserveCoverageBps],
    ];
    for (const [fieldName, val] of numericFields) {
      if (!UINT_RE.test(val)) {
        envelopesValid = false;
        errors.push(`Entry #${rec.seq} invalid BigInt decimal string for "${fieldName}".`);
      }
    }

    // Validate embedded op-envelope/1.0
    const envReport = verifyOpEnvelopeReadOnly(rec.envelope);
    if (!envReport.valid) {
      envelopesValid = false;
      errors.push(`Entry #${rec.seq} envelope failed audit: ${envReport.errors.join("; ")}`);
    }
    if (!envReport.aiSigningLockedFalse) {
      aiSigningLockedFalse = false;
    }

    // Validate embedded ceremony seal (threshold = 3 unique signers, aiDirectSigning = false)
    if (rec.ceremonySeal.aiDirectSigning !== false) {
      aiSigningLockedFalse = false;
      quorumSealsValid = false;
      errors.push(`Entry #${rec.seq} ceremony seal violates aiDirectSigning=false.`);
    }
    const uniqueSigners = new Set(rec.ceremonySeal.approvedSignerIds);
    if (uniqueSigners.size < 3 || uniqueSigners.size !== rec.ceremonySeal.approvedSignerIds.length) {
      quorumSealsValid = false;
      errors.push(
        `Entry #${rec.seq} ceremony seal has invalid quorum (${uniqueSigners.size} unique of ${rec.ceremonySeal.approvedSignerIds.length}).`
      );
    }

    if (!HEX64_RE.test(rec.chaosReportDigestSha256) || !HEX64_RE.test(rec.readinessDigestSha256)) {
      hashChainValid = false;
      errors.push(`Entry #${rec.seq} contains malformed SHA-256 digest reference.`);
    }

    expectedPrevHash = entryHashSha256;
  }

  if (bundle.headHashSha256 !== expectedPrevHash) {
    hashChainValid = false;
    errors.push("bundle.headHashSha256 does not match final entry hash.");
  }

  const { bundleDigestSha256, ...bundleBody } = bundle;
  const recomputedBundleDigest = computeBundleDigest(bundleBody);
  const bundleDigestValid = bundleDigestSha256 === recomputedBundleDigest;
  if (!bundleDigestValid) {
    errors.push("bundle.bundleDigestSha256 mismatch — bundle was modified.");
  }

  return {
    valid:
      errors.length === 0 &&
      hashChainValid &&
      envelopesValid &&
      quorumSealsValid &&
      bundleDigestValid &&
      aiSigningLockedFalse,
    entryCount: bundle.entries.length,
    hashChainValid,
    envelopesValid,
    quorumSealsValid,
    bundleDigestValid,
    aiSigningLockedFalse,
    errors,
  };
}
