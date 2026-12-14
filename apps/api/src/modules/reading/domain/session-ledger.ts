import { Progress } from './progress.js';
import type { LocalDate } from './reading-lifecycle.js';

const COMPLETE_BP = 10_000;

/** What a session stores of its own: where the reader got to. The rest is derived. */
export type LedgerSession = {
  id: string;
  localDate: LocalDate;
  /** Tie-break for sessions on the same date, in milliseconds. */
  createdAt: number;
  /** The page count of the edition when it was logged. */
  pageCount: number | null;
  toPercentBp: number;
  toPage: number | null;
};

export type LedgerRow = LedgerSession & {
  fromPercentBp: number;
  fromPage: number | null;
  pagesRead: number | null;
};

export type LedgerResult = {
  /** Oldest first: by date, then creation time, then id. */
  rows: LedgerRow[];
  /** Where the reading stands: the `to` of the last row, or null with no sessions. */
  position: { percentBp: number; currentPage: number | null } | null;
};

/**
 * The sessions of one reading (SPEC 26). Each session starts where the one before it ended (0 for
 * the first); the page of that start uses the session's own page count, so `pagesRead` is always
 * in one scale, even after an edition change. Pure: no Nest or Prisma imports.
 */
export class SessionLedger {
  static apply(sessions: readonly LedgerSession[]): LedgerResult {
    const ordered = [...sessions].sort(
      (a, b) =>
        a.localDate.localeCompare(b.localDate) ||
        a.createdAt - b.createdAt ||
        a.id.localeCompare(b.id),
    );
    let previousBp = 0;
    const rows = ordered.map((session): LedgerRow => {
      const from = Progress.fromPercent(previousBp, session.pageCount);
      const pagesRead =
        session.toPage !== null && session.pageCount !== null
          ? Progress.fromPage(session.toPage, session.pageCount).pagesSince(from)
          : null;
      previousBp = session.toPercentBp;
      return { ...session, fromPercentBp: from.percentBp, fromPage: from.page, pagesRead };
    });
    const last = rows.at(-1);
    return {
      rows,
      position: last ? { percentBp: last.toPercentBp, currentPage: last.toPage } : null,
    };
  }
}

/** True when the reading is at the end of the book: the UI then asks "Did you finish it?". */
export function suggestFinish(percentBp: number): boolean {
  return percentBp >= COMPLETE_BP;
}
