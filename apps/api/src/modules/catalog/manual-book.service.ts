import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  type CreateManualBookInput,
  ErrorCode,
  GENRES,
  type ManualBookCreated,
  type ManualCoverUploadRequest,
  type SignedUpload,
} from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import { isUniqueViolation } from '../../infra/prisma/unique-violation.js';
import { FILE_STORAGE, type FileStorage } from '../../infra/storage/file-storage.js';
import { CatalogRepository } from './catalog.repository.js';
import type { ManualBookRecord } from './catalog.records.js';
import {
  buildCoverPath,
  isCoverPathOwnedBy,
  maxManualYear,
  normalizeAuthors,
  parseManualIsbn,
  squeeze,
} from './domain/manual-book.js';

const isbnTaken = () => new ApiException(HttpStatus.CONFLICT, ErrorCode.MANUAL_ISBN_TAKEN);

/** Creates private manual books (SPEC 50). Reads of them stay in CatalogService (`canView`). */
@Injectable()
export class ManualBookService {
  private readonly logger = new Logger(ManualBookService.name);

  constructor(
    @Inject(CatalogRepository) private readonly repo: CatalogRepository,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  async createCoverUpload(userId: string, input: ManualCoverUploadRequest): Promise<SignedUpload> {
    try {
      return await this.storage.createUploadUrl(
        buildCoverPath(userId, input.contentType),
        input.contentType,
      );
    } catch (error) {
      this.logger.error(error instanceof Error ? error.message : 'Cover upload url failed');
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, ErrorCode.STORAGE_UNAVAILABLE);
    }
  }

  async createManualBook(
    userId: string,
    input: CreateManualBookInput,
    now: Date = new Date(),
  ): Promise<ManualBookCreated> {
    const authors = normalizeAuthors(input.authors);
    if (authors.length === 0) throw this.invalid('authors', 'Add at least one author');
    if (input.year !== undefined && input.year > maxManualYear(now)) {
      throw this.invalid('year', 'The year is too far in the future');
    }

    let isbn10: string | null = null;
    let isbn13: string | null = null;
    if (input.isbn !== undefined) {
      const parsed = parseManualIsbn(input.isbn);
      if (!parsed) throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.INVALID_ISBN);
      ({ isbn10, isbn13 } = parsed);
      if (await this.repo.findEditionByIsbn13(parsed.isbn13)) throw isbnTaken();
    }

    if (input.coverPath !== undefined && !isCoverPathOwnedBy(userId, input.coverPath)) {
      throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN);
    }
    const coverUrl = input.coverPath === undefined ? null : this.coverUrl(input.coverPath);

    const genreNames = new Map(GENRES.map((genre) => [genre.slug as string, genre.name]));
    const genres = [...new Set(input.genres ?? [])].map((slug) => ({
      slug,
      name: genreNames.get(slug) ?? slug,
    }));
    const seriesName = input.series ? squeeze(input.series.name) : '';
    const record: ManualBookRecord = {
      title: squeeze(input.title),
      description: input.description ?? null,
      year: input.year ?? null,
      authors,
      genres,
      series: seriesName ? { name: seriesName, position: input.series?.position ?? null } : null,
      edition: {
        isbn10,
        isbn13,
        publisher: input.publisher ? squeeze(input.publisher) : null,
        language: input.language ?? null,
        pageCount: input.pageCount ?? null,
        coverUrl,
      },
    };

    try {
      const { workId, editionId } = await this.repo.createManualBook(userId, record);
      return { workRef: workId, editionRef: editionId };
    } catch (error) {
      // The unique index decides when two creates race for one ISBN.
      if (isUniqueViolation(error)) throw isbnTaken();
      throw error;
    }
  }

  private coverUrl(path: string): string {
    try {
      return this.storage.publicUrl(path);
    } catch (error) {
      this.logger.error(error instanceof Error ? error.message : 'Cover url failed');
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, ErrorCode.STORAGE_UNAVAILABLE);
    }
  }

  private invalid(path: string, message: string): ApiException {
    return new ApiException(
      HttpStatus.BAD_REQUEST,
      ErrorCode.VALIDATION_ERROR,
      `${path}: ${message}`,
    );
  }
}
