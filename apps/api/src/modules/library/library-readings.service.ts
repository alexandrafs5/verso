import { EventEmitter2 } from '@nestjs/event-emitter';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  ErrorCode,
  type Reading,
  type ReadingsResponse,
  type UpdateReadingBody,
} from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import { emitLibraryChanged } from '../../common/events/library-changed.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { AuthUser } from '../auth/index.js';
import { ReadingService } from '../reading/reading.service.js';
import { LibraryRepository } from './library.repository.js';

const notFound = () => new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);

/**
 * Reading history of the session user's books (SPEC 28). It lives here because it owns the
 * `UserBook` row lock; the rules are in `ReadingService`. 404 for a missing, foreign or archived
 * book or reading, so the answer never says that another user's data exists.
 */
@Injectable()
export class LibraryReadingsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(LibraryRepository) private readonly repo: LibraryRepository,
    @Inject(ReadingService) private readonly readings: ReadingService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  async list(user: AuthUser, userBookId: string): Promise<ReadingsResponse> {
    if ((await this.repo.findActiveWorkId(user.id, userBookId)) === null) throw notFound();
    return { items: await this.readings.listReadings(userBookId) };
  }

  async update(user: AuthUser, readingId: string, body: UpdateReadingBody): Promise<Reading> {
    const userBookId = await this.readings.bookOfReading(user.id, readingId);
    const today = this.readings.today(user.timeZone);
    const reading = await this.prisma.$transaction(async (tx) => {
      if (!(await this.repo.lockActive(tx, user.id, userBookId))) throw notFound();
      return this.readings.updateReadingDates(tx, {
        userId: user.id,
        readingId,
        body,
        today,
      });
    });
    await emitLibraryChanged(this.events, user.id);
    return reading;
  }
}
