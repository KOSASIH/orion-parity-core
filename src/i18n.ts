/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * Bilingual dictionary (EN / ID) for ORION-PARITY Command Center V3.0.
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
  readonly rollbackSnapshot: string;
  readonly migratedNotice: string;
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
    string,
    string,
    string,
  ];
  readonly navTitleV1: string;
  readonly navTitleV2: string;
  readonly navTitleV3: string;
  readonly footerNote: string;
  readonly summaryAmountLabel: string;
  readonly summaryPegLabel: string;
  readonly summaryCoverageLabel: string;
  readonly summaryQuorumLabel: string;
  readonly copyPayload: string;
  readonly copied: string;
  readonly downloadJson: string;
  readonly layerTitles: readonly [
    string,
    string,
    string,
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
  readonly layerDescs: readonly [
    string,
    string,
    string,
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
}

export const COPY: Readonly<Record<LanguageCode, UiCopy>> = {
  EN: {
    bannerTitle: "EXECUTION_MODE: SIMULATION / SANDBOX · AI_DIRECT_SIGNING: false",
    bannerDisclaimer:
      "Illustrative simulation only. Code does not force external exchanges or central banks to honor PEG_USD_MICRO. Fiat payout envelopes are blocked whenever reserve coverage is below 10,000 bps (100.00%).",
    auditorBanner:
      "AUDITOR read-only mode is active. All state-mutating controls are disabled in both UI and event handlers.",
    brandSubtitle: "SDCS-Ω Substrate · V3.0",
    roleOperator: "Operator",
    roleAuditor: "Auditor",
    resetSandbox: "Reset",
    rollbackSnapshot: "Export Rollback JSON",
    migratedNotice: "Migrated losslessly to v3",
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
      "10. Pilot Cap Desk",
      "11. Air-Gapped Ceremony",
      "12. Proof Archive",
    ],
    navTitleV1: "Core Layers (V1.0)",
    navTitleV2: "Verification Suite (V2.0)",
    navTitleV3: "Pilot & Archive (V3.0)",
    footerNote: "KOSASIH · Kuningan, West Java · Apache-2.0",
    summaryAmountLabel: "Active Clearing Amount",
    summaryPegLabel: "Simulated Reference Peg",
    summaryCoverageLabel: "Reserve Coverage",
    summaryQuorumLabel: "Attestation Quorum",
    copyPayload: "Copy payload",
    copied: "Copied",
    downloadJson: "Export JSON",
    layerTitles: [
      "ZK-MLN Provenance Verifier",
      "One-Way Parity Diode Tester",
      "Dual-Book Double-Entry Ledger",
      "Proof-of-Reserve & Circuit Breaker",
      "Omni-Rail Payload Inspector",
      "Hybrid Attestation & M-of-N Quorum Sealer",
      "Verifier SDK Playground",
      "Deterministic Chaos Fault Lab",
      "Readiness Gate (op-readiness/2.0)",
      "Merchant Pilot Cap Desk",
      "Air-Gapped Quorum Ceremony Studio",
      "Hash-Chained Proof Archive (op-proof-bundle/3.0)",
    ],
    layerDescs: [
      "Constructs domain-separated SHA-256 Merkle trees separating CB and NCB origin classes while blinding raw user identifiers.",
      "Enforces irreversible taint state transitions. External exchange hops latch assets into TAINTED_EXCHANGE permanently and reject NCB to CB promotion.",
      "Maintains isolated CB and NCB accounting books in integer BigInt micro-units. Enforces balanced debits and credits on every hash-chained entry.",
      "Computes reserveCoverageBps using pure integer BigInt division. Engages CIRCUIT_BREAKER_OPEN and blocks USD/IDR payouts below 10,000 bps.",
      "Serializes deterministic ISO 20022 (pacs.008, camt.053), exchange provenance headers, and decoupled Indonesian BI-FAST and QRIS sandbox envelopes.",
      "Builds op-envelope/1.0 attestation payloads with aiDirectSigning locked to false, explicit 3-of-5 human/hardware approvals, and read-only audit verification.",
      "Test zero-dependency external adapter checks (verifyDepositTag, verifyEnvelopeDigest, reconcileDualBooks) and inspect deterministic SHA-256 verdicts.",
      "Run seeded adversarial fault-injection scenarios including CB + 1n μPI NCB taint propagation, Merkle replays, 9,999 bps reserve cliffs, and forged AI signing.",
      "Execute all six pre-publication and pilot readiness checks against live state and export a sanitized JSON readiness bundle.",
      "Configure merchant per-transaction and daily BigInt caps, simulate internal CB barter vs. reserve-gated IDR/USD payouts, and inspect enforcement codes.",
      "Step through the 4-stage offline 3-of-5 ceremony, copy or import air-gapped JSON attestations, and verify duplicate-signer or AI-signing rejection.",
      "Inspect append-only SHA-256 hash-linked epochs combining op-envelope/1.0, chaos digests, readiness snapshots, and ceremony seals with one-click tamper testing.",
    ],
  },
  ID: {
    bannerTitle: "EXECUTION_MODE: SIMULATION / SANDBOX · AI_DIRECT_SIGNING: false",
    bannerDisclaimer:
      "Hanya simulasi ilustratif. Kode ini tidak memaksa bursa eksternal atau bank sentral mengakui PEG_USD_MICRO. Amplop pembayaran fiat diblokir jika cakupan cadangan di bawah 10.000 bps (100,00%).",
    auditorBanner:
      "Mode baca-saja AUDITOR aktif. Seluruh kontrol pengubah status dinonaktifkan pada antarmuka maupun event handler.",
    brandSubtitle: "Substrat SDCS-Ω · V3.0",
    roleOperator: "Operator",
    roleAuditor: "Auditor",
    resetSandbox: "Atur Ulang",
    rollbackSnapshot: "Ekspor JSON Rollback",
    migratedNotice: "Dimigrasikan ke v3",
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
      "10. Batas Pilot Merchant",
      "11. Seremoni Air-Gapped",
      "12. Arsip Bukti",
    ],
    navTitleV1: "Lapisan Inti (V1.0)",
    navTitleV2: "Rangkaian Verifikasi (V2.0)",
    navTitleV3: "Pilot & Arsip (V3.0)",
    footerNote: "KOSASIH · Kuningan, Jawa Barat · Apache-2.0",
    summaryAmountLabel: "Nominal Kliring Aktif",
    summaryPegLabel: "Patokan Referensi Simulasi",
    summaryCoverageLabel: "Cakupan Cadangan",
    summaryQuorumLabel: "Kuorum Atestasi",
    copyPayload: "Salin payload",
    copied: "Tersalin",
    downloadJson: "Ekspor JSON",
    layerTitles: [
      "Verifikator Provenans ZK-MLN",
      "Penguji Dioda Paritas Satu Arah",
      "Buku Besar Ganda Terisolasi",
      "Proof-of-Reserve & Pemutus Sirkuit",
      "Inspektor Payload Omni-Rail",
      "Atestasi Hibrida & Penyegel Kuorum M-of-N",
      "Playground Verifier SDK",
      "Chaos Fault Lab Deterministik",
      "Readiness Gate (op-readiness/2.0)",
      "Meja Batas Pilot Merchant",
      "Studio Seremoni Kuorum Air-Gapped",
      "Arsip Bukti Berantai Hash (op-proof-bundle/3.0)",
    ],
    layerDescs: [
      "Membangun pohon Merkle SHA-256 terpisah-domain yang membedakan asal CB dan NCB tanpa mengekspos identitas asli pengguna.",
      "Menegakkan transisi status permanen. Perpindahan ke bursa eksternal mengunci aset ke TAINTED_EXCHANGE dan selalu menolak promosi NCB ke CB.",
      "Menjaga pembukuan CB dan NCB terpisah dalam unit mikro BigInt. Menegakkan keseimbangan debit dan kredit pada setiap entri berantai hash.",
      "Menghitung reserveCoverageBps menggunakan pembagian integer BigInt murni. Mengaktifkan CIRCUIT_BREAKER_OPEN dan memblokir pencairan USD/IDR di bawah 10.000 bps.",
      "Menyusun payload deterministik ISO 20022 (pacs.008, camt.053), header provenans bursa, serta amplop sandbox BI-FAST dan QRIS Indonesia yang terpisah.",
      "Menghasilkan amplop op-envelope/1.0 dengan aiDirectSigning terkunci false, persetujuan eksplisit 3-dari-5 perangkat keras/manusia, dan verifikasi auditor baca-saja.",
      "Uji adapter verifikasi eksternal tanpa dependensi (verifyDepositTag, verifyEnvelopeDigest, reconcileDualBooks) dan periksa putusan SHA-256 deterministik.",
      "Jalankan skenario injeksi gangguan ber-seed termasuk pencampuran CB + 1n μPI NCB, replay Merkle, penurunan cadangan ke 9.999 bps, dan pemalsuan AI signing.",
      "Jalankan keenam pemeriksaan kesiapan pra-publikasi terhadap status aktif dan ekspor bundel JSON kesiapan yang telah disanitasi.",
      "Atur batas per-transaksi dan harian merchant dalam BigInt, simulasikan barter internal CB vs. pencairan IDR/USD berpagar cadangan, dan periksa kode penolakan.",
      "Jalani 4 tahap seremoni offline 3-dari-5, salin atau impor JSON atestasi air-gapped, dan verifikasi penolakan penandatangan ganda atau AI signing.",
      "Periksa epoch terhubung hash SHA-256 append-only yang menggabungkan op-envelope/1.0, digest chaos, snapshot readiness, dan segel seremoni dengan uji manipulasi.",
    ],
  },
};
