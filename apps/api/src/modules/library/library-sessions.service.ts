import { EventEmitter2 } from '@nestjs/event-emitter';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  ErrorCode,
  type LogSessionBody,
  type SessionList,
  type SessionListQuery,
  type SessionWrite,
  type UpdateSessionBody,
} from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import { emitLibraryChanged } from '../../common/events/library-changed.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';
import type { AuthUser } from '../auth/index.js';
import { ReadingService } from '../reading/reading.service.js';
import { LibraryRepository } from './library.repository.js';

const notFound = () => new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);

/**
 * Reading sessions of the session user's books (SPEC 26). It lives here because it owns the
 * `UserBook` row lock; the rules are in `ReadingService`. 404 for a missing, foreign or archived
 * book or session, so the answer never says that another user's data exists.
 */
@Injectable()
export class LibrarySessionsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(LibraryRepository) private readonly repo: LibraryRepository,
    @Inject(ReadingService) private readonly readings: ReadingService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  async list(user: AuthUser, userBookId: string, query: SessionListQuery): Promise<SessionList> {
    if ((await this.repo.findActiveWorkId(user.id, userBookId)) === null) throw notFound();
    return this.readings.listSessions(userBookId, query);
  }

  log(user: AuthUser, userBookId: string, body: LogSessionBody): Promise<SessionWrite> {
    const today = this.readings.today(user.timeZone);
    return this.locked(user, userBookId, async (tx, pageCount) => ({
      ...(await this.readings.logSession(tx, {
        userBookId,
        userId: user.id,
        body,
        pageCount,
        today,
      })),
      streak: await this.readings.streak(user.id, today, tx),
    }));
  }

  async update(user: AuthUser, sessionId: string, body: UpdateSessionBody): Promise<SessionWrite> {
    const userBookId = await this.readings.bookOfSession(user.id, sessionId);
    const today = this.readings.today(user.timeZone);
    return this.locked(user, userBookId, async (tx, pageCount) => ({
      ...(await this.readings.updateSession(tx, {
        userId: user.id,
        sessionId,
        body,
        pageCount,
        today,
      })),
      streak: await this.readings.streak(user.id, today, tx),
    }));
  }

  async remove(user: AuthUser, sessionId: string): Promise<void> {
    const userBookId = await this.readings.bookOfSession(user.id, sessionId);
    await this.locked(user, userBookId, (tx, pageCount) =>
      this.readings.deleteSession(tx, { userId: user.id, sessionId, pageCount }),
    );
  }

  /**
   * Runs a write in a transaction that holds the book row, with the page count of its edition,
   * and announces it once committed.
   */
  private async locked<T>(
    user: AuthUser,
    userBookId: string,
    work: (tx: PrismaTransaction, pageCount: number | null) => Promise<T>,
  ): Promise<T> {
    const result = await this.prisma.$transaction(async (tx) => {
      const book = await this.repo.lockActive(tx, user.id, userBookId);
      if (!book) throw notFound();
      return work(tx, book.edition.pageCount);
    });
    await emitLibraryChanged(this.events, user.id);
    return result;
  }
}
