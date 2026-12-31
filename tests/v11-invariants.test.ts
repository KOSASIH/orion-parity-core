/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V11.0 Ecosystem Dual-Value Interoperability Hub invariant tests.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  OrionParityError,
} from "../packages/shared/src/index.ts";
import {
  ERR_DIODE_IRREVERSIBLE_PROMOTION,
} from "../packages/parity-diode/src/index.ts";
import { computeBookTrialBalance } from "../packages/dual-ledger/src/index.ts";
import {
  ERR_BRIDGE_AI_SIGNING_FORBIDDEN,
  getSampleBridgePayload,
  getSamplePromotionAttackPayload,
  translateEcosystemPayload,
} from "../packages/ecosystem-bridge/src/index.ts";
import {
  type AdoptionTargetStack,
  evaluateAdoptionChecklist,
  generateAdoptionSnippet,
} from "../packages/adoption-kit/src/index.ts";
import {
  appendAdoptionProfile,
  buildEcosystemBundleV11,
  createDefaultAdoptionRegistry,
  ECOSYSTEM_SCHEMA,
  verifyAdoptionRegistryChain,
  verifyEcosystemBundleV11,
} from "../packages/adoption-registry/src/index.ts";
import { validateAgainstSchema } from "../scripts/validate-schema.ts";
import {
  createDefaultPersistedStateV1,
  createDefaultPersistedStateV2,
  createDefaultPersistedStateV3,
  createDefaultPersistedStateV4,
  createDefaultPersistedStateV5,
  createDefaultPersistedStateV6,
  createDefaultPersistedStateV7,
  createDefaultPersistedStateV8,
  createDefaultPersistedStateV9,
  createDefaultPersistedStateV10,
  exportV10RollbackSnapshot,
  migrateV1ToV11,
  migrateV2ToV11,
  migrateV3ToV11,
  migrateV4ToV11,
  migrateV5ToV11,
  migrateV6ToV11,
  migrateV7ToV11,
  migrateV8ToV11,
  migrateV9ToV11,
  migrateV10ToV11,
} from "../src/state.ts";

test("V11 guardrails remain locked to SIMULATION / SANDBOX and AI_DIRECT_SIGNING = false", () => {
  assert.equal(EXECUTION_MODE, "SIMULATION / SANDBOX");
  assert.equal(AI_DIRECT_SIGNING, false);
});

test("V11 ecosystem-bridge translates all 4 profiles with balanced isolated CB/NCB books", () => {
  const profiles = [
    "pidualtx",
    "aether-pi",
    "stable-revoluter",
    "custom",
  ] as const;

  for (const profile of profiles) {
    const payload = getSampleBridgePayload(profile);
    const result = translateEcosystemPayload(profile, payload, { epoch: 1 });
    assert.equal(result.mode, "SIMULATION / SANDBOX");
    assert.equal(result.aiDirectSigning, false);
    assert.equal(result.profile, profile);
    assert.equal(result.ok, true);

    const cbTrial = computeBookTrialBalance(result.ledger, "CB");
    const ncbTrial = computeBookTrialBalance(result.ledger, "NCB");
    assert.equal(cbTrial.totalDebitsMicroPi, cbTrial.totalCreditsMicroPi);
    assert.equal(cbTrial.balanced, true);
    assert.equal(ncbTrial.totalDebitsMicroPi, ncbTrial.totalCreditsMicroPi);
    assert.equal(ncbTrial.balanced, true);
    assert.equal(result.envelope.canonicalDigestSha256.length, 64);
  }
});

test("V11 ecosystem-bridge blocks mPI->sPI and Non-Contribution->Contribution promotions", () => {
  const aetherRes = translateEcosystemPayload(
    "aether-pi",
    getSamplePromotionAttackPayload("aether-pi"),
    { epoch: 1 }
  );
  assert.equal(aetherRes.ok, false);
  assert.equal(aetherRes.errorCode, ERR_DIODE_IRREVERSIBLE_PROMOTION);
  assert.equal(aetherRes.finalBatchClass, "NCB");
  assert.equal(aetherRes.finalDiodeState, "TAINTED_EXCHANGE");
  assert.equal(aetherRes.legs[0]?.promotedBlocked, true);

  const dualTxRes = translateEcosystemPayload(
    "pidualtx",
    getSamplePromotionAttackPayload("pidualtx"),
    { epoch: 1 }
  );
  assert.equal(dualTxRes.ok, false);
  assert.equal(dualTxRes.errorCode, ERR_DIODE_IRREVERSIBLE_PROMOTION);
  assert.equal(dualTxRes.finalBatchClass, "NCB");
  assert.equal(dualTxRes.finalDiodeState, "TAINTED_EXCHANGE");
  assert.equal(dualTxRes.legs[0]?.promotedBlocked, true);
});

test("V11 ecosystem-bridge rejects aiDirectSigning: true payloads", () => {
  const poisoned = JSON.stringify({
    aiDirectSigning: true,
    legs: [
      {
        legId: "X-1",
        amountMicroPi: "1000000",
        balanceType: "CB",
        targetBalanceType: "CB",
      },
    ],
  });
  assert.throws(
    () => translateEcosystemPayload("custom", poisoned, { epoch: 1 }),
    (err: unknown) =>
      err instanceof OrionParityError &&
      err.code === ERR_BRIDGE_AI_SIGNING_FORBIDDEN
  );
});

test("V11 ecosystem-bridge latches 100% of mixed batch containing 1n uPI NCB taint to NCB", () => {
  const mixedPayload = JSON.stringify({
    batchId: "CUSTOM-MIX-DUST",
    aiDirectSigning: false,
    legs: [
      {
        legId: "MIX-CB",
        amountMicroPi: "10000000",
        balanceType: "CB",
        hopType: "INTERNAL_MERCHANT",
      },
      {
        legId: "MIX-DUST",
        amountMicroPi: "1",
        balanceType: "NCB",
        hopType: "INTERNAL_MERCHANT",
      },
    ],
  });

  const result = translateEcosystemPayload("custom", mixedPayload, { epoch: 1 });
  assert.equal(result.ok, true);
  assert.equal(result.mixedBatchTaintTriggered, true);
  assert.equal(result.taintedInputMicroPi, "1");
  assert.equal(result.totalAmountMicroPi, "10000001");
  assert.equal(result.finalBatchClass, "NCB");
  assert.equal(result.finalDiodeState, "TAINTED_EXCHANGE");
  assert.equal(result.envelope.provenanceClass, "NCB");
  assert.equal(result.envelope.diodeState, "TAINTED_EXCHANGE");
  for (const leg of result.legs) {
    assert.equal(leg.normalizedBatchClass, "NCB");
  }
  assert.equal(result.legs[0]?.taintedByMix, true);
});

test("V11 adoption-kit snippets forbid float math and aiDirectSigning: true across all stacks", () => {
  const stacks: ReadonlyArray<AdoptionTargetStack> = [
    "typescript-sdk",
    "rest-webhook",
    "soroban-rust",
  ];
  for (const stack of stacks) {
    const snippet = generateAdoptionSnippet(stack);
    assert.equal(snippet.mode, "SIMULATION / SANDBOX");
    assert.equal(snippet.aiDirectSigning, false);
    assert.equal(snippet.code.includes("parseFloat"), false);
    assert.equal(snippet.code.includes("Math.round"), false);
    assert.equal(snippet.code.includes("aiDirectSigning: true"), false);
    assert.equal(snippet.code.includes('"aiDirectSigning": true'), false);
    assert.equal(snippet.code.includes("ai_direct_signing: true"), false);
  }

  const checklist = evaluateAdoptionChecklist("WALLET_PROVIDER_SDK");
  assert.match(checklist.scorePercent, /^(100|[1-9]?[0-9])$/);
  assert.equal(checklist.overallStatus, "CONFORMANT");
});

test("V11 op-ecosystem/11.0 bundle validates against JSON Schema and detects tampering", () => {
  const schemaPath = path.resolve(
    process.cwd(),
    "schemas/op-ecosystem-11.0.schema.json"
  );
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8")) as Record<
    string,
    unknown
  >;

  const base = createDefaultAdoptionRegistry();
  const extended = appendAdoptionProfile(base, {
    slug: "test-custodian-dapp",
    displayName: "Test Custodian DApp",
    adapterProfile: "custom",
    conformanceVenue: "CUSTODIAN_VAULT_ADAPTER",
    status: "USER_IMPORTED",
    verifiedAtIso: "2026-12-31T00:00:00.000Z",
  });

  assert.equal(verifyAdoptionRegistryChain(extended), true);

  const bundle = buildEcosystemBundleV11(extended);
  assert.equal(bundle.schema, ECOSYSTEM_SCHEMA);
  assert.equal(bundle.mode, "SIMULATION / SANDBOX");
  assert.equal(bundle.aiDirectSigning, false);
  assert.equal(verifyEcosystemBundleV11(bundle), true);

  const errors = validateAgainstSchema(bundle, schema, "$");
  assert.deepEqual(errors, []);

  // Single-character tamper guard
  const tamperedEntries = extended.map((entry, idx) =>
    idx === 0
      ? {
          ...entry,
          displayName: `${entry.displayName}!`,
        }
      : entry
  );
  assert.equal(verifyAdoptionRegistryChain(tamperedEntries), false);
});

test("V11 lossless migrations from v1..v10 to v11 and v10 rollback snapshot", () => {
  const migratedCases = [
    [1, migrateV1ToV11(createDefaultPersistedStateV1())],
    [2, migrateV2ToV11(createDefaultPersistedStateV2())],
    [3, migrateV3ToV11(createDefaultPersistedStateV3())],
    [4, migrateV4ToV11(createDefaultPersistedStateV4())],
    [5, migrateV5ToV11(createDefaultPersistedStateV5())],
    [6, migrateV6ToV11(createDefaultPersistedStateV6())],
    [7, migrateV7ToV11(createDefaultPersistedStateV7())],
    [8, migrateV8ToV11(createDefaultPersistedStateV8())],
    [9, migrateV9ToV11(createDefaultPersistedStateV9())],
    [10, migrateV10ToV11(createDefaultPersistedStateV10())],
  ] as const;

  for (const [fromVersion, migrated] of migratedCases) {
    assert.equal(migrated.version, 11);
    assert.equal(migrated.migratedFromVersion, fromVersion);
    assert.equal(verifyAdoptionRegistryChain(migrated.adoptionRegistry), true);
  }

  const v11 = migrateV10ToV11(createDefaultPersistedStateV10());
  const rollback = exportV10RollbackSnapshot(v11);
  assert.equal(rollback.version, 10);
});
