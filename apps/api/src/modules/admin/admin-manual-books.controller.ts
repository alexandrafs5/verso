import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type AdminManualBookDetail,
  type AdminManualBookList,
  type AdminManualBookListQuery,
  type AdminMergeBody,
  type AdminMergeResult,
  adminMergeBodySchema,
  adminManualBookListQuerySchema,
} from '@verso/shared';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { AdminGuard, CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { AdminManualBooksService } from './admin-manual-books.service.js';

/** HTTP and validation only. Every route needs the admin role (SPEC 51). */
@Controller('v1/admin/manual-books')
@UseGuards(SessionGuard, AdminGuard, UserThrottlerGuard)
export class AdminManualBooksController {
  constructor(@Inject(AdminManualBooksService) private readonly books: AdminManualBooksService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(adminManualBookListQuerySchema)) query: AdminManualBookListQuery,
  ): Promise<AdminManualBookList> {
    return this.books.list(query.status);
  }

  @Get(':workId')
  detail(@Param('workId') workId: string): Promise<AdminManualBookDetail> {
    return this.books.detail(workId);
  }

  @Post(':workId/approve')
  @HttpCode(HttpStatus.NO_CONTENT)
  approve(@Param('workId') workId: string): Promise<void> {
    return this.books.approve(workId);
  }

  @Post(':workId/reject')
  @HttpCode(HttpStatus.NO_CONTENT)
  reject(@Param('workId') workId: string): Promise<void> {
    return this.books.reject(workId);
  }

  @Post(':workId/merge')
  @HttpCode(HttpStatus.OK)
  merge(
    @CurrentUser() admin: AuthUser,
    @Param('workId') workId: string,
    @Body(new ZodValidationPipe(adminMergeBodySchema)) body: AdminMergeBody,
  ): Promise<AdminMergeResult> {
    return this.books.merge(admin, workId, body);
  }
}
