import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  ErrorCode,
  IMPORT_MAX_FILE_BYTES,
  IMPORT_MAX_ROWS,
  type ImportItemsQuery,
  type ImportItemsResponse,
  type ImportJobDto,
  type ImportMappingBody,
  type LatestImportResponse,
} from '@verso/shared';
import { JOB_QUEUE, type JobQueue } from '../../infra/jobs/job-queue.js';
import { ApiException } from '../../common/api-exception.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { GoodreadsCsvParser, GoodreadsFormatError } from './domain/goodreads-csv-parser.js';
import { validateMapping } from './domain/import-mapping.js';
import { ShelfDetector } from './domain/shelf-detector.js';
import { readDetectedShelves, toImportJobDto, toReviewItem } from './imports.mappers.js';
import { IMPORT_GOODREADS_JOB } from './import-runner.js';
import { ImportsRepository, type NewImportItem } from './imports.repository.js';
import { importJobKey } from './imports.tick-task.js';

export type UploadedFile = { buffer: Buffer; size: number };

const invalid = (detail: string) =>
  new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.IMPORT_FILE_INVALID, detail);
const notFound = () => new ApiException(HttpStatus.NOT_FOUND, ErrorCode.IMPORT_NOT_FOUND);

@Injectable()
export class ImportsService {
  private readonly parser = new GoodreadsCsvParser();
  private readonly detector = new ShelfDetector();

  private readonly logger = new Logger(ImportsService.name);

  constructor(
    @Inject(ImportsRepository) private readonly repo: ImportsRepository,
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
  ) {}

  async upload(userId: string, file: UploadedFile | undefined): Promise<ImportJobDto> {
    if (!file) throw invalid('Send the CSV in the "file" field.');
    if (file.size > IMPORT_MAX_FILE_BYTES) {
      throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, ErrorCode.IMPORT_FILE_TOO_LARGE);
    }

    let parsed;
    try {
      parsed = this.parser.parse(file.buffer.toString('utf8'));
    } catch (error) {
      if (error instanceof GoodreadsFormatError) {
        throw invalid(`Missing columns: ${error.missingColumns.join(', ')}`);
      }
      throw error;
    }
    if (parsed.rows.length === 0) throw invalid('The file has no books.');
    if (parsed.rows.length > IMPORT_MAX_ROWS) {
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.IMPORT_TOO_MANY_ROWS);
    }

    const items: NewImportItem[] = [
      ...parsed.rows.map((row) => ({
        rowIndex: row.line,
        raw: row as unknown as Prisma.InputJsonValue,
        status: 'PENDING' as const,
        message: null,
      })),
      ...parsed.errors.map((error) => ({
        rowIndex: error.line,
        raw: { line: error.line, code: error.code },
        status: 'SKIPPED' as const,
        message: error.code,
      })),
    ].sort((a, b) => a.rowIndex - b.rowIndex);

    const job = await this.repo.createReplacing(
      userId,
      {
        detectedShelves: this.detector.detect(parsed.rows) as unknown as Prisma.InputJsonValue,
        totalRows: parsed.rows.length,
      },
      items,
    );
    if (!job) throw new ApiException(HttpStatus.CONFLICT, ErrorCode.IMPORT_IN_PROGRESS);
    return toImportJobDto(job, { total: items.length, skipped: parsed.errors.length });
  }

  async get(userId: string, id: string): Promise<ImportJobDto> {
    const job = await this.repo.find(userId, id);
    if (!job) throw notFound();
    return toImportJobDto(job, await this.repo.countItems(id));
  }

  async latest(userId: string): Promise<LatestImportResponse> {
    const job = await this.repo.findLatest(userId);
    if (!job) return { job: null };
    return { job: toImportJobDto(job, await this.repo.countItems(job.id)) };
  }

  async reviewItems(
    userId: string,
    id: string,
    query: ImportItemsQuery,
  ): Promise<ImportItemsResponse> {
    if (!(await this.repo.find(userId, id))) throw notFound();
    const rows = await this.repo.findReviewItems(id, Number(query.cursor ?? 0), query.limit + 1);
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: page.map(toReviewItem),
      nextCursor: rows.length > query.limit && last ? String(last.rowIndex) : null,
    };
  }

  /** Cleanup step of `maintenance.cleanup` (SPEC 56). */
  deleteItemsFinishedBefore(before: Date): Promise<number> {
    return this.repo.deleteItemsFinishedBefore(before);
  }

  async confirmMapping(userId: string, id: string, body: ImportMappingBody): Promise<ImportJobDto> {
    const job = await this.repo.find(userId, id);
    if (!job) throw notFound();
    if (job.status !== 'AWAITING_MAPPING') throw this.notAwaiting();

    const check = validateMapping(readDetectedShelves(job), body.mapping);
    if (!check.ok) {
      const parts = [
        ...(check.missing.length > 0 ? [`missing: ${check.missing.join(', ')}`] : []),
        ...(check.unknown.length > 0 ? [`unknown: ${check.unknown.join(', ')}`] : []),
      ];
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.IMPORT_MAPPING_INVALID,
        `Shelves ${parts.join('; ')}`,
      );
    }

    if (!(await this.repo.saveMapping(userId, id, body.mapping))) throw this.notAwaiting();
    await this.enqueue(id);
    return this.get(userId, id);
  }

  /** A lost enqueue is not an error: the job stays `QUEUED` and the next tick starts it. */
  private async enqueue(importJobId: string): Promise<void> {
    try {
      await this.queue.enqueue(
        IMPORT_GOODREADS_JOB,
        { importJobId },
        { singletonKey: importJobKey(importJobId) },
      );
    } catch (error) {
      this.logger.error(
        `Could not enqueue import ${importJobId}`,
        error instanceof Error ? error.stack : error,
      );
    }
  }

  private notAwaiting(): ApiException {
    return new ApiException(HttpStatus.CONFLICT, ErrorCode.IMPORT_NOT_AWAITING_MAPPING);
  }
}
