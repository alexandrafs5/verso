import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  type Annotation,
  type AnnotationList,
  type AnnotationListQuery,
  type CreateAnnotationBody,
  type CreateNoteBody,
  ErrorCode,
  type ExportBook,
  type UpdateAnnotationBody,
  type UpdateNoteBody,
} from '@verso/shared';
import { v7 as uuidv7 } from 'uuid';
import { ApiException } from '../../common/api-exception.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';
import { ReadingService } from '../reading/reading.service.js';
import { VisibilityResolver } from '../social/index.js';
import { AnnotationsRepository } from './annotations.repository.js';
import { decodeAnnotationCursor, encodeAnnotationCursor } from './domain/annotation-cursor.js';
import { type BookVisibility, toAnnotation } from './domain/annotation-view.js';

const notFound = () => new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);

export type { BookVisibility };

/**
 * Highlights, bookmarks and notes (SPEC 32). It does not check who owns the book: the caller does,
 * and holds the `UserBook` row lock for every write.
 */
@Injectable()
export class AnnotationsService {
  constructor(
    @Inject(AnnotationsRepository) private readonly repo: AnnotationsRepository,
    @Inject(ReadingService) private readonly readings: ReadingService,
    @Inject(VisibilityResolver) private readonly visibility: VisibilityResolver,
  ) {}

  /** The user's annotations with their notes, by userBook id, for the export (SPEC 57). */
  async forExport(userId: string): Promise<Map<string, ExportBook['annotations']>> {
    const byBook = new Map<string, ExportBook['annotations']>();
    for (const row of await this.repo.listForExport(userId)) {
      const list = byBook.get(row.userBookId) ?? [];
      byBook.set(row.userBookId, list);
      list.push({
        type: row.type,
        page: row.page,
        percentBp: row.percentBp,
        text: row.text,
        visibility: row.visibility,
        createdAt: row.createdAt.toISOString(),
        notes: row.notes.map((note) => ({
          body: note.body,
          visibility: note.visibility,
          createdAt: note.createdAt.toISOString(),
        })),
      });
    }
    return byBook;
  }

  async list(
    userBookId: string,
    query: AnnotationListQuery,
    context: BookVisibility,
  ): Promise<AnnotationList> {
    const after = query.cursor ? decodeAnnotationCursor(query.cursor) : null;
    if (query.cursor && !after) {
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.INVALID_CURSOR);
    }
    const rows = await this.repo.listForBook(userBookId, after, query.limit);
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: page.map((row) => toAnnotation(row, context, this.visibility)),
      nextCursor:
        rows.length > query.limit && last
          ? encodeAnnotationCursor({
              // Every write stores a percent: the app never leaves it empty.
              percentBp: last.percentBp ?? 0,
              createdAt: last.createdAt,
              id: last.id,
            })
          : null,
    };
  }

  /** The newest highlights of the user, for Home (SPEC 35). The caller names the hidden books. */
  async latestHighlights(userId: string, excludedUserBookIds: string[], limit: number) {
    const rows = await this.repo.latestHighlights(userId, excludedUserBookIds, limit);
    // The database never stores a highlight without text.
    return rows.map((row) => ({ ...row, text: row.text ?? '' }));
  }

  /** The book an annotation of the user belongs to. 404 for a missing or foreign one. */
  async bookOfAnnotation(userId: string, id: string): Promise<string> {
    const userBookId = await this.repo.findBookId(userId, id);
    if (userBookId === null) throw notFound();
    return userBookId;
  }

  async create(
    tx: PrismaTransaction,
    input: {
      userId: string;
      userBookId: string;
      pageCount: number | null;
      context: BookVisibility;
      body: CreateAnnotationBody;
    },
  ): Promise<Annotation> {
    const { userId, userBookId, pageCount, context, body } = input;
    const id = uuidv7();
    await this.repo.create(tx, {
      id,
      userId,
      userBookId,
      type: body.type,
      ...this.readings.position(body, pageCount),
      text: body.text ?? null,
      visibility: body.visibility ?? 'INHERIT',
    });
    return this.view(tx, userId, id, context);
  }

  async update(
    tx: PrismaTransaction,
    input: {
      userId: string;
      id: string;
      pageCount: number | null;
      context: BookVisibility;
      body: UpdateAnnotationBody;
    },
  ): Promise<Annotation> {
    const { userId, id, pageCount, context, body } = input;
    const current = await this.require(tx, userId, id);
    if (body.text !== undefined && current.type !== 'HIGHLIGHT') {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.ANNOTATION_TEXT_NOT_ALLOWED,
      );
    }
    const moved = body.page !== undefined || body.percentBp !== undefined;
    await this.repo.update(tx, id, {
      ...(moved ? this.readings.position(body, pageCount) : {}),
      ...(body.text !== undefined ? { text: body.text } : {}),
      ...(body.visibility !== undefined ? { visibility: body.visibility } : {}),
    });
    return this.view(tx, userId, id, context);
  }

  async remove(tx: PrismaTransaction, userId: string, id: string): Promise<void> {
    await this.require(tx, userId, id);
    await this.repo.delete(tx, id);
  }

  /** The annotation and the book of a note of the user. 404 for a missing or foreign one. */
  async refOfNote(userId: string, id: string) {
    const ref = await this.repo.findNoteRef(userId, id);
    if (!ref) throw notFound();
    return ref;
  }

  async createNote(
    tx: PrismaTransaction,
    input: {
      userId: string;
      annotationId: string;
      context: BookVisibility;
      body: CreateNoteBody;
    },
  ): Promise<Annotation> {
    const { userId, annotationId, context, body } = input;
    await this.require(tx, userId, annotationId);
    await this.repo.createNote(tx, {
      id: uuidv7(),
      annotationId,
      userId,
      body: body.body,
      visibility: body.visibility ?? 'INHERIT',
    });
    return this.view(tx, userId, annotationId, context);
  }

  async updateNote(
    tx: PrismaTransaction,
    input: {
      userId: string;
      id: string;
      annotationId: string;
      context: BookVisibility;
      body: UpdateNoteBody;
    },
  ): Promise<Annotation> {
    const { userId, id, annotationId, context, body } = input;
    await this.requireNote(tx, userId, annotationId, id);
    await this.repo.updateNote(tx, id, {
      ...(body.body !== undefined ? { body: body.body } : {}),
      ...(body.visibility !== undefined ? { visibility: body.visibility } : {}),
    });
    return this.view(tx, userId, annotationId, context);
  }

  async removeNote(
    tx: PrismaTransaction,
    input: { userId: string; id: string; annotationId: string },
  ): Promise<void> {
    await this.requireNote(tx, input.userId, input.annotationId, input.id);
    await this.repo.deleteNote(tx, input.id);
  }

  private async requireNote(
    tx: PrismaTransaction,
    userId: string,
    annotationId: string,
    id: string,
  ): Promise<void> {
    const annotation = await this.require(tx, userId, annotationId);
    if (!annotation.notes.some((note) => note.id === id)) throw notFound();
  }

  /** Edition change (SPEC 32): every annotation keeps its percent and takes the new page. */
  async convertForEdition(
    tx: PrismaTransaction,
    userBookId: string,
    pageCount: number | null,
  ): Promise<void> {
    for (const percentBp of await this.repo.percentsOf(tx, userBookId)) {
      const { page } = this.readings.position({ percentBp }, pageCount);
      await this.repo.setPage(tx, userBookId, percentBp, page);
    }
  }

  /** Read again under the lock: the item may be gone since the book was looked up. */
  private async require(tx: PrismaTransaction, userId: string, id: string) {
    const row = await this.repo.find(tx, userId, id);
    if (!row) throw notFound();
    return row;
  }

  private async view(
    tx: PrismaTransaction,
    userId: string,
    id: string,
    context: BookVisibility,
  ): Promise<Annotation> {
    return toAnnotation(await this.require(tx, userId, id), context, this.visibility);
  }
}
