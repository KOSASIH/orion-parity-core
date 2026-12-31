/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * Bilingual dictionary (EN / ID) for ORION-PARITY Command Center V6.0.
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
  readonly navSections: readonly string[];
  readonly navTitleV1: string;
  readonly navTitleV2: string;
  readonly navTitleV3: string;
  readonly navTitleV4: string;
  readonly navTitleV5: string;
  readonly navTitleV6: string;
  readonly navTitleV7: string;
  readonly navTitleV8: string;
  readonly footerNote: string;
  readonly summaryAmountLabel: string;
  readonly summaryPegLabel: string;
  readonly summaryCoverageLabel: string;
  readonly summaryQuorumLabel: string;
  readonly copyPayload: string;
  readonly copied: string;
  readonly downloadJson: string;
  readonly layerTitles: readonly string[];
  readonly layerDescs: readonly string[];
}

export const COPY: Readonly<Record<LanguageCode, UiCopy>> = {
  EN: {
    bannerTitle: "EXECUTION_MODE: SIMULATION / SANDBOX · AI_DIRECT_SIGNING: false",
    bannerDisclaimer:
      "Illustrative simulation only. Code does not force external exchanges or central banks to honor PEG_USD_MICRO. Fiat payout envelopes are blocked whenever reserve coverage is below 10,000 bps (100.00%).",
    auditorBanner:
      "AUDITOR read-only mode is active. All state-mutating controls are disabled in both UI and event handlers.",
    brandSubtitle: "SDCS-Ω Substrate · V8.0",
    roleOperator: "Operator",
    roleAuditor: "Auditor",
    resetSandbox: "Reset",
    rollbackSnapshot: "Export Rollback JSON",
    migratedNotice: "Migrated losslessly to v8",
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
      "13. Federation Mesh",
      "14. Conformance Suite",
      "15. Jurisdiction Router",
      "16. BFT Finality Kernel",
      "17. ZK Solvency Attestor",
      "18. Shadow Gateway",
      "19. Atomic Netting Desk",
      "20. Arbitrage Cycle Guard",
      "21. Audit Packager",
      "22. Property Fuzzer",
      "23. FX & Reserve Stress",
      "24. Polyglot Vectors",
      "25. Crash-Recovery WAL",
      "26. Epoch Compactor",
      "27. Reproducible Manifest",
    ],
    navTitleV1: "Core Layers (V1.0)",
    navTitleV2: "Verification Suite (V2.0)",
    navTitleV3: "Pilot & Archive (V3.0)",
    navTitleV4: "Federation & Routing (V4.0)",
    navTitleV5: "Finality & Migration (V5.0)",
    navTitleV6: "Atomicity & Audit (V6.0)",
    navTitleV7: "Fuzz, Stress & Specs (V7.0)",
    navTitleV8: "Recovery & Release (V8.0)",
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
      "Federation Netting Mesh",
      "Universal Conformance Suite (op-conformance/4.0)",
      "Multi-Jurisdiction Settlement Router",
      "BFT Finality Kernel (N = 5, f = 1)",
      "Merkle-Sum Solvency Attestor (op-solvency/5.0)",
      "Shadow Migration Gateway",
      "Atomic Cross-Epoch Netting Desk",
      "Anti-Arbitrage Cycle Guard",
      "Portable Regulatory Audit Packager (op-audit-pack/6.0)",
      "Deterministic Property-Based Fuzzer",
      "FX & Reserve Liquidity Stress Desk",
      "Polyglot Test Vector Exporter (op-vectors/7.0)",
      "Crash-Recovery WAL Simulator",
      "Historical Epoch Checkpoint Compactor",
      "Reproducible Build Manifest (op-release/8.0)",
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
      "Multilateral BigInt netting across simulated merchant, custodian, and external exchange venues with 0n conservation, irreversible taint relay, and fork detection.",
      "Run the 7-vector signed-free op-conformance/4.0 integration matrix across venue profiles and toggle adversarial guard mutations to verify instant NON_CONFORMANT failure.",
      "Dispatch verified clearing batches to separated ISO 20022 (pacs.008, camt.053, camt.054), provenance webhook, BI-FAST, and QRIS envelopes with ERR_JURISDICTION_RAIL_MIX enforcement.",
      "Simulate N = 5, f = 1 validator outages, partition recovery, equivocation injection, and view-change taint persistence. Finality halts strictly below 4 honest attestations.",
      "Build anonymized BigInt Merkle-sum liability trees vs. verified reserves, test rejection of hidden negative leaves (-1n μPI), and export digest-verified op-solvency/5.0 commitments.",
      "Replay legacy deposit, transfer, and checkout batches in read-only shadow mode without mutating source fixtures and inspect exact parity diffs across USD and IDR rails.",
      "Execute deterministic 2PC (PREPARE → COMMIT | ABORT) cross-epoch netting batches. Inject a reserve drop to 9,999 bps, quorum shortfall, or unverified lineage leg to verify exact 0n balance delta on abort.",
      "Scan multi-hop transfer graphs for circular CB ↔ NCB wash loops, external exchange bridges, and timestamp reordering using integer BigInt spread math.",
      "Assemble V1.0–V6.0 artifacts under a single canonical SHA-256 manifest root with strict digital-asset vs. domestic IDR (BI-FAST / QRIS) separation and single-character tamper testing.",
      "Run seeded SplitMix64 BigInt property-based traces across internal clearing, exchange hops, splits, NCB dust merges, and quorum shortfalls. Inspect minimal shrunk counterexamples on fault injection.",
      "Evaluate integer-only USD/IDR rate shocks (15,000–20,000 IDR) and redemption waves against mixed reserves. Verify automatic CIRCUIT_BREAKER_OPEN below 10,000 bps and decoupled BI-FAST / QRIS rails.",
      "Preview and export deterministic SHA-256 cross-language test vectors and reference verification pseudocode for Rust, Go, Python, and Kotlin implementers.",
      "Inject truncated tail bytes, mid-flight crashes, or out-of-order replay sequences into the append-only SHA-256 WAL and verify 0n balance drift and intact TAINTED_EXCHANGE state.",
      "Fold finalized multi-epoch CB and NCB histories into a compact checkpoint root while rejecting omitted taint transitions or even 1n micro-PI supply drift.",
      "Compare two normalized LF, lexicographically sorted build hash trees side by side, detect any mismatched artifact digest, and export op-release/8.0.",
    ],
  },
  ID: {
    bannerTitle: "EXECUTION_MODE: SIMULATION / SANDBOX · AI_DIRECT_SIGNING: false",
    bannerDisclaimer:
      "Hanya simulasi ilustratif. Kode ini tidak memaksa bursa eksternal atau bank sentral mengakui PEG_USD_MICRO. Amplop pembayaran fiat diblokir jika cakupan cadangan di bawah 10.000 bps (100,00%).",
    auditorBanner:
      "Mode baca-saja AUDITOR aktif. Seluruh kontrol pengubah status dinonaktifkan pada antarmuka maupun event handler.",
    brandSubtitle: "Substrat SDCS-Ω · V8.0",
    roleOperator: "Operator",
    roleAuditor: "Auditor",
    resetSandbox: "Atur Ulang",
    rollbackSnapshot: "Ekspor JSON Rollback",
    migratedNotice: "Dimigrasikan ke v8",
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
      "13. Mesh Federasi",
      "14. Uji Konformansi",
      "15. Router Yurisdiksi",
      "16. Kernel Finalitas BFT",
      "17. Atestor Solvensi ZK",
      "18. Gateway Shadow",
      "19. Netting Atomik",
      "20. Penjaga Siklus Arbitrase",
      "21. Pengemas Audit",
      "22. Property Fuzzer",
      "23. Stres FX & Cadangan",
      "24. Vektor Poliglot",
      "25. WAL Pemulihan Crash",
      "26. Kompaktor Epoch",
      "27. Manifes Reprodusibel",
    ],
    navTitleV1: "Lapisan Inti (V1.0)",
    navTitleV2: "Rangkaian Verifikasi (V2.0)",
    navTitleV3: "Pilot & Arsip (V3.0)",
    navTitleV4: "Federasi & Routing (V4.0)",
    navTitleV5: "Finalitas & Migrasi (V5.0)",
    navTitleV6: "Atomisitas & Audit (V6.0)",
    navTitleV7: "Fuzz, Stres & Spek (V7.0)",
    navTitleV8: "Pemulihan & Rilis (V8.0)",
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
      "Mesh Netting Federasi",
      "Uji Konformansi Universal (op-conformance/4.0)",
      "Router Penyelesaian Multi-Yurisdiksi",
      "Kernel Finalitas BFT (N = 5, f = 1)",
      "Atestor Solvensi Merkle-Sum (op-solvency/5.0)",
      "Gateway Migrasi Shadow",
      "Meja Netting Atomik Lintas Epoch",
      "Penjaga Siklus Anti-Arbitrase",
      "Pengemas Audit Regulasi Portabel (op-audit-pack/6.0)",
      "Property-Based Fuzzer Deterministik",
      "Meja Stres FX & Likuiditas Cadangan",
      "Pengekspor Vektor Uji Poliglot (op-vectors/7.0)",
      "Simulator WAL Pemulihan Crash",
      "Kompaktor Checkpoint Epoch Historis",
      "Manifes Build Reprodusibel (op-release/8.0)",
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
      "Netting multilateral BigInt antar venue merchant, kustodian, dan bursa eksternal dengan konservasi 0n, propagasi taint permanen, dan deteksi fork.",
      "Jalankan matriks uji konformansi 7 vektor op-conformance/4.0 bebas tanda tangan dan aktifkan mutasi penjaga untuk membuktikan kegagalan NON_CONFORMANT seketika.",
      "Kirim batch kliring terverifikasi ke amplop terpisah ISO 20022 (pacs.008, camt.053, camt.054), webhook provenans, BI-FAST, dan QRIS dengan penegakan ERR_JURISDICTION_RAIL_MIX.",
      "Simulasikan gangguan validator N = 5, f = 1, pemulihan partisi, injeksi equivocation, dan persistensi taint lintas view. Finalitas berhenti jika atestasi jujur < 4.",
      "Bangun pohon liabilitas Merkle-sum BigInt anonim terhadap cadangan terverifikasi, uji penolakan daun negatif (-1n μPI), dan ekspor komitmen op-solvency/5.0.",
      "Putar ulang batch deposit, transfer, dan checkout lama dalam mode bayangan baca-saja tanpa mengubah data sumber serta periksa perbedaan paritas USD dan IDR.",
      "Jalankan batch netting atomik 2PC (PREPARE → COMMIT | ABORT). Suntik penurunan cadangan 9.999 bps, kekurangan kuorum, atau kegagalan silsilah untuk membuktikan delta saldo tepat 0n saat ABORT.",
      "Pindai graf transfer multi-hop untuk mendeteksi siklus wash CB ↔ NCB, jembatan bursa eksternal, dan pengurutan ulang timestamp dengan aritmatika spread BigInt.",
      "Kemas artefak V1.0–V6.0 di bawah satu root manifes SHA-256 kanonis dengan pemisahan ketat aset digital vs. rel IDR domestik (BI-FAST / QRIS) dan uji manipulasi 1 karakter.",
      "Jalankan jejak acak ber-seed SplitMix64 BigInt lintas kliring internal, bursa eksternal, split, pencampuran debu NCB, dan kekurangan kuorum. Periksa contoh balik minimal saat gangguan disuntikkan.",
      "Evaluasi guncangan kurs USD/IDR integer (15.000–20.000 IDR) dan gelombang penebusan terhadap cadangan campuran. Pastikan CIRCUIT_BREAKER_OPEN aktif di bawah 10.000 bps dengan pemisahan rel BI-FAST / QRIS.",
      "Pratinjau dan ekspor vektor uji lintas bahasa SHA-256 deterministik serta pseudocode verifikasi referensi untuk implementer Rust, Go, Python, dan Kotlin.",
      "Suntik byte ekor terpotong, crash di tengah batch, atau urutan putar ulang acak ke WAL SHA-256 append-only dan pastikan drift saldo 0n serta status TAINTED_EXCHANGE tetap utuh.",
      "Lipat riwayat CB dan NCB multi-epoch terfinalisasi menjadi satu root checkpoint ringkas sembari menolak transisi taint yang hilang atau selisih pasokan 1n μPI.",
      "Bandingkan dua pohon hash build ber-LF terurut leksikografis secara berdampingan, deteksi perbedaan digest artefak, dan ekspor manifes op-release/8.0.",
    ],
  },
};
