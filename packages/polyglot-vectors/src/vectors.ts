/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V7.0 Polyglot Test Vector Exporter (op-vectors/7.0).
 * Produces deterministic cross-language SHA-256 fixtures and verification specs
 * for Rust, Go, Python, and Kotlin verifiers covering CB/NCB lineage tags,
 * BigInt micro-unit arithmetic, reserve breaker thresholds, and op-envelope/1.0 digests.
 *
 * Pure integer BigInt math. AI_DIRECT_SIGNING = false.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  computeIdrMicroFromMicroPi,
  computeUsdMicroFromMicroPi,
  DEFAULT_USD_IDR_RATE,
  EXECUTION_MODE,
  MICRO_SCALE,
  MIN_RESERVE_BPS,
  PEG_USD_MICRO,
  sha256Hex,
} from "../../shared/src/index.ts";
import { buildLineageMerkleTree } from "../../zk-lineage/src/index.ts";
import { serializeOmniRail } from "../../omni-rail/src/index.ts";
import { buildOpEnvelopeV1 } from "../../pq-attest/src/index.ts";

export const POLYGLOT_VECTORS_SCHEMA = "op-vectors/7.0" as const;

export type VerifierTargetLanguage = "rust" | "go" | "python" | "kotlin";

export interface LineageTagVector {
  readonly id: string;
  readonly eventId: string;
  readonly originClass: "CB" | "NCB";
  readonly amountMicroPi: string;
  readonly mixedNcbDustMicroPi: string;
  readonly zkLineageRootSha256: string;
  readonly expectedVerdict:
    | "ALLOW_INTERNAL_CB"
    | "ROUTE_MARKET_NCB"
    | "REJECT_TAMPERED_LINEAGE";
}

export interface MicroUnitMathVector {
  readonly id: string;
  readonly amountMicroPi: string;
  readonly pegUsdMicro: string;
  readonly fxUsdIdr: string;
  readonly expectedUsdMicro: string;
  readonly expectedIdrMicro: string;
  readonly reserveCoverageBps: string;
  readonly expectedCircuitBreakerState: "CLOSED" | "CIRCUIT_BREAKER_OPEN";
  readonly expectedFiatPayoutAllowed: boolean;
}

export interface EnvelopeDigestVector {
  readonly id: string;
  readonly epoch: number;
  readonly provenanceClass: "CB" | "NCB";
  readonly diodeState: "LOCKED_INTERNAL" | "TAINTED_EXCHANGE";
  readonly amountMicroPi: string;
  readonly canonicalDigestSha256: string;
  readonly payloadDigestSha256: string;
  readonly aiDirectSigning: false;
  readonly expectedDigestMatch: boolean;
}

export interface LanguageVerifierSpec {
  readonly language: VerifierTargetLanguage;
  readonly displayName: string;
  readonly bigIntType: string;
  readonly sha256CrateOrStdlib: string;
  readonly pseudocodeSpec: string;
}

export interface PolyglotVectorsBundleV7 {
  readonly schema: typeof POLYGLOT_VECTORS_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly canonicalTimestampIso: string;
  readonly constants: {
    readonly microScale: string;
    readonly pegUsdMicro: string;
    readonly defaultUsdIdrRate: string;
    readonly minReserveBps: string;
  };
  readonly lineageVectors: ReadonlyArray<LineageTagVector>;
  readonly mathVectors: ReadonlyArray<MicroUnitMathVector>;
  readonly envelopeVectors: ReadonlyArray<EnvelopeDigestVector>;
  readonly languageSpecs: ReadonlyArray<LanguageVerifierSpec>;
  readonly contentDigestSha256: string;
}

const CANONICAL_VECTOR_TIMESTAMP = "2026-12-31T04:00:00.000Z" as const;

function buildLanguageSpecs(): ReadonlyArray<LanguageVerifierSpec> {
  return [
    {
      language: "rust",
      displayName: "Rust",
      bigIntType: "u128 / num_bigint::BigUint",
      sha256CrateOrStdlib: "sha2::Sha256",
      pseudocodeSpec: [
        "const MICRO_SCALE: u128 = 1_000_000;",
        "const PEG_USD_MICRO: u128 = 314_159_000_000;",
        "const MIN_RESERVE_BPS: u128 = 10_000;",
        "fn usd_micro(amount_micro_pi: u128) -> u128 {",
        "    (amount_micro_pi * PEG_USD_MICRO) / MICRO_SCALE",
        "}",
        "fn verify_envelope(env: &OpEnvelopeV1) -> Result<(), &'static str> {",
        "    if env.ai_direct_signing { return Err(\"ERR_AI_SIGNING_FORBIDDEN\"); }",
        "    if env.reserve_coverage_bps < MIN_RESERVE_BPS && env.fiat_allowed {",
        "        return Err(\"ERR_RESERVE_BELOW_THRESHOLD\");",
        "    }",
        "    let digest = sha256_hex(&canonical_json_sorted_keys(env.body));",
        "    if digest != env.canonical_digest_sha256 { return Err(\"ERR_DIGEST_MISMATCH\"); }",
        "    Ok(())",
        "}",
      ].join("\n"),
    },
    {
      language: "go",
      displayName: "Go",
      bigIntType: "*math/big.Int",
      sha256CrateOrStdlib: "crypto/sha256",
      pseudocodeSpec: [
        "var microScale = big.NewInt(1_000_000)",
        "var pegUsdMicro = big.NewInt(314_159_000_000)",
        "var minReserveBps = big.NewInt(10_000)",
        "func UsdMicroFromPi(amountMicroPi *big.Int) *big.Int {",
        "    prod := new(big.Int).Mul(amountMicroPi, pegUsdMicro)",
        "    return prod.Quo(prod, microScale)",
        "}",
        "func VerifyDepositTag(origin string, ncbDust *big.Int, rootOk bool) string {",
        "    if !rootOk { return \"REJECT_TAMPERED_LINEAGE\" }",
        "    if origin == \"NCB\" || ncbDust.Sign() > 0 { return \"ROUTE_MARKET_NCB\" }",
        "    return \"ALLOW_INTERNAL_CB\"",
        "}",
      ].join("\n"),
    },
    {
      language: "python",
      displayName: "Python",
      bigIntType: "int (arbitrary precision)",
      sha256CrateOrStdlib: "hashlib.sha256",
      pseudocodeSpec: [
        "MICRO_SCALE = 1_000_000",
        "PEG_USD_MICRO = 314_159_000_000",
        "MIN_RESERVE_BPS = 10_000",
        "def usd_micro(amount_micro_pi: int) -> int:",
        "    return (amount_micro_pi * PEG_USD_MICRO) // MICRO_SCALE",
        "def verify_bundle_digest(body: dict, expected_hex: str) -> bool:",
        "    if body.get('aiDirectSigning') is not False:",
        "        return False",
        "    canon = json.dumps(body, sort_keys=True, separators=(',', ':'))",
        "    return hashlib.sha256(canon.encode('utf-8')).hexdigest() == expected_hex",
      ].join("\n"),
    },
    {
      language: "kotlin",
      displayName: "Kotlin",
      bigIntType: "java.math.BigInteger",
      sha256CrateOrStdlib: "java.security.MessageDigest (SHA-256)",
      pseudocodeSpec: [
        "val MICRO_SCALE = BigInteger.valueOf(1_000_000L)",
        "val PEG_USD_MICRO = BigInteger.valueOf(314_159_000_000L)",
        "val MIN_RESERVE_BPS = BigInteger.valueOf(10_000L)",
        "fun usdMicroFromPi(amountMicroPi: BigInteger): BigInteger =",
        "    amountMicroPi.multiply(PEG_USD_MICRO).divide(MICRO_SCALE)",
        "fun isFiatAllowed(coverageBps: BigInteger, aiSign: Boolean): Boolean =",
        "    !aiSign && coverageBps >= MIN_RESERVE_BPS",
      ].join("\n"),
    },
  ];
}

export function generatePolyglotVectorsV7(): PolyglotVectorsBundleV7 {
  const cbTree = buildLineageMerkleTree([
    {
      eventId: "VEC-CB-01",
      rawSubjectId: "opaque-vector-cb-01",
      originClass: "CB",
      amountMicroPi: MICRO_SCALE,
      epoch: 7,
      channelTag: "INTERNAL_MERCHANT",
    },
  ]);

  const mixedTree = buildLineageMerkleTree([
    {
      eventId: "VEC-MIX-01",
      rawSubjectId: "opaque-vector-mix-01",
      originClass: "NCB",
      amountMicroPi: MICRO_SCALE + 1n,
      epoch: 7,
      channelTag: "EXTERNAL_EXCHANGE",
    },
  ]);

  const lineageVectors: ReadonlyArray<LineageTagVector> = [
    {
      id: "VEC-LIN-01-CLEAN-CB",
      eventId: "VEC-CB-01",
      originClass: "CB",
      amountMicroPi: MICRO_SCALE.toString(10),
      mixedNcbDustMicroPi: "0",
      zkLineageRootSha256: cbTree.root,
      expectedVerdict: "ALLOW_INTERNAL_CB",
    },
    {
      id: "VEC-LIN-02-DUST-TAINT",
      eventId: "VEC-MIX-01",
      originClass: "CB",
      amountMicroPi: MICRO_SCALE.toString(10),
      mixedNcbDustMicroPi: "1",
      zkLineageRootSha256: mixedTree.root,
      expectedVerdict: "ROUTE_MARKET_NCB",
    },
    {
      id: "VEC-LIN-03-TAMPERED-ROOT",
      eventId: "VEC-CB-01",
      originClass: "CB",
      amountMicroPi: MICRO_SCALE.toString(10),
      mixedNcbDustMicroPi: "0",
      zkLineageRootSha256: "0".repeat(64),
      expectedVerdict: "REJECT_TAMPERED_LINEAGE",
    },
  ];

  const mathCases: ReadonlyArray<{
    id: string;
    amountMicroPi: bigint;
    fxUsdIdr: bigint;
    reserveCoverageBps: bigint;
  }> = [
    {
      id: "VEC-MATH-01-ONE-MICRO-PI",
      amountMicroPi: 1n,
      fxUsdIdr: DEFAULT_USD_IDR_RATE,
      reserveCoverageBps: 10_000n,
    },
    {
      id: "VEC-MATH-02-ONE-WHOLE-PI-CLOSED",
      amountMicroPi: MICRO_SCALE,
      fxUsdIdr: DEFAULT_USD_IDR_RATE,
      reserveCoverageBps: 10_500n,
    },
    {
      id: "VEC-MATH-03-CLIFF-9999-BPS",
      amountMicroPi: 2n * MICRO_SCALE,
      fxUsdIdr: 18_500n,
      reserveCoverageBps: 9_999n,
    },
    {
      id: "VEC-MATH-04-STRESS-20K-IDR",
      amountMicroPi: 5n * MICRO_SCALE,
      fxUsdIdr: 20_000n,
      reserveCoverageBps: 9_294n,
    },
  ];

  const mathVectors: ReadonlyArray<MicroUnitMathVector> = mathCases.map((c) => {
    const usd = computeUsdMicroFromMicroPi(c.amountMicroPi, PEG_USD_MICRO);
    const idr = computeIdrMicroFromMicroPi(c.amountMicroPi, PEG_USD_MICRO, c.fxUsdIdr);
    const closed = c.reserveCoverageBps >= MIN_RESERVE_BPS;
    return {
      id: c.id,
      amountMicroPi: c.amountMicroPi.toString(10),
      pegUsdMicro: PEG_USD_MICRO.toString(10),
      fxUsdIdr: c.fxUsdIdr.toString(10),
      expectedUsdMicro: usd.toString(10),
      expectedIdrMicro: idr.toString(10),
      reserveCoverageBps: c.reserveCoverageBps.toString(10),
      expectedCircuitBreakerState: closed ? "CLOSED" : "CIRCUIT_BREAKER_OPEN",
      expectedFiatPayoutAllowed: closed,
    };
  });

  const railCb = serializeOmniRail("ISO20022_PACS_008", {
    messageId: "VEC-MSG-CB-01",
    epoch: 7,
    timestampIso: CANONICAL_VECTOR_TIMESTAMP,
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
    amountMicroPi: MICRO_SCALE,
    pegUsdMicro: PEG_USD_MICRO,
    fxUsdIdr: DEFAULT_USD_IDR_RATE,
    reserveCoverageBps: 10_500n,
    circuitBreakerState: "CLOSED",
    zkLineageRoot: cbTree.root,
    debtorRef: "VEC-TREASURY",
    creditorRef: "VEC-MERCHANT",
  });
  const envCb = buildOpEnvelopeV1({
    epoch: 7,
    timestampIso: CANONICAL_VECTOR_TIMESTAMP,
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
    amountMicroPi: MICRO_SCALE,
    pegUsdMicro: PEG_USD_MICRO,
    fxUsdIdr: DEFAULT_USD_IDR_RATE,
    zkLineageRoot: cbTree.root,
    reserveCoverageBps: 10_500n,
    circuitBreakerState: "CLOSED",
    railFormat: "ISO20022_PACS_008",
    payloadDigestSha256: railCb.payloadDigestSha256,
    approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"],
  });

  const envelopeVectors: ReadonlyArray<EnvelopeDigestVector> = [
    {
      id: "VEC-ENV-01-CANONICAL-CB",
      epoch: 7,
      provenanceClass: "CB",
      diodeState: "LOCKED_INTERNAL",
      amountMicroPi: MICRO_SCALE.toString(10),
      canonicalDigestSha256: envCb.canonicalDigestSha256,
      payloadDigestSha256: envCb.payloadDigestSha256,
      aiDirectSigning: AI_DIRECT_SIGNING,
      expectedDigestMatch: true,
    },
  ];

  const body = {
    schema: POLYGLOT_VECTORS_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    canonicalTimestampIso: CANONICAL_VECTOR_TIMESTAMP,
    constants: {
      microScale: MICRO_SCALE.toString(10),
      pegUsdMicro: PEG_USD_MICRO.toString(10),
      defaultUsdIdrRate: DEFAULT_USD_IDR_RATE.toString(10),
      minReserveBps: MIN_RESERVE_BPS.toString(10),
    },
    lineageVectors,
    mathVectors,
    envelopeVectors,
    languageSpecs: buildLanguageSpecs(),
  };

  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}

export function verifyPolyglotVectorsDigest(
  bundle: PolyglotVectorsBundleV7
): { readonly valid: boolean; readonly recomputedDigestSha256: string } {
  const { contentDigestSha256, ...rest } = bundle;
  const recomputedDigestSha256 = sha256Hex(canonicalJsonStringify(rest));
  const valid =
    bundle.schema === POLYGLOT_VECTORS_SCHEMA &&
    bundle.mode === EXECUTION_MODE &&
    bundle.aiDirectSigning === false &&
    recomputedDigestSha256 === contentDigestSha256;
  return { valid, recomputedDigestSha256 };
}
