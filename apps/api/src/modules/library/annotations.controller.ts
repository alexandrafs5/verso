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
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type Annotation,
  annotationIdSchema,
  type AnnotationList,
  type AnnotationListQuery,
  annotationListQuerySchema,
  type CreateAnnotationBody,
  createAnnotationBodySchema,
  type CreateNoteBody,
  createNoteBodySchema,
  noteIdSchema,
  type UpdateAnnotationBody,
  updateAnnotationBodySchema,
  type UpdateNoteBody,
  updateNoteBodySchema,
  userBookIdSchema,
} from '@verso/shared';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { LibraryAnnotationsService } from './library-annotations.service.js';

/** HTTP and validation only. Writes count against the `writes` rate limit bucket (SPEC 32). */
@Controller('v1')
@UseGuards(SessionGuard, UserThrottlerGuard)
export class AnnotationsController {
  constructor(
    @Inject(LibraryAnnotationsService) private readonly annotations: LibraryAnnotationsService,
  ) {}

  /** Reads have no rate limit bucket. */
  @Get('library/:id/annotations')
  list(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
    @Query(new ZodValidationPipe(annotationListQuerySchema)) query: AnnotationListQuery,
  ): Promise<AnnotationList> {
    return this.annotations.list(user, id, query);
  }

  @Post('library/:id/annotations')
  create(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
    @Body(new ZodValidationPipe(createAnnotationBodySchema)) body: CreateAnnotationBody,
  ): Promise<Annotation> {
    return this.annotations.create(user, id, body);
  }

  @Patch('annotations/:id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(annotationIdSchema)) id: string,
    @Body(new ZodValidationPipe(updateAnnotationBodySchema)) body: UpdateAnnotationBody,
  ): Promise<Annotation> {
    return this.annotations.update(user, id, body);
  }

  @Delete('annotations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(annotationIdSchema)) id: string,
  ): Promise<void> {
    return this.annotations.remove(user, id);
  }

  @Post('annotations/:id/notes')
  createNote(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(annotationIdSchema)) id: string,
    @Body(new ZodValidationPipe(createNoteBodySchema)) body: CreateNoteBody,
  ): Promise<Annotation> {
    return this.annotations.createNote(user, id, body);
  }

  @Patch('notes/:id')
  updateNote(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(noteIdSchema)) id: string,
    @Body(new ZodValidationPipe(updateNoteBodySchema)) body: UpdateNoteBody,
  ): Promise<Annotation> {
    return this.annotations.updateNote(user, id, body);
  }

  @Delete('notes/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeNote(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(noteIdSchema)) id: string,
  ): Promise<void> {
    return this.annotations.removeNote(user, id);
  }
}
