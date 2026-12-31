/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V3.0 Offline / Air-Gapped M-of-N Quorum Ceremony State Machine.
 * Stages:
 *   1. PREPARE_DIGEST
 *   2. COLLECT_OFFLINE_ATTESTATIONS
 *   3. VERIFY_QUORUM_AND_EPOCH
 *   4. SEAL_PILOT_BATCH
 *
 * Operates strictly on canonical JSON transfer bundles suitable for QR or
 * removable-media air-gapped transport. Zero network calls. Zero AI signing.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  QUORUM_THRESHOLD,
  QUORUM_TOTAL_SIGNERS,
  sha256Hex,
  type StructuredError,
} from "../../shared/src/index.ts";
import {
  DEFAULT_QUORUM_SIGNERS,
  simulateSignerSignature,
} from "../../pq-attest/src/index.ts";

export type CeremonyStage =
  | "PREPARE_DIGEST"
  | "COLLECT_OFFLINE_ATTESTATIONS"
  | "VERIFY_QUORUM_AND_EPOCH"
  | "SEAL_PILOT_BATCH";

export const ERR_CEREMONY_DUPLICATE_SIGNER = "ERR_CEREMONY_DUPLICATE_SIGNER" as const;
export const ERR_CEREMONY_EXPIRED_EPOCH = "ERR_CEREMONY_EXPIRED_EPOCH" as const;
export const ERR_CEREMONY_QUORUM_SHORTFALL = "ERR_CEREMONY_QUORUM_SHORTFALL" as const;
export const ERR_CEREMONY_AI_SIGNING_FORBIDDEN = "ERR_CEREMONY_AI_SIGNING_FORBIDDEN" as const;
export const ERR_CEREMONY_UNKNOWN_SIGNER = "ERR_CEREMONY_UNKNOWN_SIGNER" as const;
export const ERR_CEREMONY_INVALID_SIGNATURE = "ERR_CEREMONY_INVALID_SIGNATURE" as const;

export interface OfflineAttestationBundle {
  readonly schema: "op-cold-attestation/3.0";
  readonly mode: "SIMULATION / SANDBOX";
  readonly aiDirectSigning: boolean;
  readonly batchId: string;
  readonly epoch: number;
  readonly digestSha256: string;
  readonly signerId: string;
  readonly hardwareKeyFingerprint: string;
  readonly attestedAtIso: string;
  readonly signatureHex: string;
}

export interface CeremonySealedSeal {
  readonly batchId: string;
  readonly epoch: number;
  readonly digestSha256: string;
  readonly threshold: 3;
  readonly totalSigners: 5;
  readonly approvedSignerIds: ReadonlyArray<string>;
  readonly sealDigestSha256: string;
  readonly sealedAtIso: string;
  readonly aiDirectSigning: false;
}

export interface CeremonySessionState {
  readonly stage: CeremonyStage;
  readonly batchId: string;
  readonly epoch: number;
  readonly currentEpochFloor: number;
  readonly digestSha256: string;
  readonly threshold: 3;
  readonly totalSigners: 5;
  readonly aiDirectSigning: false;
  readonly attestations: ReadonlyArray<OfflineAttestationBundle>;
  readonly quorumVerified: boolean;
  readonly seal: CeremonySealedSeal | null;
}

export interface CeremonyTransitionResult {
  readonly ok: boolean;
  readonly state: CeremonySessionState;
  readonly error?: StructuredError;
}

export function prepareCeremonySession(input: {
  readonly batchId: string;
  readonly epoch: number;
  readonly currentEpochFloor: number;
  readonly canonicalBatchPayload: string;
}): CeremonySessionState {
  const digestSha256 = sha256Hex(
    `${EXECUTION_MODE}|BATCH=${input.batchId}|EPOCH=${input.epoch}|${input.canonicalBatchPayload}`
  );
  return {
    stage: "PREPARE_DIGEST",
    batchId: input.batchId,
    epoch: input.epoch,
    currentEpochFloor: input.currentEpochFloor,
    digestSha256,
    threshold: QUORUM_THRESHOLD,
    totalSigners: QUORUM_TOTAL_SIGNERS,
    aiDirectSigning: AI_DIRECT_SIGNING,
    attestations: [],
    quorumVerified: false,
    seal: null,
  };
}

/**
 * Generates an offline human/HSM transfer bundle for sandbox simulation.
 * Automated routines never call this during ceremony sealing unless invoked
 * explicitly by an interactive operator simulating an air-gapped HSM device.
 */
export function buildSimulatedOfflineAttestation(
  session: CeremonySessionState,
  signerId: string,
  attestedAtIso = "2026-12-31T02:39:00.000Z"
): OfflineAttestationBundle {
  const signer = DEFAULT_QUORUM_SIGNERS.find((s) => s.signerId === signerId);
  if (!signer) {
    throw new Error(`Unknown signerId "${signerId}"`);
  }
  const signatureHex = simulateSignerSignature(
    signer,
    session.digestSha256,
    session.epoch
  );
  return {
    schema: "op-cold-attestation/3.0",
    mode: EXECUTION_MODE,
    aiDirectSigning: false,
    batchId: session.batchId,
    epoch: session.epoch,
    digestSha256: session.digestSha256,
    signerId: signer.signerId,
    hardwareKeyFingerprint: signer.hardwareKeyFingerprint,
    attestedAtIso,
    signatureHex,
  };
}

export function advanceToCollectStage(
  session: CeremonySessionState
): CeremonyTransitionResult {
  if (session.epoch < session.currentEpochFloor) {
    return {
      ok: false,
      state: session,
      error: {
        code: ERR_CEREMONY_EXPIRED_EPOCH,
        message: `Prepared epoch (${session.epoch}) is expired relative to current floor (${session.currentEpochFloor}).`,
      },
    };
  }
  return {
    ok: true,
    state: {
      ...session,
      stage: "COLLECT_OFFLINE_ATTESTATIONS",
    },
  };
}

export function submitOfflineAttestation(
  session: CeremonySessionState,
  bundle: OfflineAttestationBundle
): CeremonyTransitionResult {
  if (bundle.aiDirectSigning === true) {
    return {
      ok: false,
      state: session,
      error: {
        code: ERR_CEREMONY_AI_SIGNING_FORBIDDEN,
        message:
          "Air-gapped attestation rejected: aiDirectSigning must always be false.",
      },
    };
  }

  if (bundle.epoch < session.currentEpochFloor || bundle.epoch !== session.epoch) {
    return {
      ok: false,
      state: session,
      error: {
        code: ERR_CEREMONY_EXPIRED_EPOCH,
        message: `Attestation epoch (${bundle.epoch}) does not match active ceremony epoch (${session.epoch}) or floor (${session.currentEpochFloor}).`,
      },
    };
  }

  if (bundle.digestSha256 !== session.digestSha256) {
    return {
      ok: false,
      state: session,
      error: {
        code: ERR_CEREMONY_INVALID_SIGNATURE,
        message:
          "Attestation digestSha256 does not match the prepared ceremony batch digest.",
      },
    };
  }

  const signer = DEFAULT_QUORUM_SIGNERS.find(
    (s) => s.signerId === bundle.signerId
  );
  if (!signer || signer.hardwareKeyFingerprint !== bundle.hardwareKeyFingerprint) {
    return {
      ok: false,
      state: session,
      error: {
        code: ERR_CEREMONY_UNKNOWN_SIGNER,
        message: `Unknown signer or mismatched hardware fingerprint for "${bundle.signerId}".`,
      },
    };
  }

  const alreadySigned = session.attestations.some(
    (a) => a.signerId === bundle.signerId
  );
  if (alreadySigned) {
    return {
      ok: false,
      state: session,
      error: {
        code: ERR_CEREMONY_DUPLICATE_SIGNER,
        message: `Duplicate attestation rejected: signer "${bundle.signerId}" has already attested this ceremony batch.`,
      },
    };
  }

  const expectedSig = simulateSignerSignature(
    signer,
    session.digestSha256,
    session.epoch
  );
  if (bundle.signatureHex !== expectedSig) {
    return {
      ok: false,
      state: session,
      error: {
        code: ERR_CEREMONY_INVALID_SIGNATURE,
        message: `Signature verification failed for signer "${bundle.signerId}".`,
      },
    };
  }

  return {
    ok: true,
    state: {
      ...session,
      stage: "COLLECT_OFFLINE_ATTESTATIONS",
      attestations: [...session.attestations, bundle],
      quorumVerified: false,
      seal: null,
    },
  };
}

export function verifyQuorumAndEpoch(
  session: CeremonySessionState
): CeremonyTransitionResult {
  if (session.epoch < session.currentEpochFloor) {
    return {
      ok: false,
      state: session,
      error: {
        code: ERR_CEREMONY_EXPIRED_EPOCH,
        message: `Ceremony epoch (${session.epoch}) is expired relative to floor (${session.currentEpochFloor}).`,
      },
    };
  }

  const seen = new Set<string>();
  for (const att of session.attestations) {
    if (att.aiDirectSigning === true) {
      return {
        ok: false,
        state: session,
        error: {
          code: ERR_CEREMONY_AI_SIGNING_FORBIDDEN,
          message: "Ceremony contains forbidden aiDirectSigning=true attestation.",
        },
      };
    }
    if (seen.has(att.signerId)) {
      return {
        ok: false,
        state: session,
        error: {
          code: ERR_CEREMONY_DUPLICATE_SIGNER,
          message: `Duplicate signer "${att.signerId}" detected during quorum verification.`,
        },
      };
    }
    seen.add(att.signerId);
  }

  if (seen.size < session.threshold) {
    return {
      ok: false,
      state: session,
      error: {
        code: ERR_CEREMONY_QUORUM_SHORTFALL,
        message: `Quorum shortfall: collected ${seen.size} unique attestations, require at least ${session.threshold}.`,
      },
    };
  }

  return {
    ok: true,
    state: {
      ...session,
      stage: "VERIFY_QUORUM_AND_EPOCH",
      quorumVerified: true,
    },
  };
}

export function sealPilotBatch(
  session: CeremonySessionState,
  sealedAtIso = "2026-12-31T02:39:00.000Z"
): CeremonyTransitionResult {
  const verifyRes = verifyQuorumAndEpoch(session);
  if (!verifyRes.ok) {
    return verifyRes;
  }

  const approvedSignerIds = session.attestations.map((a) => a.signerId).sort();
  const sealBody = {
    batchId: session.batchId,
    epoch: session.epoch,
    digestSha256: session.digestSha256,
    threshold: QUORUM_THRESHOLD,
    totalSigners: QUORUM_TOTAL_SIGNERS,
    approvedSignerIds,
    sealedAtIso,
    aiDirectSigning: AI_DIRECT_SIGNING,
  };
  const sealDigestSha256 = sha256Hex(canonicalJsonStringify(sealBody));

  return {
    ok: true,
    state: {
      ...verifyRes.state,
      stage: "SEAL_PILOT_BATCH",
      quorumVerified: true,
      seal: {
        ...sealBody,
        sealDigestSha256,
      },
    },
  };
}
