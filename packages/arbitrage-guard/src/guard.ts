/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V6.0 Anti-Arbitrage Policy Kernel & Wash-Flow Cycle Detector.
 * Scans simulated multi-hop transfer graphs for circular CB <-> NCB wash loops,
 * split-routing arbitrage, proxy merchant cycles, and timestamp reordering using
 * pure integer BigInt spread math.
 *
 * Emits deterministic policy verdicts:
 *   - POLICY_ALLOW
 *   - POLICY_FORCE_NCB_TAINT
 *   - POLICY_QUARANTINE_CYCLE (ERR_ARBITRAGE_CYCLE_DETECTED)
 */

import {
  AI_DIRECT_SIGNING,
  BPS_DENOMINATOR,
  canonicalJsonStringify,
  EXECUTION_MODE,
  MICRO_SCALE,
  PEG_USD_MICRO,
  type ProvenanceClass,
  sha256Hex,
  type StructuredError,
} from "../../shared/src/index.ts";

export const ERR_ARBITRAGE_CYCLE_DETECTED = "ERR_ARBITRAGE_CYCLE_DETECTED" as const;

export type ArbitragePolicyVerdict =
  | "POLICY_ALLOW"
  | "POLICY_FORCE_NCB_TAINT"
  | "POLICY_QUARANTINE_CYCLE";

export interface TransferGraphEdge {
  readonly edgeId: string;
  readonly fromNode: string;
  readonly toNode: string;
  readonly provenanceClass: ProvenanceClass;
  readonly amountMicroPi: bigint;
  readonly isExternalExchange: boolean;
  readonly timestampUnixSec: bigint;
}

export interface DetectedCycle {
  readonly nodes: ReadonlyArray<string>;
  readonly edgeIds: ReadonlyArray<string>;
  readonly crossesExternalExchange: boolean;
  readonly mixesCbAndNcb: boolean;
  readonly timestampReordered: boolean;
  readonly cycledAmountMicroPi: string;
  readonly theoreticalSpreadUsdMicro: string;
}

export interface ArbitrageEvaluationReport {
  readonly schema: "op-arbitrage-report/6.0";
  readonly mode: "SIMULATION / SANDBOX";
  readonly aiDirectSigning: false;
  readonly verdict: ArbitragePolicyVerdict;
  readonly allowedAsCb: boolean;
  readonly pegUsdMicro: string;
  readonly marketNcbUsdMicro: string;
  readonly spreadPerPiUsdMicro: string;
  readonly spreadBpsOverMarket: string;
  readonly edgeCount: number;
  readonly detectedCycles: ReadonlyArray<DetectedCycle>;
  readonly timestampReorderingDetected: boolean;
  readonly error?: StructuredError;
  readonly reason: string;
  readonly contentDigestSha256: string;
}

export function createSampleCleanTransferGraph(): ReadonlyArray<TransferGraphEdge> {
  return [
    {
      edgeId: "EDG-01",
      fromNode: "BUYER-01",
      toNode: "MERCHANT-KNG-01",
      provenanceClass: "CB",
      amountMicroPi: 1_000_000n,
      isExternalExchange: false,
      timestampUnixSec: 1_700_000_010n,
    },
    {
      edgeId: "EDG-02",
      fromNode: "MERCHANT-KNG-01",
      toNode: "SUPPLIER-JKT-02",
      provenanceClass: "CB",
      amountMicroPi: 800_000n,
      isExternalExchange: false,
      timestampUnixSec: 1_700_000_040n,
    },
  ];
}

export function createSampleWashLoopTransferGraph(): ReadonlyArray<TransferGraphEdge> {
  return [
    {
      edgeId: "WASH-01",
      fromNode: "MERCHANT-PROXY-A",
      toNode: "CLEARING-HUB-B",
      provenanceClass: "CB",
      amountMicroPi: 1_000_000n,
      isExternalExchange: false,
      timestampUnixSec: 1_700_000_100n,
    },
    {
      edgeId: "WASH-02",
      fromNode: "CLEARING-HUB-B",
      toNode: "CEX-DESK-C",
      provenanceClass: "NCB",
      amountMicroPi: 1_000_000n,
      isExternalExchange: true,
      timestampUnixSec: 1_700_000_120n,
    },
    {
      edgeId: "WASH-03",
      fromNode: "CEX-DESK-C",
      toNode: "MERCHANT-PROXY-A",
      provenanceClass: "CB",
      amountMicroPi: 999_999n,
      isExternalExchange: false,
      timestampUnixSec: 1_700_000_090n, // timestamp reordering attempt
    },
  ];
}

/**
 * Evaluates a directed transfer graph for arbitrage cycles, wash routing,
 * external-exchange taint bridges, and timestamp reordering using BigInt spread math.
 */
export function evaluateArbitragePolicy(input: {
  readonly edges: ReadonlyArray<TransferGraphEdge>;
  readonly pegUsdMicro?: bigint;
  /** Illustrative open-market NCB spot reference per 1 PI (default US$1.000000). */
  readonly marketNcbUsdMicro?: bigint;
}): ArbitrageEvaluationReport {
  const pegUsdMicro = input.pegUsdMicro ?? PEG_USD_MICRO;
  const marketNcbUsdMicro = input.marketNcbUsdMicro ?? 1_000_000n;
  const spreadPerPiUsdMicro =
    pegUsdMicro > marketNcbUsdMicro ? pegUsdMicro - marketNcbUsdMicro : 0n;
  const spreadBpsOverMarket =
    marketNcbUsdMicro > 0n
      ? (spreadPerPiUsdMicro * BPS_DENOMINATOR) / marketNcbUsdMicro
      : 0n;

  // Build adjacency list for DFS cycle detection
  const adj = new Map<string, TransferGraphEdge[]>();
  let touchesExternalExchange = false;
  let hasCb = false;
  let hasNcb = false;
  let timestampReorderingDetected = false;
  let prevTs: bigint | null = null;

  for (const edge of input.edges) {
    if (edge.isExternalExchange) touchesExternalExchange = true;
    if (edge.provenanceClass === "CB") hasCb = true;
    if (edge.provenanceClass === "NCB") hasNcb = true;
    if (prevTs !== null && edge.timestampUnixSec < prevTs) {
      timestampReorderingDetected = true;
    }
    prevTs = edge.timestampUnixSec;

    const list = adj.get(edge.fromNode) ?? [];
    list.push(edge);
    adj.set(edge.fromNode, list);
  }

  // Deterministic simple-cycle detection via bounded DFS
  const detectedCycles: DetectedCycle[] = [];
  const seenCycleKeys = new Set<string>();
  const nodes = Array.from(adj.keys()).sort();

  const dfs = (
    startNode: string,
    currNode: string,
    visitedPath: string[],
    edgePath: TransferGraphEdge[]
  ) => {
    const outgoing = adj.get(currNode) ?? [];
    for (const edge of outgoing) {
      if (edge.toNode === startNode && edgePath.length >= 1) {
        const fullEdges = [...edgePath, edge];
        const sortedIds = fullEdges.map((e) => e.edgeId).sort().join("|");
        if (!seenCycleKeys.has(sortedIds)) {
          seenCycleKeys.add(sortedIds);
          let crossesExt = false;
          let cCb = false;
          let cNcb = false;
          let minAmt = edge.amountMicroPi;
          let reordered = false;
          for (let i = 0; i < fullEdges.length; i += 1) {
            const e = fullEdges[i];
            if (!e) continue;
            if (e.isExternalExchange) crossesExt = true;
            if (e.provenanceClass === "CB") cCb = true;
            if (e.provenanceClass === "NCB") cNcb = true;
            if (e.amountMicroPi < minAmt) minAmt = e.amountMicroPi;
            if (i > 0) {
              const prev = fullEdges[i - 1];
              if (prev && e.timestampUnixSec < prev.timestampUnixSec) {
                reordered = true;
              }
            }
          }
          const theoreticalSpreadUsdMicro =
            (minAmt * spreadPerPiUsdMicro) / MICRO_SCALE;
          detectedCycles.push({
            nodes: [...visitedPath, startNode],
            edgeIds: fullEdges.map((e) => e.edgeId),
            crossesExternalExchange: crossesExt,
            mixesCbAndNcb: cCb && cNcb,
            timestampReordered: reordered,
            cycledAmountMicroPi: minAmt.toString(10),
            theoreticalSpreadUsdMicro: theoreticalSpreadUsdMicro.toString(10),
          });
        }
      } else if (!visitedPath.includes(edge.toNode) && visitedPath.length < 8) {
        dfs(
          startNode,
          edge.toNode,
          [...visitedPath, edge.toNode],
          [...edgePath, edge]
        );
      }
    }
  };

  for (const node of nodes) {
    dfs(node, node, [node], []);
  }

  let verdict: ArbitragePolicyVerdict = "POLICY_ALLOW";
  let allowedAsCb = true;
  let reason = "Acyclic transfer graph with clean internal CB provenance.";
  let error: StructuredError | undefined;

  if (detectedCycles.length > 0) {
    verdict = "POLICY_QUARANTINE_CYCLE";
    allowedAsCb = false;
    reason = `Detected ${detectedCycles.length} circular wash/arbitrage loop(s). Quarantined to prevent PEG_USD_MICRO vs. NCB spread exploitation.`;
    error = {
      code: ERR_ARBITRAGE_CYCLE_DETECTED,
      message: reason,
      details: {
        cycleCount: String(detectedCycles.length),
        primaryCycleNodes: detectedCycles[0]?.nodes.join(" -> ") ?? "",
      },
    };
  } else if (touchesExternalExchange || (hasCb && hasNcb) || timestampReorderingDetected) {
    verdict = "POLICY_FORCE_NCB_TAINT";
    allowedAsCb = false;
    reason = touchesExternalExchange
      ? "Path touches an external exchange node; forced irreversible NCB (TAINTED_EXCHANGE) classification."
      : hasCb && hasNcb
      ? "Mixed CB/NCB flow detected in acyclic batch; forced NCB taint across outbound hops."
      : "Timestamp reordering detected across sequential hops; downgraded to NCB conservatively.";
  }

  const body = {
    schema: "op-arbitrage-report/6.0" as const,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    verdict,
    allowedAsCb,
    pegUsdMicro: pegUsdMicro.toString(10),
    marketNcbUsdMicro: marketNcbUsdMicro.toString(10),
    spreadPerPiUsdMicro: spreadPerPiUsdMicro.toString(10),
    spreadBpsOverMarket: spreadBpsOverMarket.toString(10),
    edgeCount: input.edges.length,
    detectedCycles,
    timestampReorderingDetected,
    ...(error ? { error } : {}),
    reason,
  };

  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}
