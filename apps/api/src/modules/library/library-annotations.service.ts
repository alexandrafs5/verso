import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  type Annotation,
  type AnnotationList,
  type AnnotationListQuery,
  type CreateAnnotationBody,
  type CreateNoteBody,
  ErrorCode,
  type UpdateAnnotationBody,
  type UpdateNoteBody,
} from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';
import { AnnotationsService, type BookVisibility } from '../annotations/annotations.service.js';
import type { AuthUser } from '../auth/index.js';
import { ReadingService } from '../reading/reading.service.js';
import { bookPermissions } from './domain/book-permissions.js';
import { LibraryRepository } from './library.repository.js';

const notFound = () => new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);

type Locked = { pageCount: number | null; context: BookVisibility };

/**
 * Annotations of the session user's books (SPEC 32). As with sessions, it lives here because it
 * owns the `UserBook` row lock. 404 for a missing, foreign or archived book or item.
 */
@Injectable()
export class LibraryAnnotationsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(LibraryRepository) private readonly repo: LibraryRepository,
    @Inject(AnnotationsService) private readonly annotations: AnnotationsService,
    @Inject(ReadingService) private readonly readings: ReadingService,
  ) {}

  async list(
    user: AuthUser,
    userBookId: string,
    query: AnnotationListQuery,
  ): Promise<AnnotationList> {
    const book = await this.repo.findActiveVisibility(user.id, userBookId);
    if (book === null) throw notFound();
    return this.annotations.list(userBookId, query, contextOf(user, book));
  }

  create(user: AuthUser, userBookId: string, body: CreateAnnotationBody): Promise<Annotation> {
    return this.locked(user, userBookId, async (tx, { pageCount, context }) => {
      await this.assertStarted(tx, userBookId);
      return this.annotations.create(tx, {
        userId: user.id,
        userBookId,
        pageCount,
        context,
        body,
      });
    });
  }

  async update(user: AuthUser, id: string, body: UpdateAnnotationBody): Promise<Annotation> {
    const userBookId = await this.annotations.bookOfAnnotation(user.id, id);
    return this.locked(user, userBookId, (tx, { pageCount, context }) =>
      this.annotations.update(tx, { userId: user.id, id, pageCount, context, body }),
    );
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const userBookId = await this.annotations.bookOfAnnotation(user.id, id);
    await this.locked(user, userBookId, (tx) => this.annotations.remove(tx, user.id, id));
  }

  async createNote(
    user: AuthUser,
    annotationId: string,
    body: CreateNoteBody,
  ): Promise<Annotation> {
    const userBookId = await this.annotations.bookOfAnnotation(user.id, annotationId);
    return this.locked(user, userBookId, async (tx, { context }) => {
      await this.assertStarted(tx, userBookId);
      return this.annotations.createNote(tx, { userId: user.id, annotationId, context, body });
    });
  }

  async updateNote(user: AuthUser, id: string, body: UpdateNoteBody): Promise<Annotation> {
    const { userBookId, annotationId } = await this.annotations.refOfNote(user.id, id);
    return this.locked(user, userBookId, (tx, { context }) =>
      this.annotations.updateNote(tx, { userId: user.id, id, annotationId, context, body }),
    );
  }

  async removeNote(user: AuthUser, id: string): Promise<void> {
    const { userBookId, annotationId } = await this.annotations.refOfNote(user.id, id);
    await this.locked(user, userBookId, (tx) =>
      this.annotations.removeNote(tx, { userId: user.id, id, annotationId }),
    );
  }

  /** 422 for a new item on a book that was never started. */
  private async assertStarted(tx: PrismaTransaction, userBookId: string): Promise<void> {
    const readings = await this.readings.readingsInTransaction(tx, userBookId);
    if (!bookPermissions(readings).canAnnotate) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.ANNOTATION_NOT_ALLOWED);
    }
  }

  /** Runs `work` in a transaction that holds the book row. */
  private locked<T>(
    user: AuthUser,
    userBookId: string,
    work: (tx: PrismaTransaction, book: Locked) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      const book = await this.repo.lockActive(tx, user.id, userBookId);
      if (!book) throw notFound();
      return work(tx, {
        pageCount: book.edition.pageCount,
        context: contextOf(user, book.annotationVisibility),
      });
    });
  }
}

const contextOf = (user: AuthUser, book: BookVisibility['book']): BookVisibility => ({
  book,
  userDefault: user.defaultAnnotationVisibility,
});
