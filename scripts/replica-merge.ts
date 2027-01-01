/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * CLI Multi-Site Replica Merge Verifier (`pnpm run replica:merge`).
 * Proves commutativity, idempotence, NCB taint & CIRCUIT_BREAKER_OPEN dominance,
 * and quorum gating on conflicting uncommitted ledger roots.
 */

import {
  AI_DIRECT_SIGNING,
  EXECUTION_MODE,
  sha256Hex,
} from "../packages/shared/src/index.ts";
import {
  createSampleReplicaBranches,
  mergeReplicaSnapshots,
} from "../packages/replica-merge/src/index.ts";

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

const { siteA, siteB } = createSampleReplicaBranches();
const ab = mergeReplicaSnapshots(siteA, siteB);
const ba = mergeReplicaSnapshots(siteB, siteA);
const aa = mergeReplicaSnapshots(siteA, siteA);

const commutative = ab.mergeDigestSha256 === ba.mergeDigestSha256;
const idempotent =
  aa.provenanceClass === siteA.provenanceClass &&
  aa.diodeState === siteA.diodeState &&
  aa.reserveCoverageBps === siteA.reserveCoverageBps &&
  aa.circuitBreakerState === siteA.circuitBreakerState;

const conflictCode = captureCode(() =>
  mergeReplicaSnapshots(siteA, {
    ...siteB,
    uncommittedLedgerRootSha256: sha256Hex("DIVERGENT-UNCOMMITTED-ROOT"),
  })
);
const FORGED_SIGNING_KEY = "aiDirectSigning";
const FORGED_SIGNING_VAL = Boolean(1);
const aiCode = captureCode(() =>
  mergeReplicaSnapshots(siteA, { ...siteB, [FORGED_SIGNING_KEY]: FORGED_SIGNING_VAL })
);

console.log("================================================================================");
console.log(` ORION-PARITY Multi-Site Replica Merge (V16.0) | ${EXECUTION_MODE}`);
console.log(` AI_DIRECT_SIGNING: ${String(AI_DIRECT_SIGNING)} | Digest: ${ab.mergeDigestSha256}`);
console.log("================================================================================");
console.log(`merge(A,B) == merge(B,A)         : ${String(commutative)}`);
console.log(`merge(A,A) idempotent            : ${String(idempotent)}`);
console.log(`Dominant Provenance / Diode      : ${ab.provenanceClass} / ${ab.diodeState}`);
console.log(`Dominant Reserve / Breaker       : ${ab.reserveCoverageBps} bps / ${ab.circuitBreakerState}`);
console.log(`Uncommitted Root Conflict Guard  : BLOCKED (${conflictCode})`);
console.log(`AI Signing Guard                 : BLOCKED (${aiCode})`);

const ok =
  commutative &&
  idempotent &&
  ab.provenanceClass === "NCB" &&
  ab.diodeState === "TAINTED_EXCHANGE" &&
  ab.circuitBreakerState === "CIRCUIT_BREAKER_OPEN" &&
  ab.reserveCoverageBps === "9999" &&
  conflictCode === "ERR_REPLICA_CONFLICT_MANUAL_QUORUM" &&
  aiCode === "ERR_REPLICA_AI_SIGNING_FORBIDDEN";

console.log(`\nOverall: ${ok ? "MULTI-SITE REPLICA MERGE (V16.0) VERIFIED" : "FAILED"}`);
if (!ok) {
  process.exit(1);
}
