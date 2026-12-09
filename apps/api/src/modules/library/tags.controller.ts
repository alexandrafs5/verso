import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  type CreateTagBody,
  createTagBodySchema,
  type Tag,
  type TagListResponse,
  tagIdSchema,
  type UpdateTagBody,
  updateTagBodySchema,
} from '@verso/shared';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { TagsService } from './tags.service.js';

/** HTTP and validation only. Writes count against the `writes` rate limit bucket. */
@Controller('v1/tags')
@UseGuards(SessionGuard, UserThrottlerGuard)
export class TagsController {
  constructor(@Inject(TagsService) private readonly tags: TagsService) {}

  /** Reads have no rate limit bucket. */
  @Get()
  list(@CurrentUser() user: AuthUser): Promise<TagListResponse> {
    return this.tags.list(user);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createTagBodySchema)) body: CreateTagBody,
  ): Promise<Tag> {
    return this.tags.create(user, body);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(tagIdSchema)) id: string,
    @Body(new ZodValidationPipe(updateTagBodySchema)) body: UpdateTagBody,
  ): Promise<Tag> {
    return this.tags.update(user, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(tagIdSchema)) id: string,
  ): Promise<void> {
    return this.tags.delete(user, id);
  }
}
