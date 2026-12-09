import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { type BookStatus, ErrorCode } from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';
import { localToday } from './domain/local-date.js';
import {
  type LibraryState,
  type LifecycleChange,
  type LocalDate,
  type ReadingDates,
  ReadingLifecycle,
  ReadingLifecycleError,
} from './domain/reading-lifecycle.js';
import { ReadingRepository } from './reading.repository.js';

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
}
