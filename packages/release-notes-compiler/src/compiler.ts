/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V19.0 Deterministic Bilingual Release Notes Compiler (EN / ID).
 * Compiles byte-identical Markdown release notes strictly from verified
 * repository facts (schema manifests, examples/ fixture list, SHA-256
 * op-capsule/14.0 digest, and locked constants) with zero fabricated stats.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  DEFAULT_USD_IDR_RATE,
  EXECUTION_MODE,
  type LanguageCode,
  MICRO_SCALE,
  MIN_RESERVE_BPS,
  PEG_USD_MICRO,
  sha256Hex,
} from "../../shared/src/index.ts";

export interface ReleaseNotesInput {
  readonly version: string;
  readonly schemaBlobs: ReadonlyArray<{ readonly path: string; readonly sha256: string }>;
  readonly fixtureFiles: ReadonlyArray<string>;
}

export interface CompiledReleaseNotes {
  readonly version: string;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly language: LanguageCode;
  readonly schemaCount: number;
  readonly fixtureCount: number;
  readonly capsuleDigestSha256: string;
  readonly markdown: string;
  readonly contentDigestSha256: string;
}

export function computeCapsuleDigestForRelease(
  schemaBlobs: ReadonlyArray<{ readonly path: string; readonly sha256: string }>
): string {
  const sortedBlobs = [...schemaBlobs].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0
  );
  return sha256Hex(
    canonicalJsonStringify({
      schema: "op-capsule/14.0",
      mode: EXECUTION_MODE,
      aiDirectSigning: AI_DIRECT_SIGNING,
      blobs: sortedBlobs,
    })
  );
}

export function compileReleaseNotes(
  input: ReleaseNotesInput,
  language: LanguageCode = "EN"
): CompiledReleaseNotes {
  const sortedBlobs = [...input.schemaBlobs].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0
  );
  const sortedFixtures = [...input.fixtureFiles].sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0
  );
  const capsuleDigestSha256 = computeCapsuleDigestForRelease(sortedBlobs);

  const lines: string[] =
    language === "EN"
      ? [
          `# ORION-PARITY Core — Release ${input.version}`,
          "",
          `> **EXECUTION_MODE:** \`${EXECUTION_MODE}\` | **AI_DIRECT_SIGNING:** \`${String(AI_DIRECT_SIGNING)}\``,
          "",
          "## Verified Guardrails & Constants",
          `- \`MICRO_SCALE\`: \`${MICRO_SCALE.toString(10)}\` (integer BigInt micro-units only)`,
          `- \`PEG_USD_MICRO\`: \`${PEG_USD_MICRO.toString(10)}\` (US$314,159.000000 reference peg)`,
          `- \`DEFAULT_USD_IDR_RATE\`: \`${DEFAULT_USD_IDR_RATE.toString(10)}\` (\`FALLBACK_DEFAULT_RATE\`)`,
          `- \`MIN_RESERVE_BPS\`: \`${MIN_RESERVE_BPS.toString(10)}\` (100.00% reserve circuit breaker)`,
          "- Domestic fiat rails decoupled: `BI-FAST`, `QRIS`",
          "",
          "## Verified Repository Inventory",
          `- Active JSON Schemas (Draft 2020-12): **${String(sortedBlobs.length)}**`,
          `- Contributor Bridge Fixtures (\`examples/\`): **${String(sortedFixtures.length)}**`,
          `- Deterministic \`op-capsule/14.0\` Digest SHA-256: \`${capsuleDigestSha256}\``,
          "",
          "### Schemas",
          ...sortedBlobs.map((b) => `- \`${b.path}\` — \`${b.sha256.slice(0, 16)}...\``),
          "",
          "### Example Fixtures",
          ...sortedFixtures.map((f) => `- \`examples/${f}\``),
          "",
          "## Non-Claims",
          "- Simulation and verification substrate only. No live exchange partnerships, TVL figures, or real-world user counts are claimed.",
          "- No private keys, seed phrases, or automated AI signing capabilities are included.",
        ]
      : [
          `# ORION-PARITY Core — Rilis ${input.version}`,
          "",
          `> **EXECUTION_MODE:** \`${EXECUTION_MODE}\` | **AI_DIRECT_SIGNING:** \`${String(AI_DIRECT_SIGNING)}\``,
          "",
          "## Penjaga & Konstanta Terverifikasi",
          `- \`MICRO_SCALE\`: \`${MICRO_SCALE.toString(10)}\` (hanya integer BigInt mikro-unit)`,
          `- \`PEG_USD_MICRO\`: \`${PEG_USD_MICRO.toString(10)}\` (patokan referensi US$314.159,000000)`,
          `- \`DEFAULT_USD_IDR_RATE\`: \`${DEFAULT_USD_IDR_RATE.toString(10)}\` (\`FALLBACK_DEFAULT_RATE\`)`,
          `- \`MIN_RESERVE_BPS\`: \`${MIN_RESERVE_BPS.toString(10)}\` (pemutus sirkuit cadangan 100,00%)`,
          "- Rel fiat domestik terpisah: `BI-FAST`, `QRIS`",
          "",
          "## Inventaris Repositori Terverifikasi",
          `- Skema JSON Aktif (Draft 2020-12): **${String(sortedBlobs.length)}**`,
          `- Fixture Jembatan Kontributor (\`examples/\`): **${String(sortedFixtures.length)}**`,
          `- Digest SHA-256 \`op-capsule/14.0\` Deterministik: \`${capsuleDigestSha256}\``,
          "",
          "### Skema",
          ...sortedBlobs.map((b) => `- \`${b.path}\` — \`${b.sha256.slice(0, 16)}...\``),
          "",
          "### Fixture Contoh",
          ...sortedFixtures.map((f) => `- \`examples/${f}\``),
          "",
          "## Batasan & Non-Klaim",
          "- Hanya substrat simulasi dan verifikasi. Tidak ada klaim kemitraan bursa langsung, angka TVL, atau jumlah pengguna nyata.",
          "- Tidak menyertakan kunci privat, frasa benih, atau kemampuan penandatanganan AI otomatis.",
        ];

  const markdown = lines.join("\n") + "\n";
  return {
    version: input.version,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    language,
    schemaCount: sortedBlobs.length,
    fixtureCount: sortedFixtures.length,
    capsuleDigestSha256,
    markdown,
    contentDigestSha256: sha256Hex(markdown),
  };
}
