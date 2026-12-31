/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V6.0 Portable Regulatory Audit Packager (op-audit-pack/6.0).
 * Assembles V1.0–V6.0 cryptographic artifacts under a single canonical SHA-256
 * manifest root while strictly separating digital-asset classification records
 * from domestic Indonesian IDR payment rails (BI-FAST, QRIS).
 *
 * Offline verifier detects ANY single-byte modification across any linked
 * digest, transcript, policy report, or metadata field.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  sha256Hex,
} from "../../shared/src/index.ts";
import type { AtomicNettingTranscript } from "../../atomic-netting/src/index.ts";
import type { ArbitrageEvaluationReport } from "../../arbitrage-guard/src/index.ts";

export const AUDIT_PACK_SCHEMA = "op-audit-pack/6.0" as const;

export interface AuditPackJurisdictionSeparation {
  readonly digitalAssetBookIsolated: true;
  readonly domesticIdrRailsDecoupled: true;
  readonly domesticRails: ReadonlyArray<string>;
  readonly crossBorderStandard: string;
  readonly externalParityDisclaimer: string;
}

export interface AuditPackArtifactDigests {
  readonly opEnvelopeV1Sha256: string;
  readonly opReadinessV2Sha256: string;
  readonly opProofBundleV3Sha256: string;
  readonly opConformanceV4Sha256: string;
  readonly opSolvencyV5Sha256: string;
  readonly atomicNettingV6Sha256: string;
  readonly arbitragePolicyV6Sha256: string;
}

export interface AuditPackV6 {
  readonly schema: "op-audit-pack/6.0";
  readonly mode: "SIMULATION / SANDBOX";
  readonly aiDirectSigning: false;
  readonly packId: string;
  readonly epoch: number;
  readonly generatedAtIso: string;
  readonly jurisdictionSeparation: AuditPackJurisdictionSeparation;
  readonly artifactDigests: AuditPackArtifactDigests;
  readonly atomicNettingTranscript: AtomicNettingTranscript;
  readonly arbitragePolicyReport: ArbitrageEvaluationReport;
  readonly manifestRootSha256: string;
}

export interface AuditPackVerificationResult {
  readonly valid: boolean;
  readonly manifestDigestMatches: boolean;
  readonly aiSigningLockedFalse: boolean;
  readonly modeMatchesSandbox: boolean;
  readonly jurisdictionSeparated: boolean;
  readonly nettingDigestValid: boolean;
  readonly policyDigestValid: boolean;
  readonly errors: ReadonlyArray<string>;
}

const HEX64_RE = /^[0-9a-f]{64}$/;

export function buildAuditPackV6(input: {
  readonly packId: string;
  readonly epoch: number;
  readonly generatedAtIso: string;
  readonly opEnvelopeV1Sha256: string;
  readonly opReadinessV2Sha256: string;
  readonly opProofBundleV3Sha256: string;
  readonly opConformanceV4Sha256: string;
  readonly opSolvencyV5Sha256: string;
  readonly atomicNettingTranscript: AtomicNettingTranscript;
  readonly arbitragePolicyReport: ArbitrageEvaluationReport;
}): AuditPackV6 {
  const body = {
    schema: AUDIT_PACK_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    packId: input.packId,
    epoch: input.epoch,
    generatedAtIso: input.generatedAtIso,
    jurisdictionSeparation: {
      digitalAssetBookIsolated: true as const,
      domesticIdrRailsDecoupled: true as const,
      domesticRails: ["BI-FAST", "QRIS"],
      crossBorderStandard: "ISO 20022 (pacs.008 / camt.053 / camt.054)",
      externalParityDisclaimer:
        "Software interoperability does not force external exchanges, custodians, or central banks to honor PEG_USD_MICRO.",
    },
    artifactDigests: {
      opEnvelopeV1Sha256: input.opEnvelopeV1Sha256,
      opReadinessV2Sha256: input.opReadinessV2Sha256,
      opProofBundleV3Sha256: input.opProofBundleV3Sha256,
      opConformanceV4Sha256: input.opConformanceV4Sha256,
      opSolvencyV5Sha256: input.opSolvencyV5Sha256,
      atomicNettingV6Sha256: input.atomicNettingTranscript.contentDigestSha256,
      arbitragePolicyV6Sha256: input.arbitragePolicyReport.contentDigestSha256,
    },
    atomicNettingTranscript: input.atomicNettingTranscript,
    arbitragePolicyReport: input.arbitragePolicyReport,
  };

  return {
    ...body,
    manifestRootSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}

/**
 * Verifies an op-audit-pack/6.0 manifest and embedded V6.0 transcripts offline.
 * Any single-character edit causes verification to fail deterministically.
 */
export function verifyAuditPackV6(
  pack: AuditPackV6
): AuditPackVerificationResult {
  const errors: string[] = [];

  const aiSigningLockedFalse = pack.aiDirectSigning === false;
  if (!aiSigningLockedFalse) {
    errors.push("aiDirectSigning must be strictly false.");
  }

  const modeMatchesSandbox = pack.mode === EXECUTION_MODE;
  if (!modeMatchesSandbox) {
    errors.push(`mode must equal "${EXECUTION_MODE}".`);
  }

  const jurisdictionSeparated =
    pack.jurisdictionSeparation?.digitalAssetBookIsolated === true &&
    pack.jurisdictionSeparation?.domesticIdrRailsDecoupled === true;
  if (!jurisdictionSeparated) {
    errors.push("Jurisdiction separation flags must both be true.");
  }

  // Re-verify embedded atomic netting transcript digest
  const { contentDigestSha256: netDigest, ...netBody } =
    pack.atomicNettingTranscript;
  const nettingDigestValid =
    sha256Hex(canonicalJsonStringify(netBody)) === netDigest &&
    netDigest === pack.artifactDigests.atomicNettingV6Sha256;
  if (!nettingDigestValid) {
    errors.push("Embedded atomicNettingTranscript digest mismatch.");
  }

  // Re-verify embedded arbitrage policy report digest
  const { contentDigestSha256: polDigest, ...polBody } =
    pack.arbitragePolicyReport;
  const policyDigestValid =
    sha256Hex(canonicalJsonStringify(polBody)) === polDigest &&
    polDigest === pack.artifactDigests.arbitragePolicyV6Sha256;
  if (!policyDigestValid) {
    errors.push("Embedded arbitragePolicyReport digest mismatch.");
  }

  for (const [k, v] of Object.entries(pack.artifactDigests)) {
    if (!HEX64_RE.test(v)) {
      errors.push(`artifactDigests.${k} is not a valid 64-char SHA-256 hex digest.`);
    }
  }

  const { manifestRootSha256, ...bodyWithoutRoot } = pack;
  const expectedManifest = sha256Hex(canonicalJsonStringify(bodyWithoutRoot));
  const manifestDigestMatches = expectedManifest === manifestRootSha256;
  if (!manifestDigestMatches) {
    errors.push("manifestRootSha256 mismatch (bundle was tampered).");
  }

  return {
    valid: errors.length === 0,
    manifestDigestMatches,
    aiSigningLockedFalse,
    modeMatchesSandbox,
    jurisdictionSeparated,
    nettingDigestValid,
    policyDigestValid,
    errors,
  };
}
