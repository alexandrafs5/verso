import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  type ImportItemsQuery,
  importItemsQuerySchema,
  type ImportItemsResponse,
  type ImportJobDto,
  type ImportMappingBody,
  importIdParamSchema,
  importMappingBodySchema,
  type LatestImportResponse,
  importItemIdParamSchema,
  type ResolveImportItemBody,
  resolveImportItemBodySchema,
  type ResolveImportItemResponse,
} from '@verso/shared';
import type { Request } from 'express';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { CsvUploadInterceptor } from './csv-upload.interceptor.js';
import { ImportResolver } from './import-resolver.js';
import { ImportsService } from './imports.service.js';

/** HTTP and validation only. The session user's own Goodreads imports (SPEC 54). */
@Controller('v1/imports')
@UseGuards(SessionGuard, UserThrottlerGuard)
export class ImportsController {
  constructor(
    @Inject(ImportsService) private readonly imports: ImportsService,
    @Inject(ImportResolver) private readonly resolver: ImportResolver,
  ) {}

  @Post('goodreads')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(CsvUploadInterceptor)
  upload(@CurrentUser() user: AuthUser, @Req() req: Request): Promise<ImportJobDto> {
    return this.imports.upload(user.id, req.file);
  }

  @Put(':id/mapping')
  confirmMapping(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(importIdParamSchema)) id: string,
    @Body(new ZodValidationPipe(importMappingBodySchema)) body: ImportMappingBody,
  ): Promise<ImportJobDto> {
    return this.imports.confirmMapping(user.id, id, body);
  }

  /** Declared before `:id`, which would otherwise take "latest". */
  @Get('latest')
  latest(@CurrentUser() user: AuthUser): Promise<LatestImportResponse> {
    return this.imports.latest(user.id);
  }

  @Get(':id/items')
  items(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(importIdParamSchema)) id: string,
    @Query(new ZodValidationPipe(importItemsQuerySchema)) query: ImportItemsQuery,
  ): Promise<ImportItemsResponse> {
    return this.imports.reviewItems(user.id, id, query);
  }

  @Post(':id/items/:itemId/resolve')
  @HttpCode(HttpStatus.OK)
  resolve(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(importIdParamSchema)) id: string,
    @Param('itemId', new ZodValidationPipe(importItemIdParamSchema)) itemId: string,
    @Body(new ZodValidationPipe(resolveImportItemBodySchema)) body: ResolveImportItemBody,
  ): Promise<ResolveImportItemResponse> {
    return this.resolver.resolve(user.id, id, itemId, body);
  }

  @Get(':id')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(importIdParamSchema)) id: string,
  ): Promise<ImportJobDto> {
    return this.imports.get(user.id, id);
  }
}
