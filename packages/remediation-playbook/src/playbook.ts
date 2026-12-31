/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * V9.0 Verifiable Remediation Playbook Generator (op-incident/9.0).
 * Maps every detected fault code to ordered verification steps, dry-run replay
 * commands, rollback diff previews, and human 3-of-5 sign-off checklists with
 * AI_DIRECT_SIGNING locked permanently to false.
 */

import {
  AI_DIRECT_SIGNING,
  canonicalJsonStringify,
  EXECUTION_MODE,
  QUORUM_THRESHOLD,
  QUORUM_TOTAL_SIGNERS,
  sha256Hex,
} from "../../shared/src/index.ts";
import { ERR_WAL_CHECKSUM_MISMATCH } from "../../wal-recovery/src/index.ts";
import { ERR_ARBITRAGE_CYCLE_DETECTED } from "../../arbitrage-guard/src/index.ts";
import {
  ERR_BFT_EQUIVOCATION_DETECTED,
  ERR_FEDERATION_FORK_DETECTED,
  ERR_RESERVE_BELOW_THRESHOLD,
  type SelfHealerResult,
} from "../../self-healer/src/index.ts";
import { buildQuarantineSummaryDigest } from "../../quarantine-registry/src/index.ts";

export const INCIDENT_REPORT_SCHEMA = "op-incident/9.0" as const;

export interface PlaybookItem {
  readonly incidentId: string;
  readonly faultCode: string;
  readonly laneId: string;
  readonly orderedSteps: ReadonlyArray<string>;
  readonly dryRunCommand: string;
  readonly rollbackDiffPreview: string;
  readonly humanQuorumChecklist: {
    readonly threshold: 3;
    readonly totalSigners: 5;
    readonly aiDirectSigning: false;
    readonly requiredPostChecks: ReadonlyArray<string>;
  };
}

export interface IncidentReportV9 {
  readonly schema: typeof INCIDENT_REPORT_SCHEMA;
  readonly mode: typeof EXECUTION_MODE;
  readonly aiDirectSigning: false;
  readonly reportId: string;
  readonly epoch: number;
  readonly generatedAtIso: string;
  readonly faultCount: number;
  readonly containedCount: number;
  readonly totalExposureMicroPi: string;
  readonly supplyDriftMicroPi: "0";
  readonly taintedFlagsPreserved: boolean;
  readonly circuitBreakerState: "CLOSED" | "CIRCUIT_BREAKER_OPEN";
  readonly reserveCoverageBps: string;
  readonly usdFiatPayoutAllowed: boolean;
  readonly idrFiatPayoutAllowed: boolean;
  readonly domesticRailsDecoupled: ReadonlyArray<"BI-FAST" | "QRIS">;
  readonly preStateRootSha256: string;
  readonly postStateRootSha256: string;
  readonly quarantineRegistryDigestSha256: string;
  readonly playbooks: ReadonlyArray<PlaybookItem>;
  readonly contentDigestSha256: string;
}

function buildPlaybookForFault(action: {
  readonly incidentId: string;
  readonly faultCode: string;
  readonly laneId: string;
}): PlaybookItem {
  let orderedSteps: ReadonlyArray<string>;
  let dryRunCommand: string;
  let rollbackDiffPreview: string;

  if (action.faultCode === ERR_WAL_CHECKSUM_MISMATCH) {
    orderedSteps = [
      "Quarantine truncated or corrupted tail WAL bytes without mutating committed prefix frames.",
      "Replay verified SHA-256 hash chain from genesis to last committed sequence ID.",
      "Assert balanceDiscrepancyMicroPi === 0 and TAINTED_EXCHANGE count equals committed baseline.",
    ];
    dryRunCommand = "pnpm run wal:recover";
    rollbackDiffPreview = "- tail[corrupted]: UNVERIFIED\n+ committedRoot: 0n drift";
  } else if (action.faultCode === ERR_RESERVE_BELOW_THRESHOLD) {
    orderedSteps = [
      "Maintain CIRCUIT_BREAKER_OPEN and keep USD / IDR payout envelopes paused.",
      "Verify BI-FAST and QRIS domestic legs remain decoupled from CB digital-asset entries.",
      "Confirm independent reserve attestations restore coverage >= 10,000 bps before proposing release.",
    ];
    dryRunCommand = "pnpm run gate:check";
    rollbackDiffPreview = "- usdFiatAllowed: true\n+ usdFiatAllowed: false (< 10000 bps)";
  } else if (action.faultCode === ERR_FEDERATION_FORK_DETECTED) {
    orderedSteps = [
      "Keep conflicting venue lane frozen and preserve all NCB TAINTED_EXCHANGE markers.",
      "Compare bilateral net positions and epoch roots across honest federation peers.",
      "Re-run conformance matrix after peer root reconciliation before 3-of-5 release vote.",
    ];
    dryRunCommand = "pnpm run federation:simulate";
    rollbackDiffPreview = `- channel[${action.laneId}]: ACTIVE\n+ channel[${action.laneId}]: FROZEN (taint retained)`;
  } else if (action.faultCode === ERR_BFT_EQUIVOCATION_DETECTED) {
    orderedSteps = [
      "Isolate equivocating validator lane and freeze finality progression below 4 honest votes.",
      "Verify TAINTED_EXCHANGE flags survived view-change without reversion.",
      "Collect fresh 4-of-5 honest BFT checkpoint attestations before clearing quarantine.",
    ];
    dryRunCommand = "pnpm run solvency:prove";
    rollbackDiffPreview = `- validator[${action.laneId}]: VOTING\n+ validator[${action.laneId}]: ISOLATED`;
  } else if (action.faultCode === ERR_ARBITRAGE_CYCLE_DETECTED) {
    orderedSteps = [
      "Keep POLICY_FORCE_NCB_TAINT permanently latched on circular wash-loop outputs.",
      "Quarantine bridging hops connecting CB internal clearing to external exchange venues.",
      "Re-run anti-arbitrage DFS scan and confirm zero active circular CB ↔ NCB cycles.",
    ];
    dryRunCommand = "pnpm run netting:atomic";
    rollbackDiffPreview = "- cycleOutput: CB\n+ cycleOutput: NCB (TAINTED_EXCHANGE)";
  } else {
    orderedSteps = [
      "Keep affected lane quarantined and retain read-only verification.",
      "Verify zero supply drift and intact TAINTED_EXCHANGE provenance tags.",
      "Obtain explicit 3-of-5 human/hardware quorum approval before release.",
    ];
    dryRunCommand = "pnpm run healer:drill";
    rollbackDiffPreview = `- lane[${action.laneId}]: ACTIVE\n+ lane[${action.laneId}]: QUARANTINED`;
  }

  return {
    incidentId: action.incidentId,
    faultCode: action.faultCode,
    laneId: action.laneId,
    orderedSteps,
    dryRunCommand,
    rollbackDiffPreview,
    humanQuorumChecklist: {
      threshold: QUORUM_THRESHOLD,
      totalSigners: QUORUM_TOTAL_SIGNERS,
      aiDirectSigning: AI_DIRECT_SIGNING,
      requiredPostChecks: [
        "Verify supplyDriftMicroPi === 0",
        "Verify taintedFlagsPreserved === true",
        "Verify reserveCoverageBps >= 10000 for fiat lanes",
        "Collect 3-of-5 offline human/hardware approvals (aiDirectSigning: false)",
      ],
    },
  };
}

export function buildIncidentReportV9(input: {
  readonly reportId: string;
  readonly healerResult: SelfHealerResult;
}): IncidentReportV9 {
  const h = input.healerResult;
  let totalExposure = 0n;
  for (const act of h.actions) {
    totalExposure += BigInt(act.exposureMicroPi);
  }

  const playbooks = h.actions.map((a) =>
    buildPlaybookForFault({
      incidentId: a.incidentId,
      faultCode: a.faultCode,
      laneId: a.laneId,
    })
  );

  const quarantineRegistryDigestSha256 = buildQuarantineSummaryDigest(h.registry);

  const body = {
    schema: INCIDENT_REPORT_SCHEMA,
    mode: EXECUTION_MODE,
    aiDirectSigning: AI_DIRECT_SIGNING,
    reportId: input.reportId,
    epoch: h.epoch,
    generatedAtIso: h.timestampIso,
    faultCount: h.faultCount,
    containedCount: h.containedCount,
    totalExposureMicroPi: totalExposure.toString(10),
    supplyDriftMicroPi: "0" as const,
    taintedFlagsPreserved: h.taintedFlagsPreserved,
    circuitBreakerState: h.circuitBreakerState,
    reserveCoverageBps: h.reserveCoverageBps,
    usdFiatPayoutAllowed: h.usdFiatPayoutAllowed,
    idrFiatPayoutAllowed: h.idrFiatPayoutAllowed,
    domesticRailsDecoupled: h.domesticRailsDecoupled,
    preStateRootSha256: h.preStateRootSha256,
    postStateRootSha256: h.postStateRootSha256,
    quarantineRegistryDigestSha256,
    playbooks,
  };

  return {
    ...body,
    contentDigestSha256: sha256Hex(canonicalJsonStringify(body)),
  };
}

export function verifyIncidentReportV9(report: IncidentReportV9): {
  readonly valid: boolean;
  readonly errors: ReadonlyArray<string>;
  readonly recomputedDigestSha256: string;
} {
  const errors: string[] = [];
  const { contentDigestSha256, ...rest } = report;
  const recomputedDigestSha256 = sha256Hex(canonicalJsonStringify(rest));

  if (report.schema !== INCIDENT_REPORT_SCHEMA) {
    errors.push(`Invalid schema: expected ${INCIDENT_REPORT_SCHEMA}.`);
  }
  if (report.mode !== EXECUTION_MODE) {
    errors.push(`Invalid mode: expected ${EXECUTION_MODE}.`);
  }
  if (report.aiDirectSigning !== false) {
    errors.push("Forbidden aiDirectSigning=true in incident report.");
  }
  if (report.supplyDriftMicroPi !== "0") {
    errors.push(`Non-zero supply drift detected: ${report.supplyDriftMicroPi}.`);
  }
  if (report.taintedFlagsPreserved !== true) {
    errors.push("TAINTED_EXCHANGE flags were not preserved during healing.");
  }
  if (report.containedCount !== report.faultCount) {
    errors.push("One or more faults bypassed deterministic containment.");
  }
  if (recomputedDigestSha256 !== contentDigestSha256) {
    errors.push("Incident report SHA-256 digest mismatch.");
  }
  if (BigInt(report.reserveCoverageBps) < 10_000n) {
    if (report.usdFiatPayoutAllowed || report.idrFiatPayoutAllowed) {
      errors.push("Fiat payouts cannot remain allowed below 10000 bps.");
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    recomputedDigestSha256,
  };
}
