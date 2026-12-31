/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V12.0 Deterministic Open-Spec Portal Compiler (op-spec-portal/12.0).
 * Compiles bilingual (EN / ID) schema indices, invariant matrices, and
 * integration checklists directly from live canonical constants so documentation
 * never drifts from enforced protocol rules.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  DEFAULT_USD_IDR_RATE,
  EXECUTION_MODE,
  MICRO_SCALE,
  MIN_RESERVE_BPS,
  PEG_USD_MICRO,
  sha256Hex,
} from "../../shared/src/index.ts";

export const SPEC_PORTAL_SCHEMA = "op-spec-portal/12.0" as const;

export interface SchemaIndexEntry {
  readonly version: string;
  readonly schemaId: string;
  readonly filePath: string;
  readonly titleEn: string;
  readonly titleId: string;
  readonly summaryEn: string;
  readonly summaryId: string;
}

export interface InvariantMatrixEntry {
  readonly invariantId: string;
  readonly domain: string;
  readonly errorCode: string;
  readonly ruleEn: string;
  readonly ruleId: string;
  readonly enforcedSince: string;
}

export interface IntegrationChecklistItem {
  readonly stepId: string;
  readonly titleEn: string;
  readonly titleId: string;
  readonly verificationCommand: string;
}

export interface SpecPortalSnapshotV12 {
  readonly schema: typeof SPEC_PORTAL_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly canonicalConstants: {
    readonly microScale: string;
    readonly pegUsdMicro: string;
    readonly defaultUsdIdrRate: string;
    readonly minReserveBps: string;
    readonly aiDirectSigning: false;
    readonly executionMode: typeof EXECUTION_MODE;
  };
  readonly schemaCount: number;
  readonly schemas: ReadonlyArray<SchemaIndexEntry>;
  readonly invariants: ReadonlyArray<InvariantMatrixEntry>;
  readonly checklist: ReadonlyArray<IntegrationChecklistItem>;
  readonly domesticRailsDecoupled: ReadonlyArray<"BI-FAST" | "QRIS">;
  readonly contentDigestSha256: string;
}

export const SCHEMA_CATALOG_V12: ReadonlyArray<SchemaIndexEntry> = [
  {
    version: "V1.0",
    schemaId: "op-envelope/1.0",
    filePath: "schemas/op-envelope-1.0.schema.json",
    titleEn: "Canonical Clearing Envelope",
    titleId: "Amplop Kliring Kanonik",
    summaryEn: "Hybrid PQ attestation envelope binding ZK-MLN root, diode state, BigInt peg, and 3-of-5 human/hardware quorum.",
    summaryId: "Amplop atestasi PQ hibrida yang mengikat akar ZK-MLN, status dioda, nilai BigInt, dan kuorum manusia/perangkat keras 3-dari-5.",
  },
  {
    version: "V2.0",
    schemaId: "op-readiness/2.0",
    filePath: "schemas/op-readiness-2.0.schema.json",
    titleEn: "Audit Readiness Gate Report",
    titleId: "Laporan Gerbang Kesiapan Audit",
    summaryEn: "Six-check pre-publication gate verifying zero float math, schema compliance, secret scan, and quorum policy.",
    summaryId: "Gerbang pra-publikasi enam pemeriksaan untuk nol matematika float, kepatuhan skema, pemindaian rahasia, dan kebijakan kuorum.",
  },
  {
    version: "V3.0",
    schemaId: "op-proof-bundle/3.0",
    filePath: "schemas/op-proof-bundle-3.0.schema.json",
    titleEn: "Hash-Chained Proof Archive",
    titleId: "Arsip Bukti Berantai Hash",
    summaryEn: "Append-only offline archive chaining merchant pilot receipts, cold ceremony transcripts, and envelopes.",
    summaryId: "Arsip luring append-only yang merangkai tanda terima pilot pedagang, transkrip seremoni dingin, dan amplop.",
  },
  {
    version: "V4.0",
    schemaId: "op-conformance/4.0",
    filePath: "schemas/op-conformance-4.0.schema.json",
    titleEn: "Universal Conformance Suite",
    titleId: "Suite Kesesuaian Universal",
    summaryEn: "Seven-vector interoperability suite validating venues against diode irreversibility, dust taint, and BigInt precision.",
    summaryId: "Suite interoperabilitas tujuh vektor yang memvalidasi venue terhadap ireversibilitas dioda, taint debu, dan presisi BigInt.",
  },
  {
    version: "V5.0",
    schemaId: "op-solvency/5.0",
    filePath: "schemas/op-solvency-5.0.schema.json",
    titleEn: "ZK-Solvency Commitment",
    titleId: "Komitmen Solvensi ZK",
    summaryEn: "Anonymized Merkle-sum liability proof comparing verified reserves against circulating CB liabilities.",
    summaryId: "Bukti kewajiban Merkle-sum anonim yang membandingkan cadangan terverifikasi dengan kewajiban CB beredar.",
  },
  {
    version: "V6.0",
    schemaId: "op-audit-pack/6.0",
    filePath: "schemas/op-audit-pack-6.0.schema.json",
    titleEn: "Portable Regulatory Audit Pack",
    titleId: "Paket Audit Regulasi Portabel",
    summaryEn: "Self-contained manifest linking V1.0–V6.0 digests with strict USD / IDR (BI-FAST, QRIS) rail separation.",
    summaryId: "Manifes mandiri yang menautkan digest V1.0–V6.0 dengan pemisahan ketat jalur USD / IDR (BI-FAST, QRIS).",
  },
  {
    version: "V7.0",
    schemaId: "op-vectors/7.0",
    filePath: "schemas/op-vectors-7.0.schema.json",
    titleEn: "Polyglot Verifier Test Vectors",
    titleId: "Vektor Uji Verifier Poliglot",
    summaryEn: "Deterministic fixture pack and pseudocode specs for Rust, Go, Python, and Kotlin external verifiers.",
    summaryId: "Paket fixture deterministik dan spesifikasi pseudokode untuk verifier eksternal Rust, Go, Python, dan Kotlin.",
  },
  {
    version: "V8.0",
    schemaId: "op-release/8.0",
    filePath: "schemas/op-release-8.0.schema.json",
    titleEn: "Reproducible Build Manifest",
    titleId: "Manifes Build Reprodusibel",
    summaryEn: "LF-normalized lexicographical SHA-256 build tree attesting exact monorepo artifact reproducibility.",
    summaryId: "Pohon build SHA-256 leksikografis ternormalisasi LF yang mengatestasi reprodusibilitas artefak monorepo.",
  },
  {
    version: "V9.0",
    schemaId: "op-incident/9.0",
    filePath: "schemas/op-incident-9.0.schema.json",
    titleEn: "Self-Healing Incident Report",
    titleId: "Laporan Insiden Pemulihan Mandiri",
    summaryEn: "Automated quarantine diagnostics and verifiable remediation runbooks requiring 3-of-5 human unlock.",
    summaryId: "Diagnostik karantina otomatis dan panduan remediasi terverifikasi yang membutuhkan pembukaan kunci manusia 3-dari-5.",
  },
  {
    version: "V10.0",
    schemaId: "op-live-feed/10.0",
    filePath: "schemas/op-live-feed-10.0.schema.json",
    titleEn: "Read-Only Live Public Feed Snapshot",
    titleId: "Snapshot Feed Publik Langsung Read-Only",
    summaryEn: "Strict provenance-labeled market spot and FX feed snapshot with honest UNAVAILABLE error reporting offline.",
    summaryId: "Snapshot feed harga spot dan kurs FX berlabel asal ketat dengan pelaporan UNAVAILABLE jujur saat luring.",
  },
  {
    version: "V11.0",
    schemaId: "op-ecosystem/11.0",
    filePath: "schemas/op-ecosystem-11.0.schema.json",
    titleEn: "Ecosystem Adoption Registry",
    titleId: "Registri Adopsi Ekosistem",
    summaryEn: "Hash-chained registry of community Dual Value System adapter profiles scored by op-conformance/4.0.",
    summaryId: "Registri berantai hash untuk profil adaptor Sistem Nilai Ganda komunitas yang dinilai oleh op-conformance/4.0.",
  },
  {
    version: "V12.0",
    schemaId: "op-passport/12.0",
    filePath: "schemas/op-passport-12.0.schema.json",
    titleEn: "Cross-Project Conformance Passport",
    titleId: "Paspor Kesesuaian Lintas Proyek",
    summaryEn: "Offline passport binding adapter profile, conformance digest, compatibility score, epoch window, and 3-of-5 human reviewers.",
    summaryId: "Paspor luring yang mengikat profil adaptor, digest kesesuaian, skor kompatibilitas, jendela epoch, dan 3-dari-5 peninjau manusia.",
  },
];

export const INVARIANT_MATRIX_V12: ReadonlyArray<InvariantMatrixEntry> = [
  {
    invariantId: "INV-01",
    domain: "Signing Guardrail",
    errorCode: "ERR_PASSPORT_AI_SIGNING_FORBIDDEN",
    ruleEn: "AI_DIRECT_SIGNING is hardcoded to false across all packages, passports, catalogs, and UI exports.",
    ruleId: "AI_DIRECT_SIGNING dikunci false di seluruh paket, paspor, katalog, dan ekspor UI.",
    enforcedSince: "V1.0",
  },
  {
    invariantId: "INV-02",
    domain: "Integer Monetary Math",
    errorCode: "ERR_FLOAT_MATH_FORBIDDEN",
    ruleEn: `All monetary math uses BigInt scaled by MICRO_SCALE=${MICRO_SCALE.toString(10)}n with PEG_USD_MICRO=${PEG_USD_MICRO.toString(10)}n (1n uPI = 314,159n uUSD).`,
    ruleId: `Seluruh matematika moneter memakai BigInt berskala MICRO_SCALE=${MICRO_SCALE.toString(10)}n dengan PEG_USD_MICRO=${PEG_USD_MICRO.toString(10)}n (1n uPI = 314.159n uUSD).`,
    enforcedSince: "V1.0",
  },
  {
    invariantId: "INV-03",
    domain: "Parity Diode One-Way Taint",
    errorCode: "ERR_DIODE_IRREVERSIBLE_PROMOTION",
    ruleEn: "Any exchange hop or mixed batch containing >= 1n uPI NCB latches irreversibly to NCB; NCB/mPI -> CB/sPI is always rejected.",
    ruleId: "Setiap hop bursa atau batch campuran berisi >= 1n uPI NCB terkunci permanen ke NCB; NCB/mPI -> CB/sPI selalu ditolak.",
    enforcedSince: "V1.0",
  },
  {
    invariantId: "INV-04",
    domain: "Proof-of-Reserve Circuit Breaker",
    errorCode: "ERR_CATALOG_CIRCUIT_BREAKER_OPEN",
    ruleEn: `Verified reserve coverage below MIN_RESERVE_BPS=${MIN_RESERVE_BPS.toString(10)}n (100.00%) halts USD and IDR (BI-FAST/QRIS) payout quotes immediately.`,
    ruleId: `Cakupan cadangan terverifikasi di bawah MIN_RESERVE_BPS=${MIN_RESERVE_BPS.toString(10)}n (100,00%) segera menghentikan kuotasi pembayaran USD dan IDR (BI-FAST/QRIS).`,
    enforcedSince: "V1.0",
  },
  {
    invariantId: "INV-05",
    domain: "Passport Epoch & Quorum",
    errorCode: "ERR_PASSPORT_QUORUM_SHORTFALL / ERR_PASSPORT_EXPIRED",
    ruleEn: "op-passport/12.0 requires >= 3 of 5 verified human/hardware reviewer approvals and currentEpoch within [validFromEpoch, validUntilEpoch].",
    ruleId: "op-passport/12.0 mewajibkan >= 3 dari 5 persetujuan peninjau manusia/perangkat keras dan currentEpoch dalam [validFromEpoch, validUntilEpoch].",
    enforcedSince: "V12.0",
  },
  {
    invariantId: "INV-06",
    domain: "Honest Source Provenance",
    errorCode: "UNAVAILABLE",
    ruleEn: `Public market feeds use LIVE_PUBLIC_API or report UNAVAILABLE honestly offline; FX falls back transparently to ${DEFAULT_USD_IDR_RATE.toString(10)} IDR (FALLBACK_DEFAULT_RATE).`,
    ruleId: `Feed pasar publik memakai LIVE_PUBLIC_API atau melapor UNAVAILABLE secara jujur saat luring; kurs FX turun transparan ke ${DEFAULT_USD_IDR_RATE.toString(10)} IDR (FALLBACK_DEFAULT_RATE).`,
    enforcedSince: "V10.0",
  },
];

export const INTEGRATION_CHECKLIST_V12: ReadonlyArray<IntegrationChecklistItem> = [
  {
    stepId: "CHK-01",
    titleEn: "Run strict TypeScript check and V1.0–V12.0 invariant tests",
    titleId: "Jalankan pemeriksaan TypeScript ketat dan uji invarian V1.0–V12.0",
    verificationCommand: "pnpm run typecheck && pnpm run test",
  },
  {
    stepId: "CHK-02",
    titleEn: "Validate Draft 2020-12 schemas and zero-float readiness gate",
    titleId: "Validasi skema Draft 2020-12 dan gerbang kesiapan nol-float",
    verificationCommand: "pnpm run validate:schema && pnpm run gate:check",
  },
  {
    stepId: "CHK-03",
    titleEn: "Verify ecosystem adapters and op-ecosystem/11.0 hash-chained registry",
    titleId: "Verifikasi adaptor ekosistem dan registri berantai hash op-ecosystem/11.0",
    verificationCommand: "pnpm run ecosystem:bridge -- --profile=pidualtx && pnpm run adoption:audit",
  },
  {
    stepId: "CHK-04",
    titleEn: "Verify V12.0 Conformance Passports (expiry, quorum, tamper, AI guard)",
    titleId: "Verifikasi Paspor Kesesuaian V12.0 (kedaluwarsa, kuorum, tamper, penjaga AI)",
    verificationCommand: "pnpm run passport:verify",
  },
  {
    stepId: "CHK-05",
    titleEn: "Verify V12.0 Dual-Value Merchant Catalog & 9,999 bps circuit breaker",
    titleId: "Verifikasi Katalog Pedagang Nilai Ganda V12.0 & pemutus arus 9.999 bps",
    verificationCommand: "pnpm run catalog:check",
  },
  {
    stepId: "CHK-06",
    titleEn: "Build unified V12.0 web command center (39 interactive views)",
    titleId: "Bangun pusat komando web terpadu V12.0 (39 tampilan interaktif)",
    verificationCommand: "pnpm run web:build",
  },
];

export function compileSpecPortalSnapshot(): SpecPortalSnapshotV12 {
  const body = {
    schema: SPEC_PORTAL_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    canonicalConstants: {
      microScale: MICRO_SCALE.toString(10),
      pegUsdMicro: PEG_USD_MICRO.toString(10),
      defaultUsdIdrRate: DEFAULT_USD_IDR_RATE.toString(10),
      minReserveBps: MIN_RESERVE_BPS.toString(10),
      aiDirectSigning: AI_DIRECT_SIGNING,
      executionMode: EXECUTION_MODE,
    },
    schemaCount: SCHEMA_CATALOG_V12.length,
    schemas: SCHEMA_CATALOG_V12,
    invariants: INVARIANT_MATRIX_V12,
    checklist: INTEGRATION_CHECKLIST_V12,
    domesticRailsDecoupled: ["BI-FAST", "QRIS"] as const,
  };
  const contentDigestSha256 = sha256Hex(canonicalJsonStringify(body));
  return { ...body, contentDigestSha256 };
}

export function formatChecklistMarkdown(language: "EN" | "ID"): string {
  const header =
    language === "EN"
      ? `# ORION-PARITY V12.0 Integration Checklist\n\n> EXECUTION_MODE = "${EXECUTION_MODE}" | AI_DIRECT_SIGNING = false | PEG_USD_MICRO = ${PEG_USD_MICRO.toString(10)}n\n`
      : `# Daftar Periksa Integrasi ORION-PARITY V12.0\n\n> EXECUTION_MODE = "${EXECUTION_MODE}" | AI_DIRECT_SIGNING = false | PEG_USD_MICRO = ${PEG_USD_MICRO.toString(10)}n\n`;
  const lines = INTEGRATION_CHECKLIST_V12.map(
    (item) =>
      `- [ ] **${item.stepId}** — ${language === "EN" ? item.titleEn : item.titleId}\n  \`${item.verificationCommand}\``
  );
  return `${header}\n${lines.join("\n")}\n`;
}
