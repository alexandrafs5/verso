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
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type AddToLibraryBody,
  addToLibraryBodySchema,
  type AddToLibraryResponse,
  type ArchivedQuery,
  archivedQuerySchema,
  type ArchivedResponse,
  type BookTagsResponse,
  type HiddenQuery,
  hiddenQuerySchema,
  type HiddenResponse,
  type LibraryDetail,
  type LibraryQuery,
  libraryQuerySchema,
  type LibraryResponse,
  type LibraryStatus,
  type SetBookTagsBody,
  setBookTagsBodySchema,
  type UpdateLibraryBody,
  updateLibraryBodySchema,
  userBookIdSchema,
} from '@verso/shared';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { LibraryListService } from './library-list.service.js';
import { LibraryService } from './library.service.js';
import { TagsService } from './tags.service.js';

/** HTTP and validation only. Writes count against the `writes` rate limit bucket. */
@Controller('v1/library')
@UseGuards(SessionGuard, UserThrottlerGuard)
export class LibraryController {
  constructor(
    @Inject(LibraryService) private readonly library: LibraryService,
    @Inject(LibraryListService) private readonly libraryList: LibraryListService,
    @Inject(TagsService) private readonly tags: TagsService,
  ) {}

  /** Reads have no rate limit bucket. */
  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(libraryQuerySchema)) query: LibraryQuery,
  ): Promise<LibraryResponse> {
    return this.libraryList.list(user, query);
  }

  /** Declared before `GET :id`, or "archived" would be read as an id. */
  @Get('archived')
  archived(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(archivedQuerySchema)) query: ArchivedQuery,
  ): Promise<ArchivedResponse> {
    return this.libraryList.listArchived(user, query);
  }

  /** Declared before `GET :id`, as `archived` is (SPEC 44). */
  @Get('hidden')
  hidden(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(hiddenQuerySchema)) query: HiddenQuery,
  ): Promise<HiddenResponse> {
    return this.libraryList.listHidden(user, query);
  }

  @Get(':id')
  detail(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
  ): Promise<LibraryDetail> {
    return this.libraryList.detail(user, id);
  }

  @Post()
  add(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(addToLibraryBodySchema)) body: AddToLibraryBody,
  ): Promise<AddToLibraryResponse> {
    return this.library.add(user, body);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
    @Body(new ZodValidationPipe(updateLibraryBodySchema)) body: UpdateLibraryBody,
  ): Promise<LibraryStatus> {
    return this.library.update(user, id, body);
  }

  @Put(':id/tags')
  setTags(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
    @Body(new ZodValidationPipe(setBookTagsBodySchema)) body: SetBookTagsBody,
  ): Promise<BookTagsResponse> {
    return this.tags.setForBook(user, id, body.tagIds);
  }

  // Named actions change an existing book, so they answer 200 and not the 201 of a POST.

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  archive(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
  ): Promise<LibraryStatus> {
    return this.library.archive(user, id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  restore(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
  ): Promise<LibraryStatus> {
    return this.library.restore(user, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
  ): Promise<void> {
    return this.library.remove(user, id);
  }

  @Post(':id/finish')
  @HttpCode(HttpStatus.OK)
  finish(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
  ): Promise<LibraryStatus> {
    return this.library.changeStatus(user, id, { type: 'finish' });
  }

  @Post(':id/abandon')
  @HttpCode(HttpStatus.OK)
  abandon(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
  ): Promise<LibraryStatus> {
    return this.library.changeStatus(user, id, { type: 'abandon' });
  }

  @Post(':id/resume')
  @HttpCode(HttpStatus.OK)
  resume(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
  ): Promise<LibraryStatus> {
    return this.library.changeStatus(user, id, { type: 'resume' });
  }

  @Post(':id/start-over')
  @HttpCode(HttpStatus.OK)
  startOver(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
  ): Promise<LibraryStatus> {
    return this.library.changeStatus(user, id, { type: 'startOver' });
  }

  @Post(':id/reread')
  @HttpCode(HttpStatus.OK)
  reread(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
  ): Promise<LibraryStatus> {
    return this.library.changeStatus(user, id, { type: 'reread' });
  }
}
