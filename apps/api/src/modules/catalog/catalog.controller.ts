import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type AuthorDetail,
  authorQuerySchema,
  type WorkQuery,
  workQuerySchema,
  type CreateManualBookInput,
  createManualBookSchema,
  type ManualBookCreated,
  type ManualCoverUploadRequest,
  manualCoverUploadRequestSchema,
  type SignedUpload,
  type EditionDto,
  type EditionsQuery,
  editionsQuerySchema,
  type IsbnResult,
  type SearchBooksQuery,
  type SearchBooksResponse,
  searchBooksQuerySchema,
  type SeriesDetail,
  type WorkDetail,
} from '@verso/shared';
import { RateLimit, RateLimitBucket } from '../../common/rate-limit/rate-limit.js';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { CatalogService } from './catalog.service.js';
import { ManualBookService } from './manual-book.service.js';

/**
 * HTTP and validation only. Refs, ISBNs and series ids are validated in the service,
 * so a bad one is 400 INVALID_REF / INVALID_ISBN rather than a generic validation error.
 */
@Controller('v1')
@UseGuards(SessionGuard, UserThrottlerGuard)
@RateLimit(RateLimitBucket.CATALOG_READ)
export class CatalogController {
  constructor(
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(ManualBookService) private readonly manualBooks: ManualBookService,
  ) {}

  @Get('search/books')
  @RateLimit(RateLimitBucket.SEARCH)
  searchBooks(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(searchBooksQuerySchema)) query: SearchBooksQuery,
  ): Promise<SearchBooksResponse> {
    return this.catalog.searchBooks(user.id, query);
  }

  @Get('works/:ref')
  getWork(
    @CurrentUser() user: AuthUser,
    @Param('ref') ref: string,
    @Query(new ZodValidationPipe(workQuerySchema)) query: WorkQuery,
  ): Promise<WorkDetail> {
    return this.catalog.getWork(user.id, ref, query.locale);
  }

  @Get('works/:ref/editions')
  getEditions(
    @CurrentUser() user: AuthUser,
    @Param('ref') ref: string,
    @Query(new ZodValidationPipe(editionsQuerySchema)) query: EditionsQuery,
  ): Promise<EditionDto[]> {
    return this.catalog.getEditions(user.id, ref, query.language);
  }

  @Get('authors/:ref')
  getAuthor(
    @CurrentUser() user: AuthUser,
    @Param('ref') ref: string,
    @Query(new ZodValidationPipe(authorQuerySchema)) query: WorkQuery,
  ): Promise<AuthorDetail> {
    return this.catalog.getAuthor(user.id, ref, query.locale);
  }

  @Get('series/:id')
  getSeries(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<SeriesDetail> {
    return this.catalog.getSeries(user.id, id);
  }

  @Get('isbn/:isbn')
  lookupIsbn(@Param('isbn') isbn: string): Promise<IsbnResult> {
    return this.catalog.lookupIsbn(isbn);
  }

  @Post('books/manual')
  @RateLimit(RateLimitBucket.WRITES)
  createManualBook(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createManualBookSchema)) body: CreateManualBookInput,
  ): Promise<ManualBookCreated> {
    return this.manualBooks.createManualBook(user.id, body);
  }

  @Post('books/manual/cover-upload-url')
  @RateLimit(RateLimitBucket.WRITES)
  @HttpCode(200)
  createCoverUpload(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(manualCoverUploadRequestSchema)) body: ManualCoverUploadRequest,
  ): Promise<SignedUpload> {
    return this.manualBooks.createCoverUpload(user.id, body);
  }
}
