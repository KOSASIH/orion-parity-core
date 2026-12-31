/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * Bilingual dictionary (EN / ID) for ORION-PARITY Command Center V2.0.
 */

import type { LanguageCode } from "../packages/shared/src/index.ts";

export interface UiCopy {
  readonly bannerTitle: string;
  readonly bannerDisclaimer: string;
  readonly auditorBanner: string;
  readonly brandSubtitle: string;
  readonly roleOperator: string;
  readonly roleAuditor: string;
  readonly resetSandbox: string;
  readonly rollbackV1: string;
  readonly migratedBadge: string;
  readonly navSections: readonly [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  readonly navTitleV1: string;
  readonly navTitleV2: string;
  readonly footerNote: string;
  readonly summaryAmountLabel: string;
  readonly summaryPegLabel: string;
  readonly summaryCoverageLabel: string;
  readonly summaryQuorumLabel: string;
  readonly copyPayload: string;
  readonly copied: string;
  readonly downloadJson: string;
  readonly layer1Title: string;
  readonly layer1Desc: string;
  readonly layer2Title: string;
  readonly layer2Desc: string;
  readonly layer3Title: string;
  readonly layer3Desc: string;
  readonly layer4Title: string;
  readonly layer4Desc: string;
  readonly layer5Title: string;
  readonly layer5Desc: string;
  readonly layer6Title: string;
  readonly layer6Desc: string;
  readonly layer7Title: string;
  readonly layer7Desc: string;
  readonly layer8Title: string;
  readonly layer8Desc: string;
  readonly layer9Title: string;
  readonly layer9Desc: string;
}

export const COPY: Readonly<Record<LanguageCode, UiCopy>> = {
  EN: {
    bannerTitle: "EXECUTION_MODE: SIMULATION / SANDBOX · AI_DIRECT_SIGNING: false",
    bannerDisclaimer:
      "Illustrative simulation only. Code does not force external exchanges or central banks to honor PEG_USD_MICRO. Fiat payout envelopes are blocked whenever reserve coverage is below 10,000 bps (100.00%).",
    auditorBanner:
      "AUDITOR read-only mode is active. All state-mutating controls are disabled in both UI and event handlers.",
    brandSubtitle: "SDCS-Ω Substrate · V2.0",
    roleOperator: "Operator",
    roleAuditor: "Auditor",
    resetSandbox: "Reset",
    rollbackV1: "Export V1 Snapshot",
    migratedBadge: "Migrated from V1 state",
    navSections: [
      "01. ZK-MLN Lineage",
      "02. Parity Diode",
      "03. Dual Ledger",
      "04. Reserve Vault",
      "05. Omni-Rail Payloads",
      "06. Quorum Sealer",
      "07. Verifier SDK",
      "08. Chaos Fault Lab",
      "09. Readiness Gate",
    ],
    navTitleV1: "Core Layers (V1.0)",
    navTitleV2: "Verification Suite (V2.0)",
    footerNote: "KOSASIH · Kuningan, West Java · Apache-2.0",
    summaryAmountLabel: "Active Clearing Amount",
    summaryPegLabel: "Simulated Reference Peg",
    summaryCoverageLabel: "Reserve Coverage",
    summaryQuorumLabel: "Attestation Quorum",
    copyPayload: "Copy payload",
    copied: "Copied",
    downloadJson: "Export JSON",
    layer1Title: "ZK-MLN Provenance Verifier",
    layer1Desc:
      "Constructs domain-separated SHA-256 Merkle trees separating CB and NCB origin classes while blinding raw user identifiers.",
    layer2Title: "One-Way Parity Diode Tester",
    layer2Desc:
      "Enforces irreversible taint state transitions. External exchange hops latch assets into TAINTED_EXCHANGE permanently and reject NCB to CB promotion.",
    layer3Title: "Dual-Book Double-Entry Ledger",
    layer3Desc:
      "Maintains isolated CB and NCB accounting books in integer BigInt micro-units. Enforces balanced debits and credits on every hash-chained entry.",
    layer4Title: "Proof-of-Reserve & Circuit Breaker",
    layer4Desc:
      "Computes reserveCoverageBps using pure integer BigInt division. Engages CIRCUIT_BREAKER_OPEN and blocks USD/IDR payouts below 10,000 bps.",
    layer5Title: "Omni-Rail Payload Inspector",
    layer5Desc:
      "Serializes deterministic ISO 20022 (pacs.008, camt.053), exchange provenance headers, and decoupled Indonesian BI-FAST and QRIS sandbox envelopes.",
    layer6Title: "Hybrid Attestation & M-of-N Quorum Sealer",
    layer6Desc:
      "Builds op-envelope/1.0 attestation payloads with aiDirectSigning locked to false, explicit 3-of-5 human/hardware approvals, and read-only audit verification.",
    layer7Title: "Verifier SDK Playground",
    layer7Desc:
      "Test zero-dependency external adapter checks (verifyDepositTag, verifyEnvelopeDigest, reconcileDualBooks) and inspect deterministic SHA-256 verdicts.",
    layer8Title: "Deterministic Chaos Fault Lab",
    layer8Desc:
      "Run seeded adversarial fault-injection scenarios including CB + 1n μPI NCB taint propagation, Merkle replays, 9,999 bps reserve cliffs, and forged AI signing.",
    layer9Title: "Readiness Gate (op-readiness/2.0)",
    layer9Desc:
      "Execute all six pre-publication and pilot readiness checks against live state and export a sanitized JSON readiness bundle.",
  },
  ID: {
    bannerTitle: "EXECUTION_MODE: SIMULATION / SANDBOX · AI_DIRECT_SIGNING: false",
    bannerDisclaimer:
      "Hanya simulasi ilustratif. Kode ini tidak memaksa bursa eksternal atau bank sentral mengakui PEG_USD_MICRO. Amplop pembayaran fiat diblokir jika cakupan cadangan di bawah 10.000 bps (100,00%).",
    auditorBanner:
      "Mode baca-saja AUDITOR aktif. Seluruh kontrol pengubah status dinonaktifkan pada antarmuka maupun event handler.",
    brandSubtitle: "Substrat SDCS-Ω · V2.0",
    roleOperator: "Operator",
    roleAuditor: "Auditor",
    resetSandbox: "Atur Ulang",
    rollbackV1: "Ekspor Snapshot V1",
    migratedBadge: "Dimigrasikan dari V1",
    navSections: [
      "01. Silsilah ZK-MLN",
      "02. Dioda Paritas",
      "03. Buku Besar Ganda",
      "04. Brankas Cadangan",
      "05. Payload Omni-Rail",
      "06. Penyegel Kuorum",
      "07. Verifier SDK",
      "08. Chaos Fault Lab",
      "09. Readiness Gate",
    ],
    navTitleV1: "Lapisan Inti (V1.0)",
    navTitleV2: "Rangkaian Verifikasi (V2.0)",
    footerNote: "KOSASIH · Kuningan, Jawa Barat · Apache-2.0",
    summaryAmountLabel: "Nominal Kliring Aktif",
    summaryPegLabel: "Patokan Referensi Simulasi",
    summaryCoverageLabel: "Cakupan Cadangan",
    summaryQuorumLabel: "Kuorum Atestasi",
    copyPayload: "Salin payload",
    copied: "Tersalin",
    downloadJson: "Ekspor JSON",
    layer1Title: "Verifikator Provenans ZK-MLN",
    layer1Desc:
      "Membangun pohon Merkle SHA-256 terpisah-domain yang membedakan asal CB dan NCB tanpa mengekspos identitas asli pengguna.",
    layer2Title: "Penguji Dioda Paritas Satu Arah",
    layer2Desc:
      "Menegakkan transisi status permanen. Perpindahan ke bursa eksternal mengunci aset ke TAINTED_EXCHANGE dan selalu menolak promosi NCB ke CB.",
    layer3Title: "Buku Besar Ganda Terisolasi",
    layer3Desc:
      "Menjaga pembukuan CB dan NCB terpisah dalam unit mikro BigInt. Menegakkan keseimbangan debit dan kredit pada setiap entri berantai hash.",
    layer4Title: "Proof-of-Reserve & Pemutus Sirkuit",
    layer4Desc:
      "Menghitung reserveCoverageBps menggunakan pembagian integer BigInt murni. Mengaktifkan CIRCUIT_BREAKER_OPEN dan memblokir pencairan USD/IDR di bawah 10.000 bps.",
    layer5Title: "Inspektor Payload Omni-Rail",
    layer5Desc:
      "Menyusun payload deterministik ISO 20022 (pacs.008, camt.053), header provenans bursa, serta amplop sandbox BI-FAST dan QRIS Indonesia yang terpisah.",
    layer6Title: "Atestasi Hibrida & Penyegel Kuorum M-of-N",
    layer6Desc:
      "Menghasilkan amplop op-envelope/1.0 dengan aiDirectSigning terkunci false, persetujuan eksplisit 3-dari-5 perangkat keras/manusia, dan verifikasi auditor baca-saja.",
    layer7Title: "Playground Verifier SDK",
    layer7Desc:
      "Uji adapter verifikasi eksternal tanpa dependensi (verifyDepositTag, verifyEnvelopeDigest, reconcileDualBooks) dan periksa putusan SHA-256 deterministik.",
    layer8Title: "Chaos Fault Lab Deterministik",
    layer8Desc:
      "Jalankan skenario injeksi gangguan ber-seed termasuk pencampuran CB + 1n μPI NCB, replay Merkle, penurunan cadangan ke 9.999 bps, dan pemalsuan AI signing.",
    layer9Title: "Readiness Gate (op-readiness/2.0)",
    layer9Desc:
      "Jalankan keenam pemeriksaan kesiapan pra-publikasi terhadap status aktif dan ekspor bundel JSON kesiapan yang telah disanitasi.",
  },
};
