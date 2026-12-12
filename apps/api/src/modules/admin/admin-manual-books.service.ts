import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  type AdminManualBookDetail,
  type AdminManualBookList,
  type AdminManualBookStatus,
  ErrorCode,
} from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import { nextReviewStatus, type ReviewAction } from './domain/review-transition.js';
import { toDetail, toItem } from './admin-manual-books.mappers.js';
import { AdminManualBooksRepository } from './admin-manual-books.repository.js';

const QUEUE_LIMIT = 100;

const notPending = () => new ApiException(HttpStatus.CONFLICT, ErrorCode.REVIEW_NOT_PENDING);
const notFound = () => new ApiException(HttpStatus.NOT_FOUND, ErrorCode.CATALOG_NOT_FOUND);

/** The admin queue of manual books (SPEC 51). The controller has already checked the admin role. */
@Injectable()
export class AdminManualBooksService {
  constructor(
    @Inject(AdminManualBooksRepository) private readonly repo: AdminManualBooksRepository,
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

  /** Makes the book public. Nothing else changes: the notification is M10.3. */
  async approve(workId: string): Promise<void> {
    const next = await this.transition(workId, 'approve');
    if (next !== 'APPROVED') throw notPending();
    await this.finish(
      await this.repo.decide(workId, { reviewStatus: 'APPROVED', catalogStatus: 'PUBLIC' }),
    );
  }

  /** The book stays private; its creator and holders keep it. */
  async reject(workId: string): Promise<void> {
    const next = await this.transition(workId, 'reject');
    if (next !== 'REJECTED') throw notPending();
    await this.finish(await this.repo.decide(workId, { reviewStatus: 'REJECTED' }));
  }

  /** The status the action leads to, or 404 / 409 when the book is missing or not PENDING. */
  private async transition(workId: string, action: ReviewAction) {
    const row = await this.repo.findAnyManual(workId);
    if (!row) throw notFound();
    const next = nextReviewStatus(row.reviewStatus, action);
    if (!next) throw notPending();
    return next;
  }

  /** The conditional update lost a race when it changed nothing. */
  private finish(won: boolean): void {
    if (!won) throw notPending();
  }
}
