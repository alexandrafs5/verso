import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  type AdminManualBookDetail,
  type AdminManualBookList,
  type AdminManualBookStatus,
  type AdminMergeBody,
  type AdminMergeResult,
  ErrorCode,
} from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import { emitManualBookApproved } from '../../common/events/manual-book-events.js';
import { nextReviewStatus, type ReviewAction } from './domain/review-transition.js';
import { CatalogService } from '../catalog/catalog.service.js';
import type { AuthUser } from '../auth/index.js';
import { toDetail, toItem } from './admin-manual-books.mappers.js';
import { AdminManualBooksRepository } from './admin-manual-books.repository.js';

const QUEUE_LIMIT = 100;

const notPending = () => new ApiException(HttpStatus.CONFLICT, ErrorCode.REVIEW_NOT_PENDING);
const targetInvalid = () => new ApiException(HttpStatus.CONFLICT, ErrorCode.MERGE_TARGET_INVALID);
const notFound = () => new ApiException(HttpStatus.NOT_FOUND, ErrorCode.CATALOG_NOT_FOUND);

/** The admin queue of manual books (SPEC 51). The controller has already checked the admin role. */
@Injectable()
export class AdminManualBooksService {
  constructor(
    @Inject(AdminManualBooksRepository) private readonly repo: AdminManualBooksRepository,
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  async list(status: AdminManualBookStatus): Promise<AdminManualBookList> {
    const rows = await this.repo.list(status, QUEUE_LIMIT);
    return { items: rows.map(toItem) };
  }

  async detail(workId: string): Promise<AdminManualBookDetail> {
    const row = await this.repo.findInQueue(workId);
    if (!row) throw notFound();
    return toDetail(row);
  }

  /** Makes the book public, then tells its creator (SPEC 52). */
  async approve(workId: string): Promise<void> {
    const { next, row } = await this.transition(workId, 'approve');
    if (next !== 'APPROVED') throw notPending();
    this.finish(
      await this.repo.decide(workId, { reviewStatus: 'APPROVED', catalogStatus: 'PUBLIC' }),
    );
    // After the commit: a listener error never turns the approve into a failure.
    await emitManualBookApproved(this.events, {
      workId,
      title: row.title,
      creatorId: row.createdById,
    });
  }

  /** The book stays private; its creator and holders keep it. */
  async reject(workId: string): Promise<void> {
    const { next } = await this.transition(workId, 'reject');
    if (next !== 'REJECTED') throw notPending();
    await this.finish(await this.repo.decide(workId, { reviewStatus: 'REJECTED' }));
  }

  /**
   * Merges a pending book into another work: every holder's data moves to it (SPEC 51). An Open
   * Library target is saved first, outside the merge transaction, because `saveForLibrary` has its
   * own writes; if the merge then fails, the saved work stays, a normal public work.
   */
  async merge(admin: AuthUser, workId: string, body: AdminMergeBody): Promise<AdminMergeResult> {
    const { next } = await this.transition(workId, 'merge');
    if (next !== 'MERGED') throw notPending();

    const target = await this.resolveTarget(admin, workId, body.targetWorkRef);
    const saved = await this.catalog.saveForLibrary(target, {
      editionRef: body.targetEditionRef,
      locale: admin.locale,
    });
    if (saved.workId === workId) throw targetInvalid();

    const movedUsers = await this.repo.merge(workId, {
      workId: saved.workId,
      editionId: saved.editionId,
    });
    if (movedUsers === null) throw notPending();
    return { targetWorkRef: saved.workId, movedUsers };
  }

  /** A saved public work, or an Open Library work not saved yet. Anything else is not a target. */
  private async resolveTarget(admin: AuthUser, sourceId: string, ref: string) {
    let target;
    try {
      target = await this.catalog.findWorkForLibrary(admin.id, ref);
    } catch (error) {
      // A private work of someone else reads as not found.
      if (error instanceof ApiException && error.code === ErrorCode.CATALOG_NOT_FOUND) {
        throw targetInvalid();
      }
      throw error;
    }
    if (target.workId === null) return target;
    if (target.workId === sourceId) throw targetInvalid();
    if ((await this.repo.findCatalogStatus(target.workId)) !== 'PUBLIC') throw targetInvalid();
    return target;
  }

  /** The status the action leads to, or 404 / 409 when the book is missing or not PENDING. */
  private async transition(workId: string, action: ReviewAction) {
    const row = await this.repo.findAnyManual(workId);
    if (!row) throw notFound();
    const next = nextReviewStatus(row.reviewStatus, action);
    if (!next) throw notPending();
    return { next, row };
  }

  /** The conditional update lost a race when it changed nothing. */
  private finish(won: boolean): void {
    if (!won) throw notPending();
  }
}
