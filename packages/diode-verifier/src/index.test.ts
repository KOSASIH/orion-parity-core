import assert from "node:assert/strict";
import test from "node:test";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  MIN_RESERVE_BPS,
  PEG_USD_MICRO,
  evaluateDiodeTransition,
  evaluateReserveGate,
  parseDecimalToMicroBigInt,
} from "./index.js";

test("keeps sandbox mode and disables direct AI signing", () => {
  assert.equal(EXECUTION_MODE, "SIMULATION / SANDBOX");
  assert.equal(AI_DIRECT_SIGNING, false);
});

test("parses decimal strings into BigInt micro-units without float drift", () => {
  assert.equal(parseDecimalToMicroBigInt("0.000001"), 1n);
  assert.equal(parseDecimalToMicroBigInt("1.25"), 1_250_000n);
  assert.throws(() => parseDecimalToMicroBigInt("1.1234567"));
  assert.throws(() => parseDecimalToMicroBigInt("-1"));
});

test("values 1 micro-PI CB at exact 314,159 micro-USD", () => {
  const res = evaluateDiodeTransition({
    sourceClass: "CB",
    targetClass: "CB",
    amountMicroPi: 1n,
    crossedExternalExchange: false,
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(PEG_USD_MICRO, 314_159_000_000n);
    assert.equal(res.outputClass, "CB");
    assert.equal(res.diodeState, "LOCKED_INTERNAL");
    assert.equal(res.referenceUsdMicro, 314_159n);
    assert.equal(res.verdict, "ALLOW_INTERNAL_CB");
  }
});

test("downgrades mixed CB + 1 micro-PI NCB permanently to NCB", () => {
  const res = evaluateDiodeTransition({
    sourceClass: "CB",
    targetClass: "NCB",
    amountMicroPi: 1_000_000n,
    mixedNcbMicroPi: 1n,
    crossedExternalExchange: false,
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.outputClass, "NCB");
    assert.equal(res.diodeState, "TAINTED_EXCHANGE");
    assert.equal(res.amountMicroPi, 1_000_001n);
    assert.equal(res.referenceUsdMicro, 0n);
    assert.equal(res.verdict, "ROUTE_MARKET_NCB");
  }
});

test("rejects NCB -> CB promotion attempts", () => {
  const res = evaluateDiodeTransition({
    sourceClass: "NCB",
    targetClass: "CB",
    amountMicroPi: 500_000n,
    crossedExternalExchange: true,
  });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.errorCode, "ERR_DIODE_IRREVERSIBLE_PROMOTION");
  }
});

test("trips circuit breaker below 10,000 bps reserve coverage", () => {
  assert.equal(MIN_RESERVE_BPS, 10_000n);
  const open = evaluateReserveGate(10_000n);
  assert.equal(open.ok, true);

  const halted = evaluateReserveGate(9_999n);
  assert.equal(halted.ok, false);
  if (!halted.ok) {
    assert.equal(halted.errorCode, "CIRCUIT_BREAKER_OPEN");
  }
});
