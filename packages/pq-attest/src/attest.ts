/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * Layer 6 — Hybrid Attestation Envelope Builder (op-envelope/1.0) & M-of-N Quorum Verifier.
 * Hardcodes aiDirectSigning = false. Requires threshold = 3 of 5 explicit
 * human/hardware signer approvals to reach quorumSatisfied = true.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  type CircuitBreakerState,
  computeIdrMicroFromUsdMicro,
  computeUsdMicroFromMicroPi,
  type DiodeState,
  EXECUTION_MODE,
  hmacSha256Hex,
  OrionParityError,
  type ProvenanceClass,
  QUORUM_THRESHOLD,
  QUORUM_TOTAL_SIGNERS,
  type RailFormat,
  SCHEMA_VERSION,
  sha256Hex,
  SYSTEM_DISCLAIMER,
} from "../../shared/src/index.ts";

export interface QuorumSignerProfile {
  readonly signerId: string;
  readonly role: string;
  readonly hardwareKeyFingerprint: string;
}

export interface QuorumApprovalRecord {
  readonly signerId: string;
  readonly role: string;
  readonly hardwareKeyFingerprint: string;
  readonly approved: boolean;
  readonly approvedAtIso?: string;
  readonly signatureHex: string;
}

export interface OpEnvelopeQuorum {
  readonly aiDirectSigning: false;
  readonly scheme: "HYBRID-ED25519-ML-DSA-65-SIM";
  readonly threshold: 3;
  readonly totalSigners: 5;
  readonly approvedCount: number;
  readonly quorumSatisfied: boolean;
  readonly approvals: ReadonlyArray<QuorumApprovalRecord>;
}

export interface OpEnvelopeV1 {
  readonly schema: "op-envelope/1.0";
  readonly mode: "SIMULATION / SANDBOX";
  readonly epoch: number;
  readonly timestampIso: string;
  readonly provenanceClass: ProvenanceClass;
  readonly diodeState: DiodeState;
  readonly amountMicroPi: string;
  readonly pegUsdMicro: string;
  readonly fxUsdIdr: string;
  readonly valuationUsdMicro: string;
  readonly valuationIdrMicro: string;
  readonly zkLineageRoot: string;
  readonly reserveCoverageBps: string;
  readonly circuitBreakerState: CircuitBreakerState;
  readonly railFormat: RailFormat;
  readonly payloadDigestSha256: string;
  readonly canonicalDigestSha256: string;
  readonly quorum: OpEnvelopeQuorum;
  readonly disclaimer: string;
}

export const DEFAULT_QUORUM_SIGNERS: ReadonlyArray<QuorumSignerProfile> = [
  {
    signerId: "HSM-01-TREASURY",
    role: "Chief Treasury Custodian",
    hardwareKeyFingerprint: "a1c4e9f20b7d3184a5f90c2b4d6e8102",
  },
  {
    signerId: "HSM-02-CLEARING",
    role: "Clearing Operations Lead",
    hardwareKeyFingerprint: "b7d2081f4c9a6350e2b14d7c8f305a19",
  },
  {
    signerId: "HSM-03-COMPLIANCE",
    role: "Regulatory Oversight Officer",
    hardwareKeyFingerprint: "c9e513a07d2f4816b3c09e5a1d4f7283",
  },
  {
    signerId: "HSM-04-RISK",
    role: "Reserve Risk Committee",
    hardwareKeyFingerprint: "d4f826b19e3c5027a8d14f6b2e9c8374",
  },
  {
    signerId: "HSM-05-AUDITOR",
    role: "Independent External Witness",
    hardwareKeyFingerprint: "e6a039c28f4d6138b9e25a7c3f0d9485",
  },
];

export interface BuildEnvelopeInput {
  readonly epoch: number;
  readonly timestampIso?: string;
  readonly provenanceClass: ProvenanceClass;
  readonly diodeState: DiodeState;
  readonly amountMicroPi: bigint;
  readonly pegUsdMicro: bigint;
  readonly fxUsdIdr: bigint;
  readonly zkLineageRoot: string;
  readonly reserveCoverageBps: bigint;
  readonly circuitBreakerState: CircuitBreakerState;
  readonly railFormat: RailFormat;
  readonly payloadDigestSha256: string;
  readonly approvedSignerIds?: ReadonlyArray<string>;
}

/**
 * Computes the canonical SHA-256 digest over the immutable body fields of op-envelope/1.0.
 */
export function computeCanonicalEnvelopeDigest(body: {
  readonly schema: "op-envelope/1.0";
  readonly mode: "SIMULATION / SANDBOX";
  readonly epoch: number;
  readonly timestampIso: string;
  readonly provenanceClass: ProvenanceClass;
  readonly diodeState: DiodeState;
  readonly amountMicroPi: string;
  readonly pegUsdMicro: string;
  readonly fxUsdIdr: string;
  readonly valuationUsdMicro: string;
  readonly valuationIdrMicro: string;
  readonly zkLineageRoot: string;
  readonly reserveCoverageBps: string;
  readonly circuitBreakerState: CircuitBreakerState;
  readonly railFormat: RailFormat;
  readonly payloadDigestSha256: string;
  readonly disclaimer: string;
}): string {
  return sha256Hex(canonicalJsonStringify(body));
}

export function simulateSignerSignature(
  signer: QuorumSignerProfile,
  canonicalDigestSha256: string,
  epoch: number
): string {
  return hmacSha256Hex(
    `${signer.signerId}:${signer.hardwareKeyFingerprint}`,
    `ORION-PARITY:QUORUM:v1|${epoch}|${canonicalDigestSha256}`
  );
}

/**
 * Builds an op-envelope/1.0 object with aiDirectSigning permanently locked to false.
 */
export function buildOpEnvelopeV1(input: BuildEnvelopeInput): OpEnvelopeV1 {
  if (!Number.isInteger(input.epoch) || input.epoch < 1) {
    throw new OrionParityError(
      "ERR_INVALID_EPOCH",
      "Envelope epoch must be an integer >= 1."
    );
  }

  const timestampIso = input.timestampIso ?? new Date().toISOString();
  const valuationUsdMicro = computeUsdMicroFromMicroPi(
    input.amountMicroPi,
    input.pegUsdMicro
  );
  const valuationIdrMicro = computeIdrMicroFromUsdMicro(
    valuationUsdMicro,
    input.fxUsdIdr
  );

  const body = {
    schema: SCHEMA_VERSION,
    mode: EXECUTION_MODE,
    epoch: input.epoch,
    timestampIso,
    provenanceClass: input.provenanceClass,
    diodeState: input.diodeState,
    amountMicroPi: input.amountMicroPi.toString(10),
    pegUsdMicro: input.pegUsdMicro.toString(10),
    fxUsdIdr: input.fxUsdIdr.toString(10),
    valuationUsdMicro: valuationUsdMicro.toString(10),
    valuationIdrMicro: valuationIdrMicro.toString(10),
    zkLineageRoot: input.zkLineageRoot,
    reserveCoverageBps: input.reserveCoverageBps.toString(10),
    circuitBreakerState: input.circuitBreakerState,
    railFormat: input.railFormat,
    payloadDigestSha256: input.payloadDigestSha256,
    disclaimer: SYSTEM_DISCLAIMER,
  };

  const canonicalDigestSha256 = computeCanonicalEnvelopeDigest(body);
  const approvedSet = new Set(input.approvedSignerIds ?? []);

  const approvals: QuorumApprovalRecord[] = DEFAULT_QUORUM_SIGNERS.map(
    (signer) => {
      const approved = approvedSet.has(signer.signerId);
      return {
        signerId: signer.signerId,
        role: signer.role,
        hardwareKeyFingerprint: signer.hardwareKeyFingerprint,
        approved,
        ...(approved ? { approvedAtIso: timestampIso } : {}),
        signatureHex: approved
          ? simulateSignerSignature(signer, canonicalDigestSha256, input.epoch)
          : "",
      };
    }
  );

  const approvedCount = approvals.filter((a) => a.approved).length;
  const quorumSatisfied = approvedCount >= QUORUM_THRESHOLD;

  return {
    ...body,
    canonicalDigestSha256,
    quorum: {
      aiDirectSigning: AI_DIRECT_SIGNING,
      scheme: "HYBRID-ED25519-ML-DSA-65-SIM",
      threshold: QUORUM_THRESHOLD,
      totalSigners: QUORUM_TOTAL_SIGNERS,
      approvedCount,
      quorumSatisfied,
      approvals,
    },
  };
}

export interface AuditorVerificationReport {
  readonly valid: boolean;
  readonly digestValid: boolean;
  readonly aiSigningLockedFalse: boolean;
  readonly quorumValid: boolean;
  readonly signaturesValid: boolean;
  readonly valuationValid: boolean;
  readonly reserveGateConsistent: boolean;
  readonly errors: ReadonlyArray<string>;
}

/**
 * Read-only auditor helper validating every cryptographic, mathematical,
 * and governance invariant on an exported op-envelope/1.0 JSON object.
 */
export function verifyOpEnvelopeReadOnly(
  envelope: OpEnvelopeV1
): AuditorVerificationReport {
  const errors: string[] = [];

  if (envelope.schema !== SCHEMA_VERSION) {
    errors.push(`Invalid schema: expected ${SCHEMA_VERSION}, got ${String(envelope.schema)}.`);
  }
  if (envelope.mode !== EXECUTION_MODE) {
    errors.push(`Invalid execution mode: expected ${EXECUTION_MODE}.`);
  }

  const aiSigningLockedFalse = envelope.quorum.aiDirectSigning === false;
  if (!aiSigningLockedFalse) {
    errors.push("Governance violation: quorum.aiDirectSigning must be false.");
  }

  const recomputedDigest = computeCanonicalEnvelopeDigest({
    schema: envelope.schema,
    mode: envelope.mode,
    epoch: envelope.epoch,
    timestampIso: envelope.timestampIso,
    provenanceClass: envelope.provenanceClass,
    diodeState: envelope.diodeState,
    amountMicroPi: envelope.amountMicroPi,
    pegUsdMicro: envelope.pegUsdMicro,
    fxUsdIdr: envelope.fxUsdIdr,
    valuationUsdMicro: envelope.valuationUsdMicro,
    valuationIdrMicro: envelope.valuationIdrMicro,
    zkLineageRoot: envelope.zkLineageRoot,
    reserveCoverageBps: envelope.reserveCoverageBps,
    circuitBreakerState: envelope.circuitBreakerState,
    railFormat: envelope.railFormat,
    payloadDigestSha256: envelope.payloadDigestSha256,
    disclaimer: envelope.disclaimer,
  });

  const digestValid = recomputedDigest === envelope.canonicalDigestSha256;
  if (!digestValid) {
    errors.push("Canonical SHA-256 digest mismatch.");
  }

  let valuationValid = false;
  try {
    const expectedUsd = computeUsdMicroFromMicroPi(
      BigInt(envelope.amountMicroPi),
      BigInt(envelope.pegUsdMicro)
    );
    const expectedIdr = computeIdrMicroFromUsdMicro(
      expectedUsd,
      BigInt(envelope.fxUsdIdr)
    );
    valuationValid =
      expectedUsd.toString(10) === envelope.valuationUsdMicro &&
      expectedIdr.toString(10) === envelope.valuationIdrMicro;
    if (!valuationValid) {
      errors.push("BigInt valuation fields do not match amountMicroPi * pegUsdMicro / MICRO_SCALE.");
    }
  } catch {
    errors.push("Failed to parse BigInt numeric string fields during verification.");
  }

  let signaturesValid = true;
  let actualApproved = 0;
  for (const approval of envelope.quorum.approvals) {
    if (!approval.approved) continue;
    actualApproved += 1;
    const expectedSig = simulateSignerSignature(
      {
        signerId: approval.signerId,
        role: approval.role,
        hardwareKeyFingerprint: approval.hardwareKeyFingerprint,
      },
      envelope.canonicalDigestSha256,
      envelope.epoch
    );
    if (approval.signatureHex !== expectedSig) {
      signaturesValid = false;
      errors.push(`Signature mismatch for signer ${approval.signerId}.`);
    }
  }

  const quorumValid =
    envelope.quorum.threshold === QUORUM_THRESHOLD &&
    envelope.quorum.totalSigners === QUORUM_TOTAL_SIGNERS &&
    envelope.quorum.approvedCount === actualApproved &&
    envelope.quorum.quorumSatisfied === (actualApproved >= QUORUM_THRESHOLD);

  if (!quorumValid) {
    errors.push("Quorum metadata does not match approved signer count.");
  }

  const reserveBps = BigInt(envelope.reserveCoverageBps);
  const reserveGateConsistent =
    reserveBps < 10_000n
      ? envelope.circuitBreakerState === "CIRCUIT_BREAKER_OPEN"
      : envelope.circuitBreakerState === "CLOSED";
  if (!reserveGateConsistent) {
    errors.push("Reserve coverage basis points conflict with circuitBreakerState.");
  }

  return {
    valid: errors.length === 0,
    digestValid,
    aiSigningLockedFalse,
    quorumValid,
    signaturesValid,
    valuationValid,
    reserveGateConsistent,
    errors,
  };
}
