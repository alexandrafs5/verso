import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  type AdminManualBookDetail,
  type AdminManualBookList,
  type AdminManualBookStatus,
  ErrorCode,
} from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import { toDetail, toItem } from './admin-manual-books.mappers.js';
import { AdminManualBooksRepository } from './admin-manual-books.repository.js';

const QUEUE_LIMIT = 100;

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
}
