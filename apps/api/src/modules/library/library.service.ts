import { EventEmitter2 } from '@nestjs/event-emitter';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  type AddToLibraryBody,
  type AddToLibraryResponse,
  ErrorCode,
  type InheritableVisibility,
  type LibraryStatus,
  type ProgressStyle,
  type UpdateLibraryBody,
} from '@verso/shared';
import { v7 as uuidv7 } from 'uuid';
import { ApiException } from '../../common/api-exception.js';
import { emitLibraryChanged } from '../../common/events/library-changed.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { isUniqueViolation } from '../../infra/prisma/unique-violation.js';
import { AnnotationsService } from '../annotations/annotations.service.js';
import type { AuthUser } from '../auth/index.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { ReadingService, type StatusCommand } from '../reading/reading.service.js';
import { bookPermissions } from './domain/book-permissions.js';
import { editionRefOf } from './domain/edition-ref.js';
import { LibraryRepository } from './library.repository.js';

const bookNotFound = () => new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);

/** An archived book answers with its id, so the client can offer to restore it (SPEC 24). */
const alreadyInLibrary = (book?: { id: string; archivedAt: Date | null } | null) =>
  book?.archivedAt
    ? new ApiException(HttpStatus.CONFLICT, ErrorCode.BOOK_ARCHIVED, undefined, book.id)
    : new ApiException(HttpStatus.CONFLICT, ErrorCode.BOOK_ALREADY_IN_LIBRARY);

/** Every method acts on the session user and never takes a user id from the client. */
@Injectable()
export class LibraryService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(LibraryRepository) private readonly repo: LibraryRepository,
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(ReadingService) private readonly readings: ReadingService,
    @Inject(AnnotationsService) private readonly annotations: AnnotationsService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  /**
   * `PATCH`: another status, another edition of the same work, or both. The edition's catalog rows
   * are saved first, as in an add; the book then changes in one transaction, and the progress of
   * its open and abandoned readings is converted to the new edition (SPEC 26).
   */
  async update(user: AuthUser, id: string, body: UpdateLibraryBody): Promise<LibraryStatus> {
    const command: StatusCommand | undefined = body.status
      ? { type: 'change', target: body.status }
      : undefined;
    const { progressStyle, rating, hiddenFromProfile, annotationVisibility } = body;
    const fields = { command, progressStyle, rating, hiddenFromProfile, annotationVisibility };
    if (body.editionRef === undefined) return this.write(user, id, fields);

    // Before saving anything: a missing or foreign book must not write catalog rows.
    const workId = await this.repo.findActiveWorkId(user.id, id);
    if (workId === null) throw bookNotFound();
    const target = await this.catalog.findWorkForLibrary(user.id, workId);
    const { editionId } = await this.catalog.saveForLibrary(target, {
      editionRef: body.editionRef,
      locale: user.locale,
    });
    return this.write(user, id, { ...fields, editionId });
  }

  /**
   * Changes the status of a saved book, or runs a named action on it (SPEC 21). The row lock,
   * the readings and the status share one transaction. 404 for a missing, foreign or archived
   * book, so the answer never says that another user's book exists.
   */
  changeStatus(user: AuthUser, userBookId: string, command: StatusCommand): Promise<LibraryStatus> {
    return this.write(user, userBookId, { command });
  }

  /** Hides the book (SPEC 24). An archived book keeps its first date. */
  archive(user: AuthUser, userBookId: string): Promise<LibraryStatus> {
    return this.setArchived(user, userBookId, true);
  }

  /** Brings an archived book back as it was. */
  restore(user: AuthUser, userBookId: string): Promise<LibraryStatus> {
    return this.setArchived(user, userBookId, false);
  }

  /** Deletes the book for good, archived or not. The catalog rows and the tags stay. */
  async remove(user: AuthUser, userBookId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      if (!(await this.repo.lockOwned(tx, user.id, userBookId))) throw bookNotFound();
      await this.repo.delete(tx, user.id, userBookId);
    });
    await emitLibraryChanged(this.events, user.id);
  }

  private async setArchived(
    user: AuthUser,
    userBookId: string,
    archived: boolean,
  ): Promise<LibraryStatus> {
    const status = await this.prisma.$transaction(async (tx) => {
      const locked = await this.repo.lockOwned(tx, user.id, userBookId);
      if (!locked) throw bookNotFound();
      // Nothing to write when the book is already as asked: a repeated call is not an error.
      if ((locked.archivedAt !== null) !== archived) {
        await this.repo.setArchivedAt(tx, user.id, userBookId, archived ? new Date() : null);
      }
      const finished = await this.readings.countFinished([userBookId], tx);
      return {
        userBookId,
        status: locked.status,
        readCount: finished.get(userBookId) ?? 0,
        editionRef: editionRefOf(locked.edition),
      };
    });
    await emitLibraryChanged(this.events, user.id);
    return status;
  }

  private async write(
    user: AuthUser,
    userBookId: string,
    change: {
      command?: StatusCommand;
      editionId?: string;
      progressStyle?: ProgressStyle;
      /** `null` clears it. */
      rating?: number | null;
      hiddenFromProfile?: boolean;
      annotationVisibility?: InheritableVisibility;
    },
  ): Promise<LibraryStatus> {
    const { command, editionId, progressStyle, rating } = change;
    const { hiddenFromProfile, annotationVisibility } = change;
    const today = this.readings.today(user.timeZone);
    const status = await this.prisma.$transaction(async (tx) => {
      const locked = await this.repo.lockActive(tx, user.id, userBookId);
      if (!locked) throw bookNotFound();
      const next = command
        ? await this.readings.transition(tx, {
            userBookId,
            status: locked.status,
            command,
            today,
          })
        : null;
      if (next !== null) await this.repo.setStatus(tx, user.id, userBookId, next);
      // A first rating needs a finished or abandoned read; changing or clearing one never does.
      if (typeof rating === 'number' && locked.rating === null) {
        const readings = await this.readings.readingsInTransaction(tx, userBookId);
        if (!bookPermissions(readings).canReview) {
          throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.RATING_NOT_ALLOWED);
        }
      }
      if (progressStyle !== undefined) {
        await this.repo.setProgressStyle(tx, user.id, userBookId, progressStyle);
      }
      if (rating !== undefined) await this.repo.setRating(tx, user.id, userBookId, rating);
      if (hiddenFromProfile !== undefined || annotationVisibility !== undefined) {
        await this.repo.setPrivacy(tx, user.id, userBookId, {
          hiddenFromProfile,
          annotationVisibility,
        });
      }
      let edition = locked.edition;
      if (editionId !== undefined && editionId !== edition.id) {
        await this.repo.setEdition(tx, user.id, userBookId, editionId);
        edition = await this.repo.findEdition(tx, user.id, userBookId);
        // Readings and annotations keep their place on the new page count (SPEC 26, SPEC 32).
        await this.readings.convertForEdition(tx, userBookId, edition.pageCount);
        await this.annotations.convertForEdition(tx, userBookId, edition.pageCount);
      }
      // Counted under the lock, so the status and the count belong to the same moment.
      const finished = await this.readings.countFinished([userBookId], tx);
      return {
        userBookId,
        status: next ?? locked.status,
        readCount: finished.get(userBookId) ?? 0,
        editionRef: editionRefOf(edition),
      };
    });
    await emitLibraryChanged(this.events, user.id);
    return status;
  }

  /**
   * Adds a book (SPEC 20). The catalog rows are saved first, in their own transaction: they are
   * shared and safe to keep. The UserBook and its readings commit or roll back together.
   */
  async add(user: AuthUser, input: AddToLibraryBody): Promise<AddToLibraryResponse> {
    const { workRef, editionRef, status, startedOn, finishedOn } = input;
    const today = this.readings.today(user.timeZone);
    this.readings.assertNotInFuture({ startedOn, finishedOn }, today);

    const target = await this.catalog.findWorkForLibrary(user.id, workRef);
    // Before saving anything, so a repeated add writes nothing.
    if (target.workId !== null) {
      const existing = await this.repo.findByWork(user.id, target.workId);
      if (existing) throw alreadyInLibrary(existing);
    }
    const saved = await this.catalog.saveForLibrary(target, { editionRef, locale: user.locale });

    const userBookId = uuidv7();
    try {
      await this.prisma.$transaction(async (tx) => {
        await this.repo.create(tx, {
          id: userBookId,
          userId: user.id,
          workId: saved.workId,
          editionId: saved.editionId,
          status,
        });
        await this.readings.addForBook(tx, {
          userBookId,
          status,
          today,
          dates: { startedOn, finishedOn },
        });
      });
    } catch (error) {
      // A concurrent add of the same book won: (userId, workId) is unique.
      if (isUniqueViolation(error)) {
        throw alreadyInLibrary(await this.repo.findByWork(user.id, saved.workId));
      }
      throw error;
    }

    await emitLibraryChanged(this.events, user.id);

    const finished = await this.readings.countFinished([userBookId]);
    return {
      userBookId,
      workRef: saved.workId,
      status,
      readCount: finished.get(userBookId) ?? 0,
      editionRef: saved.editionRef,
    };
  }
}
