import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  type BookStatus,
  ErrorCode,
  type ExportBook,
  type LogSessionBody,
  type Reading,
  type SessionItem,
  type SessionList,
  type Streak,
  type UpdateReadingBody,
  type UpdateSessionBody,
} from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';
import { localToday } from './domain/local-date.js';
import { Progress } from './domain/progress.js';
import { ReadingDateEdit, ReadingDateError } from './domain/reading-date-edit.js';
import {
  type LibraryState,
  type LifecycleChange,
  type LocalDate,
  type ReadingDates,
  ReadingLifecycle,
  ReadingLifecycleError,
} from './domain/reading-lifecycle.js';
import { decodeSessionCursor, encodeSessionCursor } from './domain/session-cursor.js';
import { SessionLedger, suggestFinish } from './domain/session-ledger.js';
import { sessionPages } from './domain/session-pages.js';
import { StreakCalculator } from './domain/streak-calculator.js';
import { ReadingRepository, type ReadingRef, type SessionRow } from './reading.repository.js';

/** A free status change (dropdown), or one of the named actions. */
export type StatusCommand =
  | { type: 'change'; target: BookStatus }
  | { type: 'finish' | 'abandon' | 'resume' | 'startOver' | 'reread' };

export type Transition = {
  userBookId: string;
  /** The stored status. The caller locks the UserBook row before reading it. */
  status: BookStatus;
  command: StatusCommand;
  /** The date in the user's time zone, from `today()`. */
  today: LocalDate;
};

function changesFor(state: LibraryState, command: StatusCommand, today: LocalDate) {
  switch (command.type) {
    case 'change':
      return ReadingLifecycle.changeStatus(state, command.target, today);
    case 'finish':
      return ReadingLifecycle.finish(state, today);
    case 'abandon':
      return ReadingLifecycle.abandon(state);
    case 'resume':
      return ReadingLifecycle.resume(state);
    case 'startOver':
      return ReadingLifecycle.startOver(state, today);
    case 'reread':
      return ReadingLifecycle.reread(state, today);
  }
}

export type AddForBook = {
  userBookId: string;
  status: BookStatus;
  /** The date in the user's time zone, from `today()`. */
  today: LocalDate;
  dates?: ReadingDates;
};

@Injectable()
export class ReadingService {
  private readonly logger = new Logger(ReadingService.name);

  constructor(@Inject(ReadingRepository) private readonly repo: ReadingRepository) {}

  /** The user's readings with their sessions, by userBook id, for the export (SPEC 57). */
  async forExport(userId: string): Promise<Map<string, ExportBook['readings']>> {
    const day = (date: Date | null): string | null => date?.toISOString().slice(0, 10) ?? null;
    const byBook = new Map<string, ExportBook['readings']>();
    for (const row of await this.repo.listForExport(userId)) {
      const list = byBook.get(row.userBookId) ?? [];
      byBook.set(row.userBookId, list);
      list.push({
        number: row.number,
        state: row.state,
        startedOn: day(row.startedOn),
        finishedOn: day(row.finishedOn),
        currentPage: row.currentPage,
        percentBp: row.percentBp,
        sessions: row.sessions.map((session) => ({
          localDate: session.localDate.toISOString().slice(0, 10),
          fromPage: session.fromPage,
          toPage: session.toPage,
          fromPercentBp: session.fromPercentBp,
          toPercentBp: session.toPercentBp,
          pagesRead: session.pagesRead,
        })),
      });
    }
    return byBook;
  }

  today(timeZone: string, now: Date = new Date()): LocalDate {
    return localToday(timeZone, now);
  }

  /** 400 READING_DATE_IN_FUTURE when a date is after `today`. Call it before writing anything. */
  assertNotInFuture(dates: ReadingDates, today: LocalDate): void {
    // YYYY-MM-DD strings sort like dates.
    if ([dates.startedOn, dates.finishedOn].some((date) => date && date > today)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.READING_DATE_IN_FUTURE);
    }
  }

  /**
   * Creates the readings of a book that enters the library. The caller writes the UserBook with
   * its status in the same transaction.
   */
  async addForBook(tx: PrismaTransaction, input: AddForBook): Promise<void> {
    const changes = ReadingLifecycle.add(input.status, input.today, input.dates);
    for (const change of changes) {
      if (change.type === 'CREATE_READING') {
        await this.repo.create(tx, input.userBookId, change.reading);
      }
    }
  }

  /**
   * Creates the finished readings of an imported `READ` book (SPEC 55), numbered from 1 in the
   * order given. A reading with no date stays undated.
   */
  async addImportedFinished(
    tx: PrismaTransaction,
    userBookId: string,
    readings: ReadonlyArray<{ finishedOn: LocalDate | null }>,
  ): Promise<void> {
    for (const [index, reading] of readings.entries()) {
      await this.repo.create(tx, userBookId, {
        number: index + 1,
        state: 'FINISHED',
        startedOn: null,
        finishedOn: reading.finishedOn,
        currentPage: null,
        percentBp: 10_000,
      });
    }
  }

  /**
   * Writes the reading changes of a status change or named action (SPEC 21). Returns the new
   * status for the caller to write in the same transaction, or null when nothing changes.
   * 409 INVALID_TRANSITION for an action from a wrong status.
   */
  async transition(tx: PrismaTransaction, input: Transition): Promise<BookStatus | null> {
    const { userBookId, status, command, today } = input;
    const readings = await this.repo.list(tx, userBookId);
    const state: LibraryState = {
      status,
      // Sessions arrive in M5.2: read the real value here then.
      readings: readings.map((reading) => ({ ...reading, hasSessions: false })),
    };

    let next: BookStatus | null = null;
    for (const change of this.decide(userBookId, state, command, today)) {
      switch (change.type) {
        case 'SET_STATUS':
          next = change.status;
          break;
        case 'CREATE_READING':
          await this.repo.create(tx, userBookId, change.reading);
          break;
        case 'UPDATE_READING':
          await this.repo.update(tx, userBookId, change.number, change.patch);
          break;
        case 'DELETE_READING':
          await this.repo.delete(tx, userBookId, change.number);
          break;
      }
    }
    return next;
  }

  private decide(
    userBookId: string,
    state: LibraryState,
    command: StatusCommand,
    today: LocalDate,
  ): LifecycleChange[] {
    try {
      return changesFor(state, command, today);
    } catch (error) {
      if (!(error instanceof ReadingLifecycleError)) throw error;
      if (error.code === 'INVALID_TRANSITION') {
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.INVALID_TRANSITION);
      }
      // A service bug or damaged data: stays a 500, with the book to look at.
      this.logger.error(`Inconsistent readings for userBook ${userBookId}: ${error.message}`);
      throw error;
    }
  }

  /**
   * Finished readings per book ("Read ×N"). Books without one have no entry. Pass `tx` to count
   * inside a transaction.
   */
  async countFinished(userBookIds: string[], tx?: PrismaTransaction): Promise<Map<string, number>> {
    if (userBookIds.length === 0) return new Map();
    return this.repo.countFinished(userBookIds, tx);
  }

  /** Every reading of a book, as the transaction that holds the book sees it. */
  readingsInTransaction(tx: PrismaTransaction, userBookId: string) {
    return this.repo.list(tx, userBookId);
  }

  /**
   * A position as the saved edition counts it: percent, plus the page when it has a page count.
   * Same 422 codes as a session.
   */
  position(
    body: { page?: number | undefined; percentBp?: number | undefined },
    pageCount: number | null,
  ): { page: number | null; percentBp: number } {
    const { page, percentBp } = progressOf(body, pageCount);
    return { page, percentBp };
  }

  // ---- Sessions (SPEC 26). Every method runs in the caller's transaction, with the UserBook locked.

  /**
   * Logs the new position on the open reading. `pageCount` is the saved edition's. 409
   * NO_OPEN_READING without one; 422 PAGE_COUNT_UNKNOWN / PROGRESS_OUT_OF_RANGE for a bad page.
   */
  async logSession(
    tx: PrismaTransaction,
    input: {
      userBookId: string;
      userId: string;
      body: LogSessionBody;
      pageCount: number | null;
      today: LocalDate;
    },
  ): Promise<SessionOutcome> {
    const { userBookId, userId, body, pageCount, today } = input;
    const localDate = body.localDate ?? today;
    this.assertNotInFuture({ startedOn: localDate }, today);
    const reading = await this.repo.findOpen(tx, userBookId);
    if (!reading) throw new ApiException(HttpStatus.CONFLICT, ErrorCode.NO_OPEN_READING);
    const to = progressOf(body, pageCount);
    const id = await this.repo.createSession(tx, {
      readingId: reading.id,
      userId,
      localDate,
      pageCount,
      toPage: to.page,
      toPercentBp: to.percentBp,
    });
    return this.settle(tx, reading.id, id, pageCount);
  }

  /** Edits a session: its date, its position, or both. 404 for a missing or foreign session. */
  async updateSession(
    tx: PrismaTransaction,
    input: {
      userId: string;
      sessionId: string;
      body: UpdateSessionBody;
      pageCount: number | null;
      today: LocalDate;
    },
  ): Promise<SessionOutcome> {
    const { userId, sessionId, body, pageCount, today } = input;
    if (body.localDate !== undefined) this.assertNotInFuture({ startedOn: body.localDate }, today);
    const session = await this.requireSession(tx, userId, sessionId);
    const patch: Parameters<ReadingRepository['updateSession']>[2] = {};
    if (body.localDate !== undefined) patch.localDate = body.localDate;
    if (body.page !== undefined || body.percentBp !== undefined) {
      // The scale the session was logged in: an edition change never rewrites history.
      const to = progressOf(body, session.pageCount);
      patch.toPage = to.page;
      patch.toPercentBp = to.percentBp;
    }
    await this.repo.updateSession(tx, sessionId, patch);
    return this.settle(tx, session.reading.id, sessionId, pageCount);
  }

  /** Deletes a session; the reading goes back to the position of the one before it. */
  async deleteSession(
    tx: PrismaTransaction,
    input: { userId: string; sessionId: string; pageCount: number | null },
  ): Promise<void> {
    const session = await this.requireSession(tx, input.userId, input.sessionId);
    await this.repo.deleteSession(tx, input.sessionId);
    await this.recompute(tx, session.reading, input.pageCount);
  }

  /** The id of the book a session of the user belongs to. 404 for a missing or foreign one. */
  async bookOfSession(userId: string, sessionId: string): Promise<string> {
    const userBookId = await this.repo.findSessionBookId(userId, sessionId);
    if (userBookId === null) throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    return userBookId;
  }

  // ---- Reading history (SPEC 28).

  /** Every reading of a book, highest number first. The caller checks that the book is the user's. */
  async listReadings(userBookId: string): Promise<Reading[]> {
    return this.repo.readingsOf(userBookId);
  }

  /** The id of the book a reading of the user belongs to. 404 for a missing or foreign one. */
  async bookOfReading(userId: string, readingId: string): Promise<string> {
    const userBookId = await this.repo.findReadingBookId(userId, readingId);
    if (userBookId === null) throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    return userBookId;
  }

  /**
   * Edits the dates of a reading, in the caller's transaction with the UserBook locked. 400
   * READING_DATE_IN_FUTURE / READING_DATES_ORDER, 422 FINISHED_DATE_NOT_ALLOWED.
   */
  async updateReadingDates(
    tx: PrismaTransaction,
    input: { userId: string; readingId: string; body: UpdateReadingBody; today: LocalDate },
  ): Promise<Reading> {
    const { userId, readingId, body, today } = input;
    const reading = await this.repo.findReadingOf(tx, userId, readingId);
    if (!reading) throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    let dates;
    try {
      dates = ReadingDateEdit.apply({ reading, patch: body, today });
    } catch (error) {
      if (!(error instanceof ReadingDateError)) throw error;
      switch (error.code) {
        case 'READING_DATE_IN_FUTURE':
          throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.READING_DATE_IN_FUTURE);
        case 'READING_DATES_ORDER':
          throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.READING_DATES_ORDER);
        case 'FINISHED_DATE_NOT_ALLOWED':
          throw new ApiException(
            HttpStatus.UNPROCESSABLE_ENTITY,
            ErrorCode.FINISHED_DATE_NOT_ALLOWED,
          );
      }
    }
    return this.repo.setDates(tx, readingId, dates);
  }

  /** One page of the sessions of a book, newest first. 400 INVALID_CURSOR for a bad cursor. */
  async listSessions(
    userBookId: string,
    query: { cursor?: string; limit: number },
  ): Promise<SessionList> {
    let after = null;
    if (query.cursor !== undefined) {
      after = decodeSessionCursor(query.cursor);
      if (!after) throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.INVALID_CURSOR);
    }
    const rows = await this.repo.listForBook(userBookId, after, query.limit);
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: page.map(toItem),
      nextCursor:
        rows.length > query.limit && last
          ? encodeSessionCursor({
              localDate: last.localDate,
              createdAt: last.createdAt,
              id: last.id,
            })
          : null,
    };
  }

  /**
   * Pages read in the sessions of a date range, archived books included (SPEC 29, SPEC 36).
   * Editions are not reading data: the caller answers the page counts of the books asked for.
   */
  async pagesReadBetween(
    userId: string,
    from: LocalDate,
    to: LocalDate,
    pageCountsOf: (userBookIds: string[]) => Promise<Map<string, number | null>>,
  ): Promise<number> {
    const sessions = await this.repo.sessionsBetween(userId, from, to);
    const withoutPages = sessions.filter((row) => row.pagesRead === null);
    const pageCounts = await pageCountsOf([...new Set(withoutPages.map((row) => row.userBookId))]);
    return sessions.reduce(
      (sum, row) => sum + sessionPages(row, pageCounts.get(row.userBookId) ?? null),
      0,
    );
  }

  /** Days of a date range with at least one session. */
  async daysReadBetween(userId: string, from: LocalDate, to: LocalDate): Promise<number> {
    const dates = await this.repo.sessionDates(userId);
    return dates.filter((date) => date >= from && date <= to).length;
  }

  /** Readings finished in a date range, rereads included, archived books included (SPEC 29). */
  finishedBetween(userId: string, from: LocalDate, to: LocalDate): Promise<number> {
    return this.repo.countFinishedBetween(userId, from, to);
  }

  /** Streak of a user from every session they logged. */
  async streak(userId: string, today: LocalDate, tx?: PrismaTransaction): Promise<Streak> {
    return StreakCalculator.calculate(await this.repo.sessionDates(userId, tx), today);
  }

  /**
   * Edition change (SPEC 26): the open and the abandoned readings with progress keep their place in the book
   * (the percent) and take the page of the new page count. Finished readings and sessions stay.
   */
  async convertForEdition(
    tx: PrismaTransaction,
    userBookId: string,
    pageCount: number | null,
  ): Promise<void> {
    for (const reading of await this.repo.list(tx, userBookId)) {
      if (reading.state === 'FINISHED') continue;
      // No progress yet: nothing to convert, and the page stays empty.
      if (reading.currentPage === null && reading.percentBp === 0) continue;
      const converted = Progress.fromPercent(reading.percentBp, pageCount);
      await this.repo.update(tx, userBookId, reading.number, { currentPage: converted.page });
    }
  }

  private async requireSession(tx: PrismaTransaction, userId: string, sessionId: string) {
    const session = await this.repo.findSession(tx, userId, sessionId);
    if (!session) throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    return session;
  }

  /** Recomputes the reading after a write and answers for the session `sessionId`. */
  private async settle(
    tx: PrismaTransaction,
    readingId: string,
    sessionId: string,
    pageCount: number | null,
  ): Promise<SessionOutcome> {
    const reading = await this.recompute(tx, await this.repo.findReading(tx, readingId), pageCount);
    return {
      session: toItem(await this.repo.sessionRow(tx, sessionId)),
      reading: {
        number: reading.number,
        percentBp: reading.percentBp,
        currentPage: reading.currentPage,
        pageCount,
      },
      suggestFinish: reading.state === 'IN_PROGRESS' && suggestFinish(reading.percentBp),
    };
  }

  /**
   * Derives the range of every session of the reading, and moves an in-progress reading to the
   * position of its last session (or back to the start with no sessions). Returns the reading.
   */
  private async recompute(
    tx: PrismaTransaction,
    reading: ReadingRef,
    pageCount: number | null,
  ): Promise<ReadingRef> {
    const { rows, position } = SessionLedger.apply(await this.repo.sessionsOf(tx, reading.id));
    await this.repo.writeLedger(tx, rows);
    if (reading.state !== 'IN_PROGRESS') return reading;
    const last = rows.at(-1);
    const next = position
      ? {
          percentBp: position.percentBp,
          // The page of the current edition: a session logged in another scale is converted.
          currentPage:
            last && last.pageCount === pageCount
              ? position.currentPage
              : Progress.fromPercent(position.percentBp, pageCount).page,
        }
      : { percentBp: 0, currentPage: null };
    await this.repo.setProgress(tx, reading.id, next);
    return { ...reading, ...next };
  }
}

/** What a session write answers; the caller adds the streak. */
export type SessionOutcome = {
  session: SessionItem;
  reading: {
    number: number;
    percentBp: number;
    currentPage: number | null;
    pageCount: number | null;
  };
  suggestFinish: boolean;
};

const toItem = (row: SessionRow): SessionItem => ({
  id: row.id,
  readingNumber: row.readingNumber,
  localDate: row.localDate,
  fromPage: row.fromPage,
  toPage: row.toPage,
  fromPercentBp: row.fromPercentBp,
  toPercentBp: row.toPercentBp,
  pagesRead: row.pagesRead,
});

/** The position a body names, in the given page count. 422 when a page cannot be used. */
function progressOf(
  body: { page?: number; percentBp?: number },
  pageCount: number | null,
): Progress {
  if (body.page !== undefined) {
    if (pageCount === null)
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.PAGE_COUNT_UNKNOWN);
    if (body.page > pageCount) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.PROGRESS_OUT_OF_RANGE);
    }
    return Progress.fromPage(body.page, pageCount);
  }
  return Progress.fromPercent(body.percentBp ?? 0, pageCount);
}
