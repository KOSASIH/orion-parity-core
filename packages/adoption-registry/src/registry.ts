/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V11.0 Local-First Append-Only Ecosystem Adoption Registry (op-ecosystem/11.0).
 * Tracks registered community Dual Value System adapter profiles with SHA-256
 * conformance digests (op-conformance/4.0) and hash-chained history.
 * Never fabricates live user counts, TVL, or unverified external adoption claims.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  sha256Hex,
} from "../../shared/src/index.ts";
import {
  runConformanceSuite,
  type VenueConformanceProfile,
} from "../../conformance-suite/src/index.ts";
import type { BridgeProfile } from "../../ecosystem-bridge/src/index.ts";
import { evaluateAdoptionChecklist } from "../../adoption-kit/src/index.ts";

export const ECOSYSTEM_SCHEMA = "op-ecosystem/11.0" as const;

export type AdoptionVerificationStatus =
  | "SANDBOX_VERIFIED"
  | "USER_IMPORTED"
  | "UNVERIFIED";

export interface AdoptionProfileEntryBody {
  readonly seqId: number;
  readonly slug: string;
  readonly displayName: string;
  readonly adapterProfile: BridgeProfile;
  readonly conformanceVenue: VenueConformanceProfile;
  readonly conformanceDigestSha256: string;
  readonly compatibilityScorePercent: string;
  readonly lastVerifiedAtIso: string;
  readonly status: AdoptionVerificationStatus;
  readonly prevEntrySha256: string;
  readonly aiDirectSigning: false;
}

export interface AdoptionProfileEntry extends AdoptionProfileEntryBody {
  readonly entrySha256: string;
}

export interface EcosystemBundleV11 {
  readonly schema: typeof ECOSYSTEM_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly generatedAtIso: string;
  readonly profileCount: number;
  readonly sandboxVerifiedCount: number;
  readonly chainIntegrityValid: boolean;
  readonly compatibilityScorePercent: string;
  readonly domesticRailsDecoupled: ReadonlyArray<"BI-FAST" | "QRIS">;
  readonly profiles: ReadonlyArray<AdoptionProfileEntry>;
  readonly contentDigestSha256: string;
}

const GENESIS_HASH = "0".repeat(64);

export function appendAdoptionProfile(
  registry: ReadonlyArray<AdoptionProfileEntry>,
  input: {
    readonly slug: string;
    readonly displayName: string;
    readonly adapterProfile: BridgeProfile;
    readonly conformanceVenue: VenueConformanceProfile;
    readonly status?: AdoptionVerificationStatus;
    readonly verifiedAtIso?: string;
  }
): ReadonlyArray<AdoptionProfileEntry> {
  const prev = registry[registry.length - 1];
  const seqId = prev ? prev.seqId + 1 : 1;
  const prevEntrySha256 = prev ? prev.entrySha256 : GENESIS_HASH;
  const report = runConformanceSuite(input.conformanceVenue);
  const checklist = evaluateAdoptionChecklist(input.conformanceVenue);
  const status: AdoptionVerificationStatus =
    input.status ??
    (report.overallStatus === "CONFORMANT" ? "SANDBOX_VERIFIED" : "UNVERIFIED");

  const body: AdoptionProfileEntryBody = {
    seqId,
    slug: input.slug.trim().toLowerCase().replace(/[^a-z0-9-_]/g, "-"),
    displayName: input.displayName.trim(),
    adapterProfile: input.adapterProfile,
    conformanceVenue: input.conformanceVenue,
    conformanceDigestSha256: report.contentDigestSha256,
    compatibilityScorePercent: checklist.scorePercent,
    lastVerifiedAtIso: input.verifiedAtIso ?? "2026-12-31T04:16:00.000Z",
    status,
    prevEntrySha256,
    aiDirectSigning: AI_DIRECT_SIGNING,
  };

  const entrySha256 = sha256Hex(canonicalJsonStringify(body));
  return [...registry, { ...body, entrySha256 }];
}

export function createDefaultAdoptionRegistry(
  verifiedAtIso = "2026-12-31T04:16:00.000Z"
): ReadonlyArray<AdoptionProfileEntry> {
  let reg: ReadonlyArray<AdoptionProfileEntry> = [];
  reg = appendAdoptionProfile(reg, {
    slug: "pidualtx-adapter",
    displayName: "PiDualTx Adapter Profile",
    adapterProfile: "pidualtx",
    conformanceVenue: "WALLET_PROVIDER_SDK",
    status: "SANDBOX_VERIFIED",
    verifiedAtIso,
  });
  reg = appendAdoptionProfile(reg, {
    slug: "aether-pi-ap-osdc",
    displayName: "AETHER-PI (AP-OSDC) Profile",
    adapterProfile: "aether-pi",
    conformanceVenue: "EXCHANGE_DEPOSIT_GATEWAY",
    status: "SANDBOX_VERIFIED",
    verifiedAtIso,
  });
  reg = appendAdoptionProfile(reg, {
    slug: "pi-stable-revoluter-core",
    displayName: "pi-stable-revoluter-core Profile",
    adapterProfile: "stable-revoluter",
    conformanceVenue: "CUSTODIAN_VAULT_ADAPTER",
    status: "SANDBOX_VERIFIED",
    verifiedAtIso,
  });
  reg = appendAdoptionProfile(reg, {
    slug: "community-custom-dapp",
    displayName: "Generic Community DApp Profile",
    adapterProfile: "custom",
    conformanceVenue: "DOMESTIC_RAIL_SIMULATOR",
    status: "SANDBOX_VERIFIED",
    verifiedAtIso,
  });
  return reg;
}

export function verifyAdoptionRegistryChain(
  registry: ReadonlyArray<AdoptionProfileEntry>
): boolean {
  let expectedPrev = GENESIS_HASH;
  for (let i = 0; i < registry.length; i += 1) {
    const entry = registry[i];
    if (!entry) return false;
    if (entry.aiDirectSigning !== false) return false;
    if (entry.prevEntrySha256 !== expectedPrev) return false;
    const { entrySha256, ...body } = entry;
    const recomputed = sha256Hex(canonicalJsonStringify(body));
    if (recomputed !== entrySha256) return false;
    expectedPrev = entrySha256;
  }
  return true;
}

export function buildEcosystemBundleV11(
  registry: ReadonlyArray<AdoptionProfileEntry>,
  generatedAtIso = "2026-12-31T04:16:00.000Z"
): EcosystemBundleV11 {
  const chainIntegrityValid = verifyAdoptionRegistryChain(registry);
  const sandboxVerifiedCount = registry.filter(
    (p) => p.status === "SANDBOX_VERIFIED"
  ).length;
  const totalScore = registry.reduce(
    (acc, p) => acc + BigInt(p.compatibilityScorePercent),
    0n
  );
  const avgScore =
    registry.length > 0 ? totalScore / BigInt(registry.length) : 0n;

  const body = {
    schema: ECOSYSTEM_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    generatedAtIso,
    profileCount: registry.length,
    sandboxVerifiedCount,
    chainIntegrityValid,
    compatibilityScorePercent: avgScore.toString(10),
    domesticRailsDecoupled: ["BI-FAST", "QRIS"] as const,
    profiles: registry,
  };

  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}

export function verifyEcosystemBundleV11(bundle: EcosystemBundleV11): boolean {
  if (bundle.schema !== ECOSYSTEM_SCHEMA) return false;
  if (bundle.mode !== EXECUTION_MODE) return false;
  if (bundle.aiDirectSigning !== false) return false;
  if (!verifyAdoptionRegistryChain(bundle.profiles)) return false;
  const { contentDigestSha256, ...body } = bundle;
  return sha256Hex(canonicalJsonStringify(body)) === contentDigestSha256;
}
