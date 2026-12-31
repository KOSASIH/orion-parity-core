/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V2.0 Invariant & Property Test Suite:
 *   - Verifier SDK deterministic verdicts & SHA-256 verification digests
 *   - Mixed CB + >= 1n micro-PI NCB laundering always downgrades 100% to NCB
 *   - Deterministic Chaos Fault Lab reproducibility across identical seeds
 *   - Readiness Gate (op-readiness/2.0) 6-check evaluation & schema validation
 *   - Lossless state migration from orion-parity-state-v1 -> orion-parity-state-v2
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  DEFAULT_USD_IDR_RATE,
  MICRO_SCALE,
  PEG_USD_MICRO,
  sha256Hex,
} from "../packages/shared/src/index.ts";
import { seedDefaultDualLedger } from "../packages/dual-ledger/src/index.ts";
import { buildOpEnvelopeV1 } from "../packages/pq-attest/src/index.ts";
import {
  reconcileDualBooks,
  verifyDepositTag,
  verifyEnvelopeDigest,
} from "../packages/verifier-sdk/src/index.ts";
import {
  mergeProvenanceInputs,
  runChaosSuite,
} from "../packages/chaos-lab/src/index.ts";
import { evaluateReadinessGate } from "../packages/readiness-gate/src/index.ts";
import {
  createDefaultPersistedStateV1,
  exportV1RollbackSnapshot,
  migrateV1ToV2,
} from "../src/state.ts";
import { validateAgainstSchema } from "../scripts/validate-schema.ts";

test("V2 Invariant 1: Mixing CB with >= 1n micro-PI of NCB always downgrades 100% to NCB", () => {
  const dustSamples = [1n, 2n, 100n, 999_999n, 1_000_000n, 50_000_000n];
  for (const ncbDust of dustSamples) {
    const merged = mergeProvenanceInputs([
      { amountMicroPi: 1_000_000_000n, provenanceClass: "CB" },
      { amountMicroPi: ncbDust, provenanceClass: "NCB" },
    ]);
    assert.equal(merged.totalAmountMicroPi, 1_000_000_000n + ncbDust);
    assert.equal(merged.outputClass, "NCB");
    assert.equal(merged.outputDiodeState, "TAINTED_EXCHANGE");
    assert.equal(merged.permanentlyTainted, true);

    const sdkRes = verifyDepositTag({
      provenanceClass: "CB",
      diodeState: "LOCKED_INTERNAL",
      amountMicroPi: merged.totalAmountMicroPi.toString(10),
      ncbComponentMicroPi: ncbDust.toString(10),
      reserveCoverageBps: "11000",
      circuitBreakerState: "CLOSED",
      zkLineageRoot: sha256Hex("mix-test"),
      aiDirectSigning: false,
    });
    assert.equal(sdkRes.verdict, "ROUTE_MARKET_NCB");
    assert.equal(sdkRes.details.effectiveClass, "NCB");
    assert.equal(sdkRes.aiDirectSigning, false);

    const promoRes = verifyDepositTag({
      provenanceClass: "CB",
      diodeState: "LOCKED_INTERNAL",
      requestedTargetClass: "CB",
      amountMicroPi: merged.totalAmountMicroPi.toString(10),
      ncbComponentMicroPi: ncbDust.toString(10),
      reserveCoverageBps: "11000",
      circuitBreakerState: "CLOSED",
      zkLineageRoot: sha256Hex("mix-test"),
      aiDirectSigning: false,
    });
    assert.equal(promoRes.verdict, "REJECT_PROMOTION_ATTEMPT");
    assert.equal(promoRes.allowed, false);
  }

  // Pure CB (0n NCB) remains CB
  const pureCb = mergeProvenanceInputs([
    { amountMicroPi: 5_000_000n, provenanceClass: "CB" },
    { amountMicroPi: 0n, provenanceClass: "NCB" },
  ]);
  assert.equal(pureCb.outputClass, "CB");
  assert.equal(pureCb.permanentlyTainted, false);
});

test("V2 Invariant 2: Verifier SDK emits exact deterministic verdicts across all 5 states", () => {
  const root = sha256Hex("sdk-root");

  const allow = verifyDepositTag({
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
    amountMicroPi: "1000000",
    reserveCoverageBps: "10000",
    circuitBreakerState: "CLOSED",
    zkLineageRoot: root,
    aiDirectSigning: false,
  });
  assert.equal(allow.verdict, "ALLOW_INTERNAL_CB");
  assert.equal(allow.allowed, true);
  assert.match(allow.verificationDigestSha256, /^[0-9a-f]{64}$/);

  const hold = verifyDepositTag({
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
    amountMicroPi: "1000000",
    reserveCoverageBps: "9999",
    circuitBreakerState: "CLOSED",
    zkLineageRoot: root,
    aiDirectSigning: false,
  });
  assert.equal(hold.verdict, "HOLD_RESERVE_DEFICIT");
  assert.equal(hold.allowed, false);

  const tampered = verifyDepositTag({
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
    amountMicroPi: "1000000",
    reserveCoverageBps: "10500",
    zkLineageRoot: "not-a-sha256",
    aiDirectSigning: false,
  });
  assert.equal(tampered.verdict, "REJECT_TAMPERED_LINEAGE");
  assert.equal(tampered.allowed, false);

  const ledger = seedDefaultDualLedger();
  const recon = reconcileDualBooks(ledger);
  assert.equal(recon.verdict, "ALLOW_INTERNAL_CB");
  assert.equal(recon.allowed, true);

  const env = buildOpEnvelopeV1({
    epoch: 4,
    timestampIso: "2026-12-31T02:32:00.000Z",
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
    amountMicroPi: MICRO_SCALE,
    pegUsdMicro: PEG_USD_MICRO,
    fxUsdIdr: DEFAULT_USD_IDR_RATE,
    zkLineageRoot: root,
    reserveCoverageBps: 10_500n,
    circuitBreakerState: "CLOSED",
    railFormat: "ISO20022_PACS_008",
    payloadDigestSha256: sha256Hex("payload"),
    approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"],
  });
  const envCheck = verifyEnvelopeDigest(env);
  assert.equal(envCheck.verdict, "ALLOW_INTERNAL_CB");
  assert.equal(envCheck.allowed, true);

  const forgedCheck = verifyEnvelopeDigest({
    ...env,
    quorum: { ...env.quorum, aiDirectSigning: true as unknown as false },
  });
  assert.equal(forgedCheck.verdict, "REJECT_TAMPERED_LINEAGE");
  assert.equal(forgedCheck.allowed, false);
});

test("V2 Invariant 3: Chaos Fault Lab is deterministic and holds all 5 defenses", () => {
  const r1 = runChaosSuite(20261231n);
  const r2 = runChaosSuite(20261231n);
  assert.equal(r1.contentDigestSha256, r2.contentDigestSha256);
  assert.equal(r1.allDefensesHeld, true);
  assert.equal(r1.passedScenarios, 5);
  assert.equal(r1.failedScenarios, 0);
  assert.equal(r1.aiDirectSigning, false);

  const rOther = runChaosSuite(99999n);
  assert.notEqual(r1.contentDigestSha256, rOther.contentDigestSha256);
  assert.equal(rOther.allDefensesHeld, true);
});

test("V2 Invariant 4: op-readiness/2.0 passes all 6 checks and validates Draft 2020-12 schema", () => {
  const ledger = seedDefaultDualLedger();
  const env = buildOpEnvelopeV1({
    epoch: 5,
    timestampIso: "2026-12-31T02:32:00.000Z",
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
    amountMicroPi: MICRO_SCALE,
    pegUsdMicro: PEG_USD_MICRO,
    fxUsdIdr: DEFAULT_USD_IDR_RATE,
    zkLineageRoot: sha256Hex("gate-root"),
    reserveCoverageBps: 10_500n,
    circuitBreakerState: "CLOSED",
    railFormat: "ISO20022_PACS_008",
    payloadDigestSha256: sha256Hex("gate-payload"),
    approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"],
  });

  const bundle = evaluateReadinessGate({ ledger, envelope: env });
  assert.equal(bundle.overallStatus, "PASS");
  assert.equal(bundle.passedCount, 6);
  assert.equal(bundle.aiDirectSigning, false);

  const schema = JSON.parse(
    readFileSync(resolve(process.cwd(), "schemas/op-readiness-2.0.schema.json"), "utf8")
  ) as Parameters<typeof validateAgainstSchema>[1];
  const errors = validateAgainstSchema(bundle, schema);
  assert.deepEqual(errors, []);
});

test("V2 Invariant 5: orion-parity-state-v1 migrates losslessly to v2 with rollback export", () => {
  const v1 = createDefaultPersistedStateV1();
  const customV1 = {
    ...v1,
    epoch: 9,
    currency: "IDR" as const,
    activeAmountMicroPi: "42000001",
    verifiedReservesUsdMicro: "987654321000000",
    approvedSignerIds: ["HSM-01-TREASURY", "HSM-03-COMPLIANCE", "HSM-05-AUDITOR"],
  };

  const v2 = migrateV1ToV2(customV1);
  assert.equal(v2.version, 2);
  assert.equal(v2.migratedFromV1, true);
  assert.equal(v2.epoch, 9);
  assert.equal(v2.currency, "IDR");
  assert.equal(v2.activeAmountMicroPi, "42000001");
  assert.equal(v2.verifiedReservesUsdMicro, "987654321000000");
  assert.deepEqual(v2.approvedSignerIds, customV1.approvedSignerIds);
  assert.equal(v2.ledger.entries.length, customV1.ledger.entries.length);
  assert.equal(v2.lineageEvents.length, customV1.lineageEvents.length);
  assert.ok(v2.lastV1SnapshotJson !== null);

  const rollback = exportV1RollbackSnapshot(v2);
  assert.equal(rollback.version, 1);
  assert.equal(rollback.activeAmountMicroPi, "42000001");
  assert.equal(rollback.verifiedReservesUsdMicro, "987654321000000");
});
