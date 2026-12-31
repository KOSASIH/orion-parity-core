/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * Automated Property & Invariant Test Suite for ORION-PARITY / SDCS-Ω.
 * Executed via Node.js native test runner (tsx --test tests/invariants.test.ts).
 */

import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  AI_DIRECT_SIGNING,
  computeIdrMicroFromMicroPi,
  computeUsdMicroFromMicroPi,
  DEFAULT_USD_IDR_RATE,
  EXECUTION_MODE,
  formatMicroUsd,
  hmacSha256Hex,
  MICRO_SCALE,
  MIN_RESERVE_BPS,
  OrionParityError,
  PEG_USD_MICRO,
  sha256Hex,
} from "../packages/shared/src/index.ts";
import {
  buildLineageMerkleTree,
  containsRawIdentifier,
  generateLineageProof,
  verifyLineageProof,
} from "../packages/zk-lineage/src/index.ts";
import {
  createDiodeToken,
  ERR_DIODE_IRREVERSIBLE_PROMOTION,
  evaluateDiodeHop,
} from "../packages/parity-diode/src/index.ts";
import {
  computeBookTrialBalance,
  createDualLedgerState,
  postJournalEntry,
  verifyDualLedgerIntegrity,
} from "../packages/dual-ledger/src/index.ts";
import {
  ERR_CIRCUIT_BREAKER_OPEN,
  evaluateReserveVault,
  guardFiatPayoutEnvelope,
} from "../packages/reserve-vault/src/index.ts";
import {
  serializeBiFastSandboxEnvelope,
  serializeIso20022Camt053,
  serializeIso20022Pacs008,
  serializeQrisSandboxEnvelope,
} from "../packages/omni-rail/src/index.ts";
import {
  buildOpEnvelopeV1,
  verifyOpEnvelopeReadOnly,
} from "../packages/pq-attest/src/index.ts";

test("SHA-256 pure TS matches node:crypto bit-for-bit across vectors", () => {
  const vectors = [
    "",
    "abc",
    "ORION-PARITY:SDCS-OMEGA",
    "a".repeat(55),
    "a".repeat(56),
    "a".repeat(1000),
    "Kuningan, West Java, Indonesia — Dual-Clearing Substrate Ω",
  ];
  for (const input of vectors) {
    const expected = createHash("sha256").update(input, "utf8").digest("hex");
    assert.equal(sha256Hex(input), expected, `SHA-256 mismatch for length ${input.length}`);
  }
  const mac = hmacSha256Hex("key-123", "payload-456");
  assert.match(mac, /^[0-9a-f]{64}$/);
});

test("Invariant 1: Exact BigInt valuation — 1n micro-PI === 314_159n micro-USD (US$0.314159)", () => {
  assert.equal(MICRO_SCALE, 1_000_000n);
  assert.equal(PEG_USD_MICRO, 314_159_000_000n);
  assert.equal(DEFAULT_USD_IDR_RATE, 16_000n);
  assert.equal(MIN_RESERVE_BPS, 10_000n);

  const microUsd = computeUsdMicroFromMicroPi(1n, PEG_USD_MICRO);
  assert.equal(microUsd, 314_159n);
  assert.equal(formatMicroUsd(microUsd), "US$0.314159");

  const onePiUsd = computeUsdMicroFromMicroPi(MICRO_SCALE, PEG_USD_MICRO);
  assert.equal(onePiUsd, 314_159_000_000n);
  assert.equal(formatMicroUsd(onePiUsd), "US$314,159.000000");

  const onePiIdr = computeIdrMicroFromMicroPi(MICRO_SCALE, PEG_USD_MICRO, DEFAULT_USD_IDR_RATE);
  assert.equal(onePiIdr, 314_159_000_000n * 16_000n);
});

test("Invariant 2: ZK-MLN proofs blind raw IDs and detect any tampering", () => {
  const secretIds = ["nik-3208-0001-raw", "user_email_alice@example.com", "wallet-raw-9981"];
  const tree = buildLineageMerkleTree([
    {
      eventId: "EVT-1",
      rawSubjectId: secretIds[0]!,
      originClass: "CB",
      amountMicroPi: 1_000_000n,
      epoch: 1,
      channelTag: "INTERNAL_MERCHANT",
    },
    {
      eventId: "EVT-2",
      rawSubjectId: secretIds[1]!,
      originClass: "NCB",
      amountMicroPi: 500_000n,
      epoch: 1,
      channelTag: "EXTERNAL_EXCHANGE",
    },
    {
      eventId: "EVT-3",
      rawSubjectId: secretIds[2]!,
      originClass: "CB",
      amountMicroPi: 250_000n,
      epoch: 1,
      channelTag: "ECOSYSTEM_CLEARING",
    },
  ]);

  for (const raw of secretIds) {
    assert.equal(containsRawIdentifier(tree, raw), false, `Raw identifier leaked: ${raw}`);
  }

  const proof = generateLineageProof(tree, 0);
  const validCheck = verifyLineageProof(proof, tree.root, tree.leaves[0]);
  assert.equal(validCheck.valid, true);

  // Tamper originClass CB -> NCB
  const tamperedLeafCheck = verifyLineageProof(proof, tree.root, {
    ...tree.leaves[0]!,
    originClass: "NCB",
  });
  assert.equal(tamperedLeafCheck.valid, false);
  assert.equal(tamperedLeafCheck.errorCode, "ERR_ZK_MLN_LEAF_TAMPERED");

  // Tamper sibling hash in Merkle path
  const tamperedProof = {
    ...proof,
    path: proof.path.map((step, idx) =>
      idx === 0 ? { ...step, siblingHash: "f".repeat(64) } : step
    ),
  };
  const rootMismatch = verifyLineageProof(tamperedProof, tree.root);
  assert.equal(rootMismatch.valid, false);
  assert.equal(rootMismatch.errorCode, "ERR_ZK_MLN_ROOT_MISMATCH");
});

test("Invariant 3: NCB -> CB can NEVER succeed across any sequence of hops", () => {
  const hopSequencePool = [
    "INTERNAL_MERCHANT",
    "ECOSYSTEM_CLEARING",
    "EXTERNAL_EXCHANGE",
    "ATTEMPT_PROMOTION_CB",
  ] as const;

  // Deterministic pseudo-random fuzzing over 120 multi-hop paths
  let seed = 42n;
  const nextRand = (): number => {
    seed = (seed * 6364136223846793005n + 1442695040888963407n) & ((1n << 64n) - 1n);
    return Number(seed % 4n);
  };

  for (let trial = 0; trial < 120; trial += 1) {
    let token = createDiodeToken(`TRIAL-${trial}`, trial % 2 === 0 ? "CB" : "NCB", 1_000_000n);
    let sawTaint = token.provenanceClass === "NCB";

    for (let hop = 0; hop < 12; hop += 1) {
      const hopType = hopSequencePool[nextRand()]!;
      const requested = nextRand() % 2 === 0 ? "CB" : "NCB";
      const res = evaluateDiodeHop(token, hopType, requested);

      if (sawTaint) {
        assert.equal(res.token.provenanceClass, "NCB", "Tainted token reverted to CB!");
        assert.equal(res.token.diodeState, "TAINTED_EXCHANGE");
        assert.equal(res.token.permanentlyTainted, true);
        if (requested === "CB" || hopType === "ATTEMPT_PROMOTION_CB") {
          assert.equal(res.allowed, false);
          assert.equal(res.error?.code, ERR_DIODE_IRREVERSIBLE_PROMOTION);
        }
      }

      if (res.token.provenanceClass === "NCB") {
        sawTaint = true;
      }
      token = res.token;
    }
  }
});

test("Invariant 4: Double-entry debits always equal credits across isolated CB and NCB books", () => {
  let state = createDualLedgerState();

  for (let i = 1; i <= 40; i += 1) {
    const book = i % 2 === 0 ? "CB" : "NCB";
    const amt = BigInt(i) * 12_345n;
    const splitA = amt / 3n;
    const splitB = amt - splitA;
    state = postJournalEntry(state, {
      book,
      epoch: i,
      memo: `Property entry ${i}`,
      lines: [
        { accountCode: `${book}:ASSET_A`, book, side: "DEBIT", amountMicroPi: amt },
        { accountCode: `${book}:LIAB_1`, book, side: "CREDIT", amountMicroPi: splitA },
        { accountCode: `${book}:LIAB_2`, book, side: "CREDIT", amountMicroPi: splitB },
      ],
    });
  }

  const cb = computeBookTrialBalance(state, "CB");
  const ncb = computeBookTrialBalance(state, "NCB");
  assert.equal(cb.balanced, true);
  assert.equal(cb.totalDebitsMicroPi, cb.totalCreditsMicroPi);
  assert.equal(ncb.balanced, true);
  assert.equal(ncb.totalDebitsMicroPi, ncb.totalCreditsMicroPi);
  assert.equal(verifyDualLedgerIntegrity(state).valid, true);

  // Mixed-book entry rejected
  assert.throws(
    () =>
      postJournalEntry(state, {
        book: "CB",
        epoch: 99,
        memo: "Illegal mixed book",
        lines: [
          { accountCode: "CB:ASSET_A", book: "CB", side: "DEBIT", amountMicroPi: 100n },
          { accountCode: "NCB:LIAB_1", book: "NCB", side: "CREDIT", amountMicroPi: 100n },
        ],
      }),
    (err: unknown) => err instanceof OrionParityError && err.code === "ERR_LEDGER_MIXED_BOOK"
  );

  // Unbalanced entry rejected
  assert.throws(
    () =>
      postJournalEntry(state, {
        book: "CB",
        epoch: 99,
        memo: "Unbalanced",
        lines: [
          { accountCode: "CB:ASSET_A", book: "CB", side: "DEBIT", amountMicroPi: 100n },
          { accountCode: "CB:LIAB_1", book: "CB", side: "CREDIT", amountMicroPi: 99n },
        ],
      }),
    (err: unknown) => err instanceof OrionParityError && err.code === "ERR_LEDGER_UNBALANCED"
  );

  // Negative amount rejected
  assert.throws(
    () =>
      postJournalEntry(state, {
        book: "NCB",
        epoch: 99,
        memo: "Negative",
        lines: [
          { accountCode: "NCB:ASSET_A", book: "NCB", side: "DEBIT", amountMicroPi: -1n },
          { accountCode: "NCB:LIAB_1", book: "NCB", side: "CREDIT", amountMicroPi: -1n },
        ],
      }),
    (err: unknown) => err instanceof OrionParityError && err.code === "ERR_LEDGER_INVALID_AMOUNT"
  );
});

test("Invariant 5: Reserve coverage < 10_000n bps ALWAYS blocks USD/IDR payout envelopes", () => {
  const testBpsValues = [0n, 1n, 5_000n, 9_500n, 9_999n];
  for (const bps of testBpsValues) {
    const evalRes = evaluateReserveVault({
      verifiedReservesUsdMicro: bps * 1_000_000n,
      circulatingCbLiabilitiesUsdMicro: 10_000n * 1_000_000n,
    });
    assert.equal(evalRes.reserveCoverageBps, bps);
    assert.equal(evalRes.circuitBreakerState, "CIRCUIT_BREAKER_OPEN");
    assert.equal(evalRes.payoutsAllowed, false);

    for (const ccy of ["USD", "IDR"] as const) {
      const gate = guardFiatPayoutEnvelope(evalRes, ccy, 1_000_000n);
      assert.equal(gate.allowed, false);
      assert.equal(gate.error?.code, ERR_CIRCUIT_BREAKER_OPEN);
    }

    assert.throws(
      () =>
        serializeBiFastSandboxEnvelope({
          messageId: "MSG-BLK",
          epoch: 1,
          timestampIso: "2026-12-31T00:00:00.000Z",
          provenanceClass: "CB",
          diodeState: "LOCKED_INTERNAL",
          amountMicroPi: 1_000_000n,
          pegUsdMicro: PEG_USD_MICRO,
          fxUsdIdr: DEFAULT_USD_IDR_RATE,
          reserveCoverageBps: evalRes.reserveCoverageBps,
          circuitBreakerState: evalRes.circuitBreakerState,
          zkLineageRoot: "a".repeat(64),
          debtorRef: "D",
          creditorRef: "C",
        }),
      (err: unknown) => err instanceof OrionParityError && err.code === ERR_CIRCUIT_BREAKER_OPEN
    );

    assert.throws(
      () =>
        serializeQrisSandboxEnvelope({
          messageId: "MSG-QRIS-BLK",
          epoch: 1,
          timestampIso: "2026-12-31T00:00:00.000Z",
          provenanceClass: "CB",
          diodeState: "LOCKED_INTERNAL",
          amountMicroPi: 1_000_000n,
          pegUsdMicro: PEG_USD_MICRO,
          fxUsdIdr: DEFAULT_USD_IDR_RATE,
          reserveCoverageBps: evalRes.reserveCoverageBps,
          circuitBreakerState: evalRes.circuitBreakerState,
          zkLineageRoot: "a".repeat(64),
          debtorRef: "D",
          creditorRef: "C",
        }),
      (err: unknown) => err instanceof OrionParityError && err.code === ERR_CIRCUIT_BREAKER_OPEN
    );
  }

  // Boundary: exactly 10_000n bps closes breaker and permits payloads
  const exactEval = evaluateReserveVault({
    verifiedReservesUsdMicro: 10_000n * 1_000_000n,
    circulatingCbLiabilitiesUsdMicro: 10_000n * 1_000_000n,
  });
  assert.equal(exactEval.reserveCoverageBps, 10_000n);
  assert.equal(exactEval.circuitBreakerState, "CLOSED");
  assert.equal(guardFiatPayoutEnvelope(exactEval, "USD", 1n).allowed, true);
  assert.equal(guardFiatPayoutEnvelope(exactEval, "IDR", 1n).allowed, true);
});

test("Invariant 6: aiDirectSigning is always false and auditor verification detects tampering", () => {
  assert.equal(EXECUTION_MODE, "SIMULATION / SANDBOX");
  assert.equal(AI_DIRECT_SIGNING, false);

  const pacs = serializeIso20022Pacs008({
    messageId: "T-01",
    epoch: 5,
    timestampIso: "2026-12-31T01:00:00.000Z",
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
    amountMicroPi: 2_000_000n,
    pegUsdMicro: PEG_USD_MICRO,
    fxUsdIdr: DEFAULT_USD_IDR_RATE,
    reserveCoverageBps: 10_250n,
    circuitBreakerState: "CLOSED",
    zkLineageRoot: "b".repeat(64),
    debtorRef: "TREASURY",
    creditorRef: "MERCHANT",
  });
  assert.match(pacs.payload, /pacs\.008\.001\.10/);

  const camt = serializeIso20022Camt053({
    messageId: "T-01",
    epoch: 5,
    timestampIso: "2026-12-31T01:00:00.000Z",
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
    amountMicroPi: 2_000_000n,
    pegUsdMicro: PEG_USD_MICRO,
    fxUsdIdr: DEFAULT_USD_IDR_RATE,
    reserveCoverageBps: 10_250n,
    circuitBreakerState: "CLOSED",
    zkLineageRoot: "b".repeat(64),
    debtorRef: "TREASURY",
    creditorRef: "MERCHANT",
  });
  assert.match(camt.payload, /camt\.053\.001\.10/);

  const unquorumed = buildOpEnvelopeV1({
    epoch: 5,
    timestampIso: "2026-12-31T01:00:00.000Z",
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
    amountMicroPi: 2_000_000n,
    pegUsdMicro: PEG_USD_MICRO,
    fxUsdIdr: DEFAULT_USD_IDR_RATE,
    zkLineageRoot: "b".repeat(64),
    reserveCoverageBps: 10_250n,
    circuitBreakerState: "CLOSED",
    railFormat: "ISO20022_PACS_008",
    payloadDigestSha256: pacs.payloadDigestSha256,
    approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING"],
  });
  assert.equal(unquorumed.quorum.aiDirectSigning, false);
  assert.equal(unquorumed.quorum.quorumSatisfied, false);
  assert.equal(verifyOpEnvelopeReadOnly(unquorumed).valid, true);

  const quorumed = buildOpEnvelopeV1({
    epoch: 5,
    timestampIso: "2026-12-31T01:00:00.000Z",
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
    amountMicroPi: 2_000_000n,
    pegUsdMicro: PEG_USD_MICRO,
    fxUsdIdr: DEFAULT_USD_IDR_RATE,
    zkLineageRoot: "b".repeat(64),
    reserveCoverageBps: 10_250n,
    circuitBreakerState: "CLOSED",
    railFormat: "ISO20022_PACS_008",
    payloadDigestSha256: pacs.payloadDigestSha256,
    approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"],
  });
  assert.equal(quorumed.quorum.aiDirectSigning, false);
  assert.equal(quorumed.quorum.quorumSatisfied, true);
  assert.equal(verifyOpEnvelopeReadOnly(quorumed).valid, true);

  // Tamper check
  const tampered = { ...quorumed, amountMicroPi: "9999999" };
  assert.equal(verifyOpEnvelopeReadOnly(tampered).valid, false);
});
