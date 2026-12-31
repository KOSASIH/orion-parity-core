/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * Canonical constants for the Sovereign Dual-Clearing Substrate (SDCS-Ω / ORION-PARITY).
 * Zero IEEE-754 floating-point values are permitted in monetary or reserve calculations.
 */

export const EXECUTION_MODE = "SIMULATION / SANDBOX" as const;
export const AI_DIRECT_SIGNING = false as const;

export const SCHEMA_VERSION = "op-envelope/1.0" as const;
export const STORAGE_KEY = "orion-parity-state-v1" as const;

export const MICRO_SCALE = 1_000_000n;
export const PEG_USD_MICRO = 314_159_000_000n; // US$314,159.000000 per 1 CB PI
export const DEFAULT_USD_IDR_RATE = 16_000n; // Rp16,000 per US$1
export const MIN_RESERVE_BPS = 10_000n; // 100.00% reserve coverage threshold
export const BPS_DENOMINATOR = 10_000n;

export const QUORUM_THRESHOLD = 3 as const;
export const QUORUM_TOTAL_SIGNERS = 5 as const;

export const MAINTAINER_ATTRIBUTION =
  "KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia" as const;

export const SYSTEM_DISCLAIMER =
  "SIMULATION / SANDBOX ONLY: This software does not force external exchanges, payment processors, or central banks to honor PEG_USD_MICRO. All fiat payouts are blocked when verified reserve coverage is below 10,000 bps (100.00%)." as const;

export type ProvenanceClass = "CB" | "NCB";
export type DiodeState = "LOCKED_INTERNAL" | "TAINTED_EXCHANGE";
export type CurrencyDisplay = "USD" | "IDR";
export type LanguageCode = "EN" | "ID";
export type CircuitBreakerState = "CLOSED" | "CIRCUIT_BREAKER_OPEN";
export type RailFormat =
  | "ISO20022_PACS_008"
  | "ISO20022_CAMT_053"
  | "EXCHANGE_PROVENANCE_TAG"
  | "BI_FAST_SANDBOX"
  | "QRIS_SANDBOX";

export type HopType =
  | "INTERNAL_MERCHANT"
  | "ECOSYSTEM_CLEARING"
  | "EXTERNAL_EXCHANGE"
  | "ATTEMPT_PROMOTION_CB";

export interface StructuredError {
  readonly code: string;
  readonly message: string;
  readonly details?: Readonly<Record<string, string>>;
}

export class OrionParityError extends Error {
  readonly code: string;
  readonly details?: Readonly<Record<string, string>>;

  constructor(
    code: string,
    message: string,
    details?: Readonly<Record<string, string>>
  ) {
    super(`[${code}] ${message}`);
    this.name = "OrionParityError";
    this.code = code;
    this.details = details;
  }

  toStructured(): StructuredError {
    return this.details
      ? { code: this.code, message: this.message, details: this.details }
      : { code: this.code, message: this.message };
  }
}
