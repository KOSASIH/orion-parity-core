/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V4.0 Multi-Jurisdiction Settlement Router.
 * Policy-driven deterministic router mapping verified clearing batches to
 * jurisdiction-separated sandbox envelopes:
 *   - ISO 20022 pacs.008 (cross-border FI-to-FI credit transfer)
 *   - ISO 20022 camt.053 (bank-to-customer statement)
 *   - ISO 20022 camt.054 (bank-to-customer debit/credit notification)
 *   - Exchange provenance webhook (JSON header & signed-free digest)
 *   - Decoupled Indonesian BI-FAST sandbox fiat leg (IDR)
 *   - Decoupled Indonesian QRIS sandbox fiat leg (IDR)
 *
 * Enforces:
 *   - Hard rejection (ERR_JURISDICTION_RAIL_MIX) whenever crypto-asset unit valuation
 *     is conflated with regulated domestic or cross-border fiat payment instructions
 *   - Reserve circuit breaker (ERR_CIRCUIT_BREAKER_OPEN) below MIN_RESERVE_BPS (10,000n bps)
 *   - AI_DIRECT_SIGNING = false and EXECUTION_MODE = "SIMULATION / SANDBOX"
 *   - Zero IEEE-754 floating-point math
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  type CircuitBreakerState,
  computeIdrMicroFromUsdMicro,
  computeUsdMicroFromMicroPi,
  type DiodeState,
  EXECUTION_MODE,
  formatMicro,
  MIN_RESERVE_BPS,
  type ProvenanceClass,
  sha256Hex,
  type StructuredError,
} from "../../shared/src/index.ts";
import {
  type OmniRailInput,
  serializeOmniRail,
} from "../../omni-rail/src/index.ts";

export const ERR_JURISDICTION_RAIL_MIX = "ERR_JURISDICTION_RAIL_MIX" as const;
export const ERR_CIRCUIT_BREAKER_OPEN = "ERR_CIRCUIT_BREAKER_OPEN" as const;
export const ERR_UNSUPPORTED_ROUTE = "ERR_UNSUPPORTED_ROUTE" as const;

export type JurisdictionCode = "GLOBAL_ISO" | "ID_DOMESTIC" | "SG_CUSTODY";

export type JurisdictionRouteFormat =
  | "ISO20022_PACS_008"
  | "ISO20022_CAMT_053"
  | "ISO20022_CAMT_054"
  | "EXCHANGE_PROVENANCE_WEBHOOK"
  | "BI_FAST_SANDBOX"
  | "QRIS_SANDBOX";

export interface JurisdictionRouteRequest {
  readonly batchId: string;
  readonly epoch: number;
  readonly timestampIso: string;
  readonly jurisdiction: JurisdictionCode;
  readonly routeFormat: JurisdictionRouteFormat;
  readonly provenanceClass: ProvenanceClass;
  readonly diodeState: DiodeState;
  readonly amountMicroPi: bigint;
  readonly pegUsdMicro: bigint;
  readonly fxUsdIdr: bigint;
  readonly reserveCoverageBps: bigint;
  readonly circuitBreakerState: CircuitBreakerState;
  readonly zkLineageRoot: string;
  readonly debtorRef: string;
  readonly creditorRef: string;
  readonly merchantNmid?: string;
  /** Must be true for every compliant dispatch. false triggers ERR_JURISDICTION_RAIL_MIX. */
  readonly railSeparated: boolean;
  /** Must be false. true indicates crypto unit valuation was conflated inside fiat instruction. */
  readonly cryptoValuationConflatedWithFiat?: boolean;
  readonly notificationType?: "CRDT" | "DBIT";
}

export interface JurisdictionPolicyNotice {
  readonly jurisdiction: JurisdictionCode;
  readonly fiatCurrency: "USD" | "IDR";
  readonly regulatorySeparationNote: string;
  readonly externalParityDisclaimer: string;
}

export interface JurisdictionRoutedEnvelope {
  readonly schema: "op-jurisdiction-route/4.0";
  readonly mode: "SIMULATION / SANDBOX";
  readonly aiDirectSigning: false;
  readonly batchId: string;
  readonly epoch: number;
  readonly jurisdiction: JurisdictionCode;
  readonly routeFormat: JurisdictionRouteFormat;
  readonly contentType: "application/xml" | "application/json" | "text/plain";
  readonly fiatSettlementPermitted: boolean;
  readonly railSeparated: true;
  readonly reserveCoverageBps: string;
  readonly circuitBreakerState: CircuitBreakerState;
  readonly valuationUsdMicro: string;
  readonly valuationIdrMicro: string;
  readonly policy: JurisdictionPolicyNotice;
  readonly payload: string;
  readonly payloadDigestSha256: string;
  readonly envelopeDigestSha256: string;
}

export interface JurisdictionRouteResult {
  readonly ok: boolean;
  readonly envelope?: JurisdictionRoutedEnvelope;
  readonly error?: StructuredError;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function isFiatSettlementLeg(routeFormat: JurisdictionRouteFormat): boolean {
  return routeFormat === "BI_FAST_SANDBOX" || routeFormat === "QRIS_SANDBOX";
}

function getPolicyNotice(
  jurisdiction: JurisdictionCode,
  routeFormat: JurisdictionRouteFormat
): JurisdictionPolicyNotice {
  const fiatCurrency: "USD" | "IDR" =
    jurisdiction === "ID_DOMESTIC" ||
    routeFormat === "BI_FAST_SANDBOX" ||
    routeFormat === "QRIS_SANDBOX"
      ? "IDR"
      : "USD";

  const regulatorySeparationNote =
    jurisdiction === "ID_DOMESTIC"
      ? "Decoupled domestic IDR payment rail metadata strictly separated from digital-asset ledger provenance outside retail payment clearing."
      : jurisdiction === "SG_CUSTODY"
      ? "Segregated custodian notification carrying detached cryptographic provenance references without commingling fiat settlement balances."
      : "Cross-border ISO 20022 sandbox envelope isolating provenance attestations in unstructured remittance metadata.";

  return {
    jurisdiction,
    fiatCurrency,
    regulatorySeparationNote,
    externalParityDisclaimer:
      "Software interoperability does not compel external exchanges, custodians, or central banks to honor PEG_USD_MICRO.",
  };
}

function serializeIso20022Camt054(
  req: JurisdictionRouteRequest,
  usdMicro: bigint,
  fiatAllowed: boolean
): { readonly contentType: "application/xml"; readonly payload: string } {
  const usdDecimal = formatMicro(usdMicro, {
    decimals: 2,
    thousandsSep: "",
    decimalSep: ".",
  });
  const ind = req.notificationType ?? "CRDT";
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.054.001.10">
  <BkToCstmrDbtCdtNtfctn>
    <GrpHdr>
      <MsgId>${escapeXml(req.batchId)}-NTFCTN</MsgId>
      <CreDtTm>${escapeXml(req.timestampIso)}</CreDtTm>
    </GrpHdr>
    <Ntfctn>
      <Id>SDCS-V4-EPOCH-${req.epoch}-${req.provenanceClass}</Id>
      <Acct>
        <Id><Othr><Id>ORION-${escapeXml(req.jurisdiction)}-${req.provenanceClass}</Id></Othr></Id>
        <Ccy>USD</Ccy>
      </Acct>
      <Ntry>
        <Amt Ccy="USD">${usdDecimal}</Amt>
        <CdtDbtInd>${ind}</CdtDbtInd>
        <Sts><Cd>${fiatAllowed ? "BOOK" : "PDNG"}</Cd></Sts>
        <NtryDtls>
          <TxDtls>
            <Refs>
              <EndToEndId>${escapeXml(req.batchId)}-E2E</EndToEndId>
            </Refs>
            <RltdPties>
              <Dbtr><Pty><Nm>${escapeXml(req.debtorRef)}</Nm></Pty></Dbtr>
              <Cdtr><Pty><Nm>${escapeXml(req.creditorRef)}</Nm></Pty></Cdtr>
            </RltdPties>
            <AddtlTxInf>MODE=${escapeXml(EXECUTION_MODE)}|AI_SIGN=false|CLASS=${req.provenanceClass}|DIODE=${req.diodeState}|RES_BPS=${req.reserveCoverageBps.toString(10)}|ZK_ROOT=${req.zkLineageRoot}|RAIL_SEPARATED=true</AddtlTxInf>
          </TxDtls>
        </NtryDtls>
      </Ntry>
    </Ntfctn>
  </BkToCstmrDbtCdtNtfctn>
</Document>`;

  return {
    contentType: "application/xml",
    payload: xml,
  };
}

function serializeExchangeProvenanceWebhook(
  req: JurisdictionRouteRequest,
  usdMicro: bigint,
  idrMicro: bigint,
  fiatAllowed: boolean
): { readonly contentType: "application/json"; readonly payload: string } {
  const body = {
    webhookEvent: "orion.provenance.attestation.v4",
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    batchId: req.batchId,
    epoch: req.epoch,
    timestampIso: req.timestampIso,
    jurisdiction: req.jurisdiction,
    provenance: {
      provenanceClass: req.provenanceClass,
      diodeState: req.diodeState,
      zkLineageRoot: req.zkLineageRoot,
      amountMicroPi: req.amountMicroPi.toString(10),
      referenceUsdMicro: usdMicro.toString(10),
      referenceIdrMicro: idrMicro.toString(10),
      advisoryOnly: true,
    },
    reserveGate: {
      reserveCoverageBps: req.reserveCoverageBps.toString(10),
      minReserveBps: MIN_RESERVE_BPS.toString(10),
      circuitBreakerState: req.circuitBreakerState,
      fiatSettlementPermitted: fiatAllowed,
    },
    railSeparation: {
      railSeparated: true,
      cryptoValuationConflatedWithFiat: false,
    },
    counterparties: {
      debtorRef: req.debtorRef,
      creditorRef: req.creditorRef,
    },
  };
  const digest = sha256Hex(canonicalJsonStringify(body));
  return {
    contentType: "application/json",
    payload: JSON.stringify({ ...body, contentDigestSha256: digest }, null, 2),
  };
}

/**
 * Routes a verified clearing batch to a jurisdiction-separated sandbox envelope.
 * Never throws on policy violations — returns deterministic structured errors.
 */
export function routeJurisdictionSettlement(
  req: JurisdictionRouteRequest
): JurisdictionRouteResult {
  // 1. Strict separation between crypto-asset valuation and fiat payment instructions
  if (!req.railSeparated || req.cryptoValuationConflatedWithFiat === true) {
    return {
      ok: false,
      error: {
        code: ERR_JURISDICTION_RAIL_MIX,
        message: `Rejected route ${req.routeFormat} for jurisdiction ${req.jurisdiction}: crypto-asset unit valuation cannot be conflated with regulated fiat payment instructions.`,
        details: {
          batchId: req.batchId,
          jurisdiction: req.jurisdiction,
          routeFormat: req.routeFormat,
          railSeparated: String(req.railSeparated),
          cryptoValuationConflatedWithFiat: String(
            Boolean(req.cryptoValuationConflatedWithFiat)
          ),
        },
      },
    };
  }

  // 2. Enforce reserve coverage gate on fiat payout instructions
  const fiatAllowed =
    req.circuitBreakerState === "CLOSED" &&
    req.reserveCoverageBps >= MIN_RESERVE_BPS;

  if (isFiatSettlementLeg(req.routeFormat) && !fiatAllowed) {
    return {
      ok: false,
      error: {
        code: ERR_CIRCUIT_BREAKER_OPEN,
        message: `Blocked fiat instruction ${req.routeFormat}: reserve coverage (${req.reserveCoverageBps.toString(10)} bps) is below MIN_RESERVE_BPS (${MIN_RESERVE_BPS.toString(10)} bps).`,
        details: {
          batchId: req.batchId,
          routeFormat: req.routeFormat,
          reserveCoverageBps: req.reserveCoverageBps.toString(10),
          minReserveBps: MIN_RESERVE_BPS.toString(10),
          circuitBreakerState: req.circuitBreakerState,
        },
      },
    };
  }

  const usdMicro = computeUsdMicroFromMicroPi(req.amountMicroPi, req.pegUsdMicro);
  const idrMicro = computeIdrMicroFromUsdMicro(usdMicro, req.fxUsdIdr);

  const omniInput: OmniRailInput = {
    messageId: req.batchId,
    epoch: req.epoch,
    timestampIso: req.timestampIso,
    provenanceClass: req.provenanceClass,
    diodeState: req.diodeState,
    amountMicroPi: req.amountMicroPi,
    pegUsdMicro: req.pegUsdMicro,
    fxUsdIdr: req.fxUsdIdr,
    reserveCoverageBps: req.reserveCoverageBps,
    circuitBreakerState: req.circuitBreakerState,
    zkLineageRoot: req.zkLineageRoot,
    debtorRef: req.debtorRef,
    creditorRef: req.creditorRef,
    merchantNmid: req.merchantNmid,
  };

  let contentType: "application/xml" | "application/json" | "text/plain";
  let payload: string;

  switch (req.routeFormat) {
    case "ISO20022_PACS_008": {
      const res = serializeOmniRail("ISO20022_PACS_008", omniInput, {
        enforceReserveGate: false,
      });
      contentType = res.contentType;
      payload = res.payload;
      break;
    }
    case "ISO20022_CAMT_053": {
      const res = serializeOmniRail("ISO20022_CAMT_053", omniInput, {
        enforceReserveGate: false,
      });
      contentType = res.contentType;
      payload = res.payload;
      break;
    }
    case "ISO20022_CAMT_054": {
      const res = serializeIso20022Camt054(req, usdMicro, fiatAllowed);
      contentType = res.contentType;
      payload = res.payload;
      break;
    }
    case "EXCHANGE_PROVENANCE_WEBHOOK": {
      const res = serializeExchangeProvenanceWebhook(
        req,
        usdMicro,
        idrMicro,
        fiatAllowed
      );
      contentType = res.contentType;
      payload = res.payload;
      break;
    }
    case "BI_FAST_SANDBOX": {
      const res = serializeOmniRail("BI_FAST_SANDBOX", omniInput, {
        enforceReserveGate: true,
      });
      contentType = res.contentType;
      payload = res.payload;
      break;
    }
    case "QRIS_SANDBOX": {
      const res = serializeOmniRail("QRIS_SANDBOX", omniInput, {
        enforceReserveGate: true,
      });
      contentType = res.contentType;
      payload = res.payload;
      break;
    }
    default: {
      return {
        ok: false,
        error: {
          code: ERR_UNSUPPORTED_ROUTE,
          message: `Unsupported jurisdiction route format.`,
        },
      };
    }
  }

  const policy = getPolicyNotice(req.jurisdiction, req.routeFormat);
  const payloadDigestSha256 = sha256Hex(payload);

  const envelopeBody = {
    schema: "op-jurisdiction-route/4.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    batchId: req.batchId,
    epoch: req.epoch,
    jurisdiction: req.jurisdiction,
    routeFormat: req.routeFormat,
    contentType,
    fiatSettlementPermitted: fiatAllowed,
    railSeparated: true as const,
    reserveCoverageBps: req.reserveCoverageBps.toString(10),
    circuitBreakerState: req.circuitBreakerState,
    valuationUsdMicro: usdMicro.toString(10),
    valuationIdrMicro: idrMicro.toString(10),
    policy,
    payload,
    payloadDigestSha256,
  };

  return {
    ok: true,
    envelope: {
      ...envelopeBody,
      envelopeDigestSha256: sha256Hex(canonicalJsonStringify(envelopeBody)),
    },
  };
}
