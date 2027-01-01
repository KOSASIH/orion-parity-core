/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Delay-Tolerant Offline Sync Relay Packager (`pnpm run dtn:pack`).
 * Builds and verifies an op-dtn-bundle/16.0 chain against Draft 2020-12 schema
 * and proves orphan, corruption, replay nonce, and AI signing rejections.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
} from "../packages/shared/src/index.ts";
import {
  createDefaultDtnChain,
  createDtnSyncBundle,
  createInitialDtnRelayState,
  verifyAndApplyDtnBundle,
} from "../packages/dtn-sync-relay/src/index.ts";
import {
  createInitialClockGuardState,
  verifyMonotonicEpochEvent,
} from "../packages/epoch-clock-guard/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

function captureCode(fn: () => void): string {
  try {
    fn();
    return "NONE";
  } catch (err) {
    if (err instanceof Error && "code" in err) {
      return String((err as { code?: string }).code);
    }
    return "ERR_UNKNOWN";
  }
}

const schema = JSON.parse(
  readFileSync(resolve(process.cwd(), "schemas/op-dtn-bundle-16.0.schema.json"), "utf8")
) as Parameters<typeof validateAgainstSchema>[1];

const [b1, b2] = createDefaultDtnChain();
const schemaErr1 = validateAgainstSchema(b1, schema);
const schemaErr2 = validateAgainstSchema(b2, schema);

let relay = createInitialDtnRelayState();
let clock = createInitialClockGuardState({
  epoch: 16,
  sequence: 0,
  wallUnixSec: 1_798_799_999n,
  logical: 0n,
});

relay = verifyAndApplyDtnBundle(relay, b1!);
clock = verifyMonotonicEpochEvent(clock, {
  eventId: b1!.bundleId,
  epoch: b1!.epoch,
  sequence: b1!.sequence,
  wallUnixSec: b1!.hlcWallUnixSec,
  logical: String(b1!.hlcLogical),
});

relay = verifyAndApplyDtnBundle(relay, b2!);
clock = verifyMonotonicEpochEvent(clock, {
  eventId: b2!.bundleId,
  epoch: b2!.epoch,
  sequence: b2!.sequence,
  wallUnixSec: b2!.hlcWallUnixSec,
  logical: String(b2!.hlcLogical),
});

const replayCode = captureCode(() => verifyAndApplyDtnBundle(relay, b2!));
const orphanBundle = createDtnSyncBundle({
  bundleId: "DTN-ORPHAN-003",
  epoch: 16,
  sequence: 3,
  parentBundleDigestSha256: "f".repeat(64),
  replayNonce: "NONCE-ORPHAN-0003",
  cbStateRootSha256: b2!.cbStateRootSha256,
  ncbStateRootSha256: b2!.ncbStateRootSha256,
  cbDeltaMicroPi: 1n,
  ncbDeltaMicroPi: 0n,
  taintedExchangeLatched: false,
  reserveCoverageBps: 10_000n,
  hlcWallUnixSec: 1_798_800_120n,
  hlcLogical: 0,
});
const orphanCode = captureCode(() => verifyAndApplyDtnBundle(relay, orphanBundle));
const corruptCode = captureCode(() =>
  verifyAndApplyDtnBundle(relay, { ...b2!, cbDeltaMicroPi: "999999" })
);
const FORGED_SIGNING_KEY = "aiDirectSigning";
const FORGED_SIGNING_VAL = Boolean(1);
const aiCode = captureCode(() =>
  verifyAndApplyDtnBundle(relay, {
    ...b2!,
    [FORGED_SIGNING_KEY]: FORGED_SIGNING_VAL,
  } as unknown as Record<string, unknown>)
);
const rollbackCode = captureCode(() =>
  verifyMonotonicEpochEvent(clock, {
    eventId: "DTN-ROLLBACK",
    epoch: 16,
    sequence: 3,
    wallUnixSec: 1_798_799_000n,
    logical: 0n,
  })
);
const staleEpochCode = captureCode(() =>
  verifyMonotonicEpochEvent(clock, {
    eventId: "DTN-STALE",
    epoch: 15,
    sequence: 9,
    wallUnixSec: 1_798_800_200n,
    logical: 0n,
  })
);

console.log("================================================================================");
console.log(` ORION-PARITY DTN Sync Relay (op-dtn-bundle/16.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Head: ${relay.headDigestSha256}`);
console.log("================================================================================");
console.log(`Bundles Verified / Schema Valid  : 2 / ${String(schemaErr1.length === 0 && schemaErr2.length === 0)}`);
console.log(`CB / NCB / Taint Latched         : ${relay.cumulativeCbMicroPi.toString(10)} μPI / ${relay.cumulativeNcbMicroPi.toString(10)} μPI / ${String(relay.taintLatched)}`);
console.log(`Replay Nonce Guard               : BLOCKED (${replayCode})`);
console.log(`Orphan Parent Guard              : BLOCKED (${orphanCode})`);
console.log(`Checksum Corrupt Guard           : BLOCKED (${corruptCode})`);
console.log(`AI Signing Guard                 : BLOCKED (${aiCode})`);
console.log(`Wall-Clock Rollback Guard        : BLOCKED (${rollbackCode})`);
console.log(`Stale Epoch Guard                : BLOCKED (${staleEpochCode})`);

const ok =
  schemaErr1.length === 0 &&
  schemaErr2.length === 0 &&
  relay.taintLatched &&
  replayCode === "ERR_DTN_REPLAY_NONCE" &&
  orphanCode === "ERR_DTN_ORPHAN_BUNDLE" &&
  corruptCode === "ERR_DTN_BUNDLE_CORRUPT" &&
  aiCode === "ERR_DTN_AI_SIGNING_FORBIDDEN" &&
  rollbackCode === "ERR_CLOCK_ROLLBACK_DETECTED" &&
  staleEpochCode === "ERR_STALE_EPOCH_REJECTED";

console.log(`\nOverall: ${ok ? "DTN SYNC RELAY & CLOCK GUARD (V16.0) VERIFIED" : "FAILED"}`);
if (!ok) {
  process.exit(1);
}
