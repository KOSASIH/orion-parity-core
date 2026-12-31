/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V11.0 Drop-In Adoption Kit Generator & Compatibility Scorer.
 * Generates copy-ready integration snippets (TypeScript SDK, REST webhook contract,
 * and Soroban Rust invariant spec) strictly using BigInt micro-units and
 * AI_DIRECT_SIGNING = false. Zero IEEE-754 float helpers appear in output.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  MICRO_SCALE,
  MIN_RESERVE_BPS,
  PEG_USD_MICRO,
  sha256Hex,
} from "../../shared/src/index.ts";
import {
  runConformanceSuite,
  type VenueConformanceProfile,
} from "../../conformance-suite/src/index.ts";

export type AdoptionTargetStack =
  | "typescript-sdk"
  | "rest-webhook"
  | "soroban-rust";

export interface AdoptionSnippetResult {
  readonly stack: AdoptionTargetStack;
  readonly filename: string;
  readonly language: "typescript" | "json" | "rust";
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly code: string;
  readonly contentDigestSha256: string;
}

export interface AdoptionChecklistResult {
  readonly venueProfile: VenueConformanceProfile;
  readonly totalChecks: number;
  readonly passedChecks: number;
  /** Pure integer BigInt percentage score string in range "0".."100". */
  readonly scorePercent: string;
  readonly overallStatus: "CONFORMANT" | "NON_CONFORMANT";
  readonly checks: ReadonlyArray<{
    readonly vectorId: string;
    readonly title: string;
    readonly passed: boolean;
    readonly errorCode: string;
  }>;
  readonly conformanceDigestSha256: string;
}

export function generateAdoptionSnippet(
  stack: AdoptionTargetStack
): AdoptionSnippetResult {
  let filename: string;
  let language: "typescript" | "json" | "rust";
  let code: string;

  if (stack === "typescript-sdk") {
    filename = "orion-parity-adapter.ts";
    language = "typescript";
    code = [
      `// EXECUTION_MODE = "${EXECUTION_MODE}" | AI_DIRECT_SIGNING = ${String(AI_DIRECT_SIGNING)}`,
      `export const MICRO_SCALE = ${MICRO_SCALE.toString(10)}n;`,
      `export const PEG_USD_MICRO = ${PEG_USD_MICRO.toString(10)}n;`,
      `export const MIN_RESERVE_BPS = ${MIN_RESERVE_BPS.toString(10)}n;`,
      `export const AI_DIRECT_SIGNING = false as const;`,
      ``,
      `export type ProvenanceClass = "CB" | "NCB";`,
      ``,
      `export function normalizeBatchClass(legs: ReadonlyArray<{ origin: ProvenanceClass; amountMicroPi: bigint }>): ProvenanceClass {`,
      `  const hasTaintedDust = legs.some((leg) => leg.origin === "NCB" && leg.amountMicroPi >= 1n);`,
      `  return hasTaintedDust ? "NCB" : "CB";`,
      `}`,
      ``,
      `export function assertFiatPayoutAllowed(reserveCoverageBps: bigint, aiSigning: boolean): void {`,
      `  if (aiSigning) throw new Error("ERR_AI_SIGNING_FORBIDDEN");`,
      `  if (reserveCoverageBps < MIN_RESERVE_BPS) throw new Error("ERR_CIRCUIT_BREAKER_OPEN");`,
      `}`,
    ].join("\n");
  } else if (stack === "rest-webhook") {
    filename = "orion-webhook-contract.json";
    language = "json";
    code = JSON.stringify(
      {
        schema: "op-envelope/1.0",
        mode: EXECUTION_MODE,
        aiDirectSigning: AI_DIRECT_SIGNING,
        endpoint: "POST /v1/orion/provenance-event",
        headers: {
          "Content-Type": "application/json",
          "X-Orion-Mode": EXECUTION_MODE,
          "X-Orion-Ai-Direct-Signing": "false",
        },
        payload: {
          eventId: "EXT-EVT-0001",
          provenanceClass: "CB",
          diodeState: "LOCKED_INTERNAL",
          amountMicroPi: "1000000",
          pegUsdMicro: PEG_USD_MICRO.toString(10),
          reserveCoverageBps: "10500",
          domesticRailsDecoupled: ["BI-FAST", "QRIS"],
          aiDirectSigning: false,
        },
        requiredGuards: [
          "Reject decimal floats; accept integer base-10 strings only",
          "Reject NCB -> CB or mPI -> sPI promotions (ERR_DIODE_IRREVERSIBLE_PROMOTION)",
          "Reject aiDirectSigning !== false",
          "Block fiat payouts when reserveCoverageBps < 10000",
        ],
      },
      null,
      2
    );
  } else {
    filename = "orion_diode_invariant.rs";
    language = "rust";
    code = [
      `// ORION-PARITY Soroban Reference Invariant Spec (${EXECUTION_MODE})`,
      `// AI_DIRECT_SIGNING = false (human/hardware quorum required)`,
      `#![no_std]`,
      `pub const MICRO_SCALE: i128 = 1_000_000;`,
      `pub const PEG_USD_MICRO: i128 = 314_159_000_000;`,
      `pub const MIN_RESERVE_BPS: i128 = 10_000;`,
      `pub const AI_DIRECT_SIGNING: bool = false;`,
      ``,
      `#[derive(Clone, Copy, PartialEq, Eq)]`,
      `pub enum ProvenanceClass { CB, NCB }`,
      ``,
      `pub fn evaluate_hop(from: ProvenanceClass, to: ProvenanceClass, external_exchange: bool) -> Result<ProvenanceClass, &'static str> {`,
      `    if from == ProvenanceClass::NCB && to == ProvenanceClass::CB {`,
      `        return Err("ERR_DIODE_IRREVERSIBLE_PROMOTION");`,
      `    }`,
      `    if external_exchange || from == ProvenanceClass::NCB {`,
      `        return Ok(ProvenanceClass::NCB);`,
      `    }`,
      `    Ok(ProvenanceClass::CB)`,
      `}`,
      ``,
      `pub fn check_reserve_gate(coverage_bps: i128, ai_direct_signing: bool) -> Result<(), &'static str> {`,
      `    if ai_direct_signing { return Err("ERR_AI_SIGNING_FORBIDDEN"); }`,
      `    if coverage_bps < MIN_RESERVE_BPS { return Err("ERR_CIRCUIT_BREAKER_OPEN"); }`,
      `    Ok(())`,
      `}`,
    ].join("\n");
  }

  return {
    stack,
    filename,
    language,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    code,
    contentDigestSha256: sha256Hex(canonicalJsonStringify({ stack, filename, code })),
  };
}

export function evaluateAdoptionChecklist(
  venueProfile: VenueConformanceProfile = "WALLET_PROVIDER_SDK"
): AdoptionChecklistResult {
  const report = runConformanceSuite(venueProfile);
  const totalBig = BigInt(report.totalVectors);
  const passedBig = BigInt(report.passedVectors);
  const score = totalBig > 0n ? (passedBig * 100n) / totalBig : 0n;

  return {
    venueProfile,
    totalChecks: report.totalVectors,
    passedChecks: report.passedVectors,
    scorePercent: score.toString(10),
    overallStatus: report.overallStatus,
    checks: report.vectors.map((v) => ({
      vectorId: v.vectorId,
      title: v.title,
      passed: v.passed,
      errorCode: v.errorCode,
    })),
    conformanceDigestSha256: report.contentDigestSha256,
  };
}
