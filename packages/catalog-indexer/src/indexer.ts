/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V20.0 Deterministic Public Catalog Indexer (op-index/20.0).
 * Enumerates actual workspace packages, Draft 2020-12 JSON schemas, and
 * examples/bridge-*.json fixtures in canonical lexicographical order with
 * zero fabricated metrics, TVL figures, or timestamps.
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

export const OP_INDEX_SCHEMA = "op-index/20.0" as const;

export interface IndexedPackageInput {
  readonly dirName: string;
  readonly rawManifestJson: string;
}

export interface IndexedFileInput {
  readonly fileName: string;
  readonly path: string;
  readonly rawContent: string;
}

export interface IndexedPackageEntry {
  readonly dirName: string;
  readonly name: string;
  readonly version: string;
  readonly manifestSha256: string;
}

export interface IndexedFileEntry {
  readonly fileName: string;
  readonly path: string;
  readonly sha256: string;
}

export interface CanonicalCatalogIndexV20 {
  readonly schema: typeof OP_INDEX_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly constants: {
    readonly microScale: string;
    readonly pegUsdMicro: string;
    readonly defaultUsdIdrRate: string;
    readonly minReserveBps: string;
    readonly decoupledRails: ReadonlyArray<string>;
  };
  readonly packageCount: number;
  readonly schemaCount: number;
  readonly fixtureCount: number;
  readonly packages: ReadonlyArray<IndexedPackageEntry>;
  readonly schemas: ReadonlyArray<IndexedFileEntry>;
  readonly fixtures: ReadonlyArray<IndexedFileEntry>;
  readonly capsuleDigestSha256: string;
  readonly contentDigestSha256: string;
}

function cmpAsc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function buildCanonicalCatalogIndex(input: {
  readonly packages: ReadonlyArray<IndexedPackageInput>;
  readonly schemas: ReadonlyArray<IndexedFileInput>;
  readonly fixtures: ReadonlyArray<IndexedFileInput>;
}): CanonicalCatalogIndexV20 {
  const packages: IndexedPackageEntry[] = [...input.packages]
    .sort((a, b) => cmpAsc(a.dirName, b.dirName))
    .map((pkg) => {
      let name = `@orion-parity/${pkg.dirName}`;
      let version = "0.0.0";
      try {
        const parsed = JSON.parse(pkg.rawManifestJson) as Record<string, unknown>;
        if (typeof parsed.name === "string" && parsed.name.trim().length > 0) {
          name = parsed.name.trim();
        }
        if (typeof parsed.version === "string" && parsed.version.trim().length > 0) {
          version = parsed.version.trim();
        }
      } catch {
        // Leave fallback metadata if manifest is unparseable; hash still reflects exact raw bytes.
      }
      return {
        dirName: pkg.dirName,
        name,
        version,
        manifestSha256: sha256Hex(pkg.rawManifestJson),
      };
    });

  const schemas: IndexedFileEntry[] = [...input.schemas]
    .sort((a, b) => cmpAsc(a.path, b.path))
    .map((s) => ({
      fileName: s.fileName,
      path: s.path,
      sha256: sha256Hex(s.rawContent),
    }));

  const fixtures: IndexedFileEntry[] = [...input.fixtures]
    .sort((a, b) => cmpAsc(a.path, b.path))
    .map((f) => ({
      fileName: f.fileName,
      path: f.path,
      sha256: sha256Hex(f.rawContent),
    }));

  const capsuleDigestSha256 = sha256Hex(
    canonicalJsonStringify({
      schema: "op-capsule/14.0",
      mode: EXECUTION_MODE,
      aiDirectSigning: AI_DIRECT_SIGNING,
      blobs: schemas.map((s) => ({ path: s.path, sha256: s.sha256 })),
    })
  );

  const body = {
    schema: OP_INDEX_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    constants: {
      microScale: MICRO_SCALE.toString(10),
      pegUsdMicro: PEG_USD_MICRO.toString(10),
      defaultUsdIdrRate: DEFAULT_USD_IDR_RATE.toString(10),
      minReserveBps: MIN_RESERVE_BPS.toString(10),
      decoupledRails: ["BI-FAST", "QRIS"],
    },
    packageCount: packages.length,
    schemaCount: schemas.length,
    fixtureCount: fixtures.length,
    packages,
    schemas,
    fixtures,
    capsuleDigestSha256,
  };

  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}
