/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * Layer 3 — Dual-Book Double-Entry Ledger Engine.
 * Maintains strictly isolated CB and NCB books in BigInt micro-units.
 * Enforces sum(debits) === sum(credits) on every posting and rejects negative
 * amounts, zero-value empty entries, or mixed-book entries.
 */

import {
  OrionParityError,
  type ProvenanceClass,
  sha256Hex,
} from "../../shared/src/index.ts";

export type EntrySide = "DEBIT" | "CREDIT";

export interface JournalLineInput {
  readonly accountCode: string;
  readonly book: ProvenanceClass;
  readonly side: EntrySide;
  readonly amountMicroPi: bigint;
}

export interface JournalLine {
  readonly accountCode: string;
  readonly book: ProvenanceClass;
  readonly side: EntrySide;
  readonly amountMicroPi: string;
}

export interface JournalEntry {
  readonly entryId: string;
  readonly book: ProvenanceClass;
  readonly epoch: number;
  readonly memo: string;
  readonly timestampIso: string;
  readonly lines: ReadonlyArray<JournalLine>;
  readonly totalDebitsMicroPi: string;
  readonly totalCreditsMicroPi: string;
  readonly entryHash: string;
}

export interface BookTrialBalance {
  readonly book: ProvenanceClass;
  readonly totalDebitsMicroPi: bigint;
  readonly totalCreditsMicroPi: bigint;
  readonly balanced: boolean;
  readonly accountNetMicroPi: Readonly<Record<string, bigint>>;
}

export interface DualLedgerState {
  readonly nextSeq: number;
  readonly entries: ReadonlyArray<JournalEntry>;
}

export interface DualLedgerSnapshot {
  readonly nextSeq: number;
  readonly entries: ReadonlyArray<JournalEntry>;
}

export function createDualLedgerState(): DualLedgerState {
  return {
    nextSeq: 1,
    entries: [],
  };
}

export function postJournalEntry(
  state: DualLedgerState,
  input: {
    readonly book: ProvenanceClass;
    readonly epoch: number;
    readonly memo: string;
    readonly lines: ReadonlyArray<JournalLineInput>;
    readonly timestampIso?: string;
  }
): DualLedgerState {
  if (input.lines.length < 2) {
    throw new OrionParityError(
      "ERR_LEDGER_INSUFFICIENT_LINES",
      "A double-entry journal posting requires at least 2 lines (debit and credit)."
    );
  }

  let totalDebits = 0n;
  let totalCredits = 0n;
  const normalizedLines: JournalLine[] = [];

  for (const line of input.lines) {
    if (line.book !== input.book) {
      throw new OrionParityError(
        "ERR_LEDGER_MIXED_BOOK",
        `Mixed-book posting rejected: line account "${line.accountCode}" belongs to ${line.book}, expected ${input.book}.`,
        { accountCode: line.accountCode, expectedBook: input.book, receivedBook: line.book }
      );
    }
    if (!line.accountCode.startsWith(`${input.book}:`)) {
      throw new OrionParityError(
        "ERR_LEDGER_ACCOUNT_NAMESPACE",
        `Account "${line.accountCode}" must use the isolated "${input.book}:" namespace prefix.`,
        { accountCode: line.accountCode, book: input.book }
      );
    }
    if (line.amountMicroPi <= 0n) {
      throw new OrionParityError(
        "ERR_LEDGER_INVALID_AMOUNT",
        "Journal line amountMicroPi must be strictly positive (negative and zero lines are rejected).",
        { accountCode: line.accountCode, amountMicroPi: line.amountMicroPi.toString(10) }
      );
    }
    if (line.side === "DEBIT") {
      totalDebits += line.amountMicroPi;
    } else {
      totalCredits += line.amountMicroPi;
    }
    normalizedLines.push({
      accountCode: line.accountCode,
      book: line.book,
      side: line.side,
      amountMicroPi: line.amountMicroPi.toString(10),
    });
  }

  if (totalDebits !== totalCredits) {
    throw new OrionParityError(
      "ERR_LEDGER_UNBALANCED",
      `Unbalanced journal entry rejected: debits (${totalDebits.toString(10)}) !== credits (${totalCredits.toString(10)}).`,
      {
        totalDebitsMicroPi: totalDebits.toString(10),
        totalCreditsMicroPi: totalCredits.toString(10),
      }
    );
  }

  const entryId = `JRN-${input.book}-${String(state.nextSeq).padStart(5, "0")}`;
  const timestampIso = input.timestampIso ?? new Date().toISOString();
  const prevHash = state.entries[state.entries.length - 1]?.entryHash ?? "0".repeat(64);
  const entryHash = sha256Hex(
    `${prevHash}|${entryId}|${input.book}|${input.epoch}|${totalDebits.toString(10)}|${JSON.stringify(normalizedLines)}`
  );

  const entry: JournalEntry = {
    entryId,
    book: input.book,
    epoch: input.epoch,
    memo: input.memo,
    timestampIso,
    lines: normalizedLines,
    totalDebitsMicroPi: totalDebits.toString(10),
    totalCreditsMicroPi: totalCredits.toString(10),
    entryHash,
  };

  return {
    nextSeq: state.nextSeq + 1,
    entries: [...state.entries, entry],
  };
}

export function computeBookTrialBalance(
  state: DualLedgerState,
  book: ProvenanceClass
): BookTrialBalance {
  let totalDebits = 0n;
  let totalCredits = 0n;
  const accountNet: Record<string, bigint> = {};

  for (const entry of state.entries) {
    if (entry.book !== book) continue;
    for (const line of entry.lines) {
      const amt = BigInt(line.amountMicroPi);
      const current = accountNet[line.accountCode] ?? 0n;
      if (line.side === "DEBIT") {
        totalDebits += amt;
        accountNet[line.accountCode] = current + amt;
      } else {
        totalCredits += amt;
        accountNet[line.accountCode] = current - amt;
      }
    }
  }

  return {
    book,
    totalDebitsMicroPi: totalDebits,
    totalCreditsMicroPi: totalCredits,
    balanced: totalDebits === totalCredits,
    accountNetMicroPi: accountNet,
  };
}

export function verifyDualLedgerIntegrity(state: DualLedgerState): {
  readonly valid: boolean;
  readonly cbBalanced: boolean;
  readonly ncbBalanced: boolean;
  readonly chainValid: boolean;
  readonly error?: string;
} {
  let prevHash = "0".repeat(64);
  for (const entry of state.entries) {
    const expectedHash = sha256Hex(
      `${prevHash}|${entry.entryId}|${entry.book}|${entry.epoch}|${entry.totalDebitsMicroPi}|${JSON.stringify(entry.lines)}`
    );
    if (expectedHash !== entry.entryHash) {
      return {
        valid: false,
        cbBalanced: false,
        ncbBalanced: false,
        chainValid: false,
        error: `Hash chain break detected at ${entry.entryId}.`,
      };
    }
    let entryDr = 0n;
    let entryCr = 0n;
    for (const line of entry.lines) {
      if (line.book !== entry.book) {
        return {
          valid: false,
          cbBalanced: false,
          ncbBalanced: false,
          chainValid: true,
          error: `Cross-book contamination detected inside ${entry.entryId}.`,
        };
      }
      const amt = BigInt(line.amountMicroPi);
      if (amt <= 0n) {
        return {
          valid: false,
          cbBalanced: false,
          ncbBalanced: false,
          chainValid: true,
          error: `Non-positive amount detected inside ${entry.entryId}.`,
        };
      }
      if (line.side === "DEBIT") entryDr += amt;
      else entryCr += amt;
    }
    if (entryDr !== entryCr) {
      return {
        valid: false,
        cbBalanced: false,
        ncbBalanced: false,
        chainValid: true,
        error: `Unbalanced entry ${entry.entryId}.`,
      };
    }
    prevHash = entry.entryHash;
  }

  const cb = computeBookTrialBalance(state, "CB");
  const ncb = computeBookTrialBalance(state, "NCB");
  return {
    valid: cb.balanced && ncb.balanced,
    cbBalanced: cb.balanced,
    ncbBalanced: ncb.balanced,
    chainValid: true,
  };
}

export function seedDefaultDualLedger(): DualLedgerState {
  let ledger = createDualLedgerState();
  ledger = postJournalEntry(ledger, {
    book: "CB",
    epoch: 1,
    memo: "Genesis CB merchant ecosystem settlement pool (sandbox simulation)",
    timestampIso: "2026-12-31T00:00:00.000Z",
    lines: [
      { accountCode: "CB:TREASURY_VAULT", book: "CB", side: "DEBIT", amountMicroPi: 12_500_000n },
      { accountCode: "CB:MERCHANT_CLEARING", book: "CB", side: "CREDIT", amountMicroPi: 12_500_000n },
    ],
  });
  ledger = postJournalEntry(ledger, {
    book: "CB",
    epoch: 2,
    memo: "Internal ecosystem goods clearing (LOCKED_INTERNAL)",
    timestampIso: "2026-12-31T00:15:00.000Z",
    lines: [
      { accountCode: "CB:MERCHANT_CLEARING", book: "CB", side: "DEBIT", amountMicroPi: 2_000_000n },
      { accountCode: "CB:SETTLED_COMMERCE", book: "CB", side: "CREDIT", amountMicroPi: 2_000_000n },
    ],
  });
  ledger = postJournalEntry(ledger, {
    book: "NCB",
    epoch: 2,
    memo: "External exchange market liquidity quarantine book (TAINTED_EXCHANGE)",
    timestampIso: "2026-12-31T00:30:00.000Z",
    lines: [
      { accountCode: "NCB:EXCHANGE_ESCROW", book: "NCB", side: "DEBIT", amountMicroPi: 4_750_000n },
      { accountCode: "NCB:OPEN_MARKET_FLOAT", book: "NCB", side: "CREDIT", amountMicroPi: 4_750_000n },
    ],
  });
  return ledger;
}
