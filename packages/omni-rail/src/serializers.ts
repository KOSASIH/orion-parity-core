/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * Layer 5 — Omni-Rail Deterministic Message Serializers.
 * Generates ISO 20022 (pacs.008, camt.053), exchange provenance tag headers,
 * and decoupled Indonesian BI-FAST and QRIS sandbox settlement envelopes.
 * Enforces hard separation between digital asset provenance and domestic IDR rails.
 */

import {
  type CircuitBreakerState,
  computeIdrMicroFromUsdMicro,
  computeUsdMicroFromMicroPi,
  type DiodeState,
  EXECUTION_MODE,
  formatMicro,
  MIN_RESERVE_BPS,
  OrionParityError,
  type ProvenanceClass,
  type RailFormat,
  sha256Hex,
} from "../../shared/src/index.ts";

export interface OmniRailInput {
  readonly messageId: string;
  readonly epoch: number;
  readonly timestampIso: string;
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
}

export interface SerializedRailPayload {
  readonly railFormat: RailFormat;
  readonly contentType: "application/xml" | "application/json" | "text/plain";
  readonly fiatSettlementPermitted: boolean;
  readonly classificationSeparation: string;
  readonly payload: string;
  readonly payloadDigestSha256: string;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function assertFiatRailAllowed(input: OmniRailInput, railFormat: RailFormat): void {
  if (
    input.circuitBreakerState === "CIRCUIT_BREAKER_OPEN" ||
    input.reserveCoverageBps < MIN_RESERVE_BPS
  ) {
    throw new OrionParityError(
      "ERR_CIRCUIT_BREAKER_OPEN",
      `Cannot emit ${railFormat} fiat payout envelope while reserve coverage (${input.reserveCoverageBps.toString(10)} bps) is below MIN_RESERVE_BPS (${MIN_RESERVE_BPS.toString(10)} bps).`,
      {
        railFormat,
        reserveCoverageBps: input.reserveCoverageBps.toString(10),
        minReserveBps: MIN_RESERVE_BPS.toString(10),
      }
    );
  }
}

export function serializeIso20022Pacs008(input: OmniRailInput): SerializedRailPayload {
  const fiatAllowed =
    input.circuitBreakerState === "CLOSED" &&
    input.reserveCoverageBps >= MIN_RESERVE_BPS;
  const usdMicro = computeUsdMicroFromMicroPi(input.amountMicroPi, input.pegUsdMicro);
  const usdDecimal = formatMicro(usdMicro, { decimals: 2, thousandsSep: "", decimalSep: "." });
  const piDecimal = formatMicro(input.amountMicroPi, { decimals: 6, thousandsSep: "", decimalSep: "." });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.008.001.10">
  <FIToFICstmrCdtTrf>
    <GrpHdr>
      <MsgId>${escapeXml(input.messageId)}</MsgId>
      <CreDtTm>${escapeXml(input.timestampIso)}</CreDtTm>
      <NbOfTxs>1</NbOfTxs>
      <SttlmInf>
        <SttlmMtd>CLRG</SttlmMtd>
        <ClrSys><Prtry>ORION-PARITY-SANDBOX</Prtry></ClrSys>
      </SttlmInf>
    </GrpHdr>
    <CdtTrfTxInf>
      <PmtId>
        <EndToEndId>${escapeXml(input.messageId)}-E2E</EndToEndId>
        <UETR>${escapeXml(sha256Hex(input.messageId).slice(0, 32))}</UETR>
      </PmtId>
      <IntrBkSttlmAmt Ccy="USD">${usdDecimal}</IntrBkSttlmAmt>
      <InstdAmt Ccy="XPI">${piDecimal}</InstdAmt>
      <Dbtr><Nm>${escapeXml(input.debtorRef)}</Nm></Dbtr>
      <Cdtr><Nm>${escapeXml(input.creditorRef)}</Nm></Cdtr>
      <RmtInf>
        <Ustrd>MODE=${escapeXml(EXECUTION_MODE)}|EPOCH=${input.epoch}|CLASS=${input.provenanceClass}|DIODE=${input.diodeState}|RES_BPS=${input.reserveCoverageBps.toString(10)}|ZK_ROOT=${input.zkLineageRoot.slice(0, 24)}|FIAT_GATE=${fiatAllowed ? "ELIGIBLE" : "BLOCKED_POR"}</Ustrd>
      </RmtInf>
    </CdtTrfTxInf>
  </FIToFICstmrCdtTrf>
</Document>`;

  return {
    railFormat: "ISO20022_PACS_008",
    contentType: "application/xml",
    fiatSettlementPermitted: fiatAllowed,
    classificationSeparation: "Settlement instruction carries provenance metadata in unstructured remittance; does not bind external clearing banks.",
    payload: xml,
    payloadDigestSha256: sha256Hex(xml),
  };
}

export function serializeIso20022Camt053(input: OmniRailInput): SerializedRailPayload {
  const fiatAllowed =
    input.circuitBreakerState === "CLOSED" &&
    input.reserveCoverageBps >= MIN_RESERVE_BPS;
  const usdMicro = computeUsdMicroFromMicroPi(input.amountMicroPi, input.pegUsdMicro);
  const usdDecimal = formatMicro(usdMicro, { decimals: 2, thousandsSep: "", decimalSep: "." });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.10">
  <BkToCstmrStmt>
    <GrpHdr>
      <MsgId>${escapeXml(input.messageId)}-STMT</MsgId>
      <CreDtTm>${escapeXml(input.timestampIso)}</CreDtTm>
    </GrpHdr>
    <Stmt>
      <Id>SDCS-EPOCH-${input.epoch}-${input.provenanceClass}</Id>
      <Acct>
        <Id><Othr><Id>ORION-${input.provenanceClass}-BOOK</Id></Othr></Id>
        <Ccy>USD</Ccy>
      </Acct>
      <Ntry>
        <Amt Ccy="USD">${usdDecimal}</Amt>
        <CdtDbtInd>CRDT</CdtDbtInd>
        <Sts><Cd>${fiatAllowed ? "BOOK" : "PDNG"}</Cd></Sts>
        <AddtlNtryInf>SANDBOX|CLASS=${input.provenanceClass}|DIODE=${input.diodeState}|RESERVE_BPS=${input.reserveCoverageBps.toString(10)}|CB_BREAKER=${input.circuitBreakerState}|ZK=${input.zkLineageRoot}</AddtlNtryInf>
      </Ntry>
    </Stmt>
  </BkToCstmrStmt>
</Document>`;

  return {
    railFormat: "ISO20022_CAMT_053",
    contentType: "application/xml",
    fiatSettlementPermitted: fiatAllowed,
    classificationSeparation: "Statement isolates CB and NCB books into separate account namespaces.",
    payload: xml,
    payloadDigestSha256: sha256Hex(xml),
  };
}

export function serializeExchangeProvenanceTag(input: OmniRailInput): SerializedRailPayload {
  const usdMicro = computeUsdMicroFromMicroPi(input.amountMicroPi, input.pegUsdMicro);
  const lines = [
    `X-Orion-Mode: ${EXECUTION_MODE}`,
    `X-Orion-Schema: op-envelope/1.0`,
    `X-Orion-Epoch: ${input.epoch}`,
    `X-Orion-Provenance-Class: ${input.provenanceClass}`,
    `X-Orion-Diode-State: ${input.diodeState}`,
    `X-Orion-Amount-Micro-Pi: ${input.amountMicroPi.toString(10)}`,
    `X-Orion-Valuation-Usd-Micro: ${usdMicro.toString(10)}`,
    `X-Orion-Reserve-Bps: ${input.reserveCoverageBps.toString(10)}`,
    `X-Orion-Circuit-Breaker: ${input.circuitBreakerState}`,
    `X-Orion-ZK-Lineage-Root: ${input.zkLineageRoot}`,
    `X-Orion-AI-Direct-Signing: false`,
    `X-Orion-Advisory-Notice: Informational provenance header only; exchanges determine spot pricing independently.`,
  ];
  const payload = lines.join("\n");
  return {
    railFormat: "EXCHANGE_PROVENANCE_TAG",
    contentType: "text/plain",
    fiatSettlementPermitted:
      input.circuitBreakerState === "CLOSED" &&
      input.reserveCoverageBps >= MIN_RESERVE_BPS,
    classificationSeparation: "Exchange hop deposits trigger irreversible TAINTED_EXCHANGE tagging.",
    payload,
    payloadDigestSha256: sha256Hex(payload),
  };
}

export function serializeBiFastSandboxEnvelope(
  input: OmniRailInput,
  options?: { readonly enforceReserveGate?: boolean }
): SerializedRailPayload {
  if (options?.enforceReserveGate !== false) {
    assertFiatRailAllowed(input, "BI_FAST_SANDBOX");
  }
  const fiatAllowed =
    input.circuitBreakerState === "CLOSED" &&
    input.reserveCoverageBps >= MIN_RESERVE_BPS;
  const usdMicro = computeUsdMicroFromMicroPi(input.amountMicroPi, input.pegUsdMicro);
  const idrMicro = computeIdrMicroFromUsdMicro(usdMicro, input.fxUsdIdr);
  const idrWhole = idrMicro / 1_000_000n;

  const envelope = {
    envelopeType: "BI-FAST-SANDBOX-DECOUPLED",
    mode: EXECUTION_MODE,
    messageId: `${input.messageId}-BIFAST`,
    timestampIso: input.timestampIso,
    domesticRailLayer: {
      rail: "BI-FAST",
      currency: "IDR",
      settlementAmountIdr: idrWhole.toString(10),
      settlementAmountIdrMicro: idrMicro.toString(10),
      fxUsdIdr: input.fxUsdIdr.toString(10),
      sourceAccountRef: input.debtorRef,
      beneficiaryAccountRef: input.creditorRef,
      settlementEligibility: fiatAllowed ? "ELIGIBLE_IN_SANDBOX" : "BLOCKED_BY_RESERVE_VAULT",
      legalClassificationNote: "Domestic IDR rail settles fiat only; crypto-asset leg is decoupled outside Bank Indonesia retail settlement.",
    },
    detachedAssetReference: {
      provenanceClass: input.provenanceClass,
      diodeState: input.diodeState,
      amountMicroPi: input.amountMicroPi.toString(10),
      pegUsdMicroReference: input.pegUsdMicro.toString(10),
      zkLineageRoot: input.zkLineageRoot,
      reserveCoverageBps: input.reserveCoverageBps.toString(10),
      circuitBreakerState: input.circuitBreakerState,
    },
  };

  const payload = JSON.stringify(envelope, null, 2);
  return {
    railFormat: "BI_FAST_SANDBOX",
    contentType: "application/json",
    fiatSettlementPermitted: fiatAllowed,
    classificationSeparation: "Decoupled domestic IDR payment envelope separated from digital asset ledger classification.",
    payload,
    payloadDigestSha256: sha256Hex(payload),
  };
}

export function serializeQrisSandboxEnvelope(
  input: OmniRailInput,
  options?: { readonly enforceReserveGate?: boolean }
): SerializedRailPayload {
  if (options?.enforceReserveGate !== false) {
    assertFiatRailAllowed(input, "QRIS_SANDBOX");
  }
  const fiatAllowed =
    input.circuitBreakerState === "CLOSED" &&
    input.reserveCoverageBps >= MIN_RESERVE_BPS;
  const usdMicro = computeUsdMicroFromMicroPi(input.amountMicroPi, input.pegUsdMicro);
  const idrMicro = computeIdrMicroFromUsdMicro(usdMicro, input.fxUsdIdr);
  const idrWhole = idrMicro / 1_000_000n;

  const envelope = {
    envelopeType: "QRIS-SANDBOX-DECOUPLED",
    mode: EXECUTION_MODE,
    merchantNmid: input.merchantNmid ?? "ID1020260000001-SANDBOX",
    merchantName: input.creditorRef,
    timestampIso: input.timestampIso,
    domesticPaymentRail: {
      standard: "QRIS_MPM_EMV_SANDBOX",
      currencyCodeNumeric: "360",
      currency: "IDR",
      amountIdr: idrWhole.toString(10),
      amountIdrMicro: idrMicro.toString(10),
      fxUsdIdr: input.fxUsdIdr.toString(10),
      status: fiatAllowed ? "SIMULATED_READY" : "BLOCKED_CIRCUIT_BREAKER_OPEN",
      complianceNotice: "Simulated Indonesian merchant QRIS envelope carrying IDR-denominated value only. Does not mandate external conversion at PEG_USD_MICRO.",
    },
    detachedProvenanceRef: {
      epoch: input.epoch,
      provenanceClass: input.provenanceClass,
      diodeState: input.diodeState,
      zkLineageRoot: input.zkLineageRoot,
      reserveCoverageBps: input.reserveCoverageBps.toString(10),
    },
  };

  const payload = JSON.stringify(envelope, null, 2);
  return {
    railFormat: "QRIS_SANDBOX",
    contentType: "application/json",
    fiatSettlementPermitted: fiatAllowed,
    classificationSeparation: "QRIS merchant settlement remains purely IDR fiat; provenance reference is detached audit metadata.",
    payload,
    payloadDigestSha256: sha256Hex(payload),
  };
}

export function serializeOmniRail(
  railFormat: RailFormat,
  input: OmniRailInput,
  options?: { readonly enforceReserveGate?: boolean }
): SerializedRailPayload {
  switch (railFormat) {
    case "ISO20022_PACS_008":
      return serializeIso20022Pacs008(input);
    case "ISO20022_CAMT_053":
      return serializeIso20022Camt053(input);
    case "EXCHANGE_PROVENANCE_TAG":
      return serializeExchangeProvenanceTag(input);
    case "BI_FAST_SANDBOX":
      return serializeBiFastSandboxEnvelope(input, options);
    case "QRIS_SANDBOX":
      return serializeQrisSandboxEnvelope(input, options);
  }
}
