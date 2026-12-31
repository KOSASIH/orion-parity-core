/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V10.0 CLI Live Public Market Feed Checker (`pnpm run feed:check`).
 * Fetches open-market PI spot (USD & IDR) and reference USD/IDR FX rate in
 * read-only mode, validates op-live-feed/10.0 against Draft 2020-12 JSON Schema,
 * verifies SHA-256 content digest, and exits 1 on schema/digest/invariant failure.
 * Use --mock-live or --mock-offline for deterministic offline CI checks.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  prettyJsonStringify,
} from "../packages/shared/src/index.ts";
import {
  type FetchLike,
  fetchPublicMarketSnapshot,
  verifyLiveFeedSnapshotDigest,
} from "../packages/live-feed-adapter/src/index.ts";
import { validateAgainstSchema } from "./validate-schema.ts";

function buildDeterministicMockFetch(mode: "live" | "offline"): FetchLike {
  if (mode === "offline") {
    return async () => {
      throw new Error("Simulated offline network error (CI deterministic check).");
    };
  }
  return async (url: string) => {
    if (url.includes("coingecko")) {
      return {
        ok: true,
        status: 200,
        statusText: "OK",
        text: async () => '{"pi-network":{"usd":0.625000,"idr":10125.00}}',
      };
    }
    return {
      ok: true,
      status: 200,
      statusText: "OK",
      text: async () => '{"result":"success","rates":{"IDR":16200.50}}',
    };
  };
}

async function run(): Promise<void> {
  const args = process.argv.slice(2);
  const useMockLive = args.includes("--mock-live");
  const useMockOffline = args.includes("--mock-offline");
  const requireLive = args.includes("--require-live");
  const emitJson = args.includes("--json");

  const fetchImpl = useMockLive
    ? buildDeterministicMockFetch("live")
    : useMockOffline
      ? buildDeterministicMockFetch("offline")
      : undefined;

  const snapshot = await fetchPublicMarketSnapshot({
    ...(fetchImpl ? { fetchImpl } : {}),
    ...(useMockLive || useMockOffline ? { nowIso: "2026-12-31T04:10:00.000Z" } : {}),
  });

  const schema = JSON.parse(
    readFileSync(resolve(process.cwd(), "schemas/op-live-feed-10.0.schema.json"), "utf8")
  ) as Parameters<typeof validateAgainstSchema>[1];
  const schemaErrors = validateAgainstSchema(snapshot, schema);
  const digestOk = verifyLiveFeedSnapshotDigest(snapshot);

  console.log("================================================================================");
  console.log(` ORION-PARITY Live Public Feed Check (op-live-feed/10.0) | ${EXECUTION_MODE}`);
  console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Provenance: ${snapshot.provenanceLabel}`);
  console.log("================================================================================");
  console.log(`Status            : ${snapshot.status === "LIVE_OK" ? "LIVE_OK" : "UNAVAILABLE (FETCH_ERROR)"}`);
  console.log(`Spot Endpoint     : ${snapshot.sourceUrl}`);
  console.log(`FX Source Label   : ${snapshot.fxSourceLabel} (1 USD = ${snapshot.fxUsdIdrWhole} IDR)`);
  console.log(`Fetched At (ISO)  : ${snapshot.fetchedAtIso}`);
  console.log(`Raw Body SHA-256  : ${snapshot.rawBodySha256}`);
  if (snapshot.status === "LIVE_OK") {
    console.log(`Market PI (USD)   : ${snapshot.marketPiUsdRaw} (${snapshot.marketPiUsdMicro} μUSD)`);
    console.log(`Spread vs PEG     : ${snapshot.spreadVsPegUsdMicro} μUSD (${snapshot.spreadVsPegBps} bps)`);
  } else {
    console.log(`Error Message     : ${snapshot.errorMessage ?? "Unknown fetch failure"}`);
    console.log("Integrity Guard   : Zero fabricated fallback spot prices emitted.");
  }
  console.log(`Schema Valid      : ${String(schemaErrors.length === 0)}`);
  console.log(`Digest Verified   : ${String(digestOk)}`);

  if (emitJson) {
    console.log("\n" + prettyJsonStringify(snapshot));
  }

  if (schemaErrors.length > 0) {
    console.error("\nFAIL: op-live-feed/10.0 schema errors:");
    for (const err of schemaErrors) console.error(`  - ${err}`);
    process.exit(1);
  }
  if (!digestOk || snapshot.aiDirectSigning !== false) {
    console.error("\nFAIL: Live feed snapshot digest or AI_DIRECT_SIGNING invariant failed.");
    process.exit(1);
  }
  if (requireLive && snapshot.status !== "LIVE_OK") {
    console.error("\nFAIL: --require-live specified but spot feed is UNAVAILABLE.");
    process.exit(1);
  }

  console.log("\nOverall: LIVE FEED CHECK PASSED (op-live-feed/10.0)");
}

run().catch((err) => {
  console.error("FAIL:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
