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
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  type ImportJobDto,
  type ImportMappingBody,
  importIdParamSchema,
  importMappingBodySchema,
} from '@verso/shared';
import type { Request } from 'express';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { CsvUploadInterceptor } from './csv-upload.interceptor.js';
import { ImportsService } from './imports.service.js';

/** HTTP and validation only. The session user's own Goodreads imports (SPEC 54). */
@Controller('v1/imports')
@UseGuards(SessionGuard, UserThrottlerGuard)
export class ImportsController {
  constructor(@Inject(ImportsService) private readonly imports: ImportsService) {}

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

  @Get(':id')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(importIdParamSchema)) id: string,
  ): Promise<ImportJobDto> {
    return this.imports.get(user.id, id);
  }
}
