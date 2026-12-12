import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  type BookTagsResponse,
  type CreateTagBody,
  ErrorCode,
  type Tag,
  type TagListResponse,
  TAGS_PER_USER_MAX,
  type UpdateTagBody,
} from '@verso/shared';
import { v7 as uuidv7 } from 'uuid';
import { ApiException } from '../../common/api-exception.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';
import { isUniqueViolation } from '../../infra/prisma/unique-violation.js';
import type { AuthUser } from '../auth/index.js';
import { LibraryRepository } from './library.repository.js';
import { type TagRow, TagsRepository } from './tags.repository.js';

const nameTaken = () => new ApiException(HttpStatus.CONFLICT, ErrorCode.TAG_NAME_TAKEN);

// The same answer for a foreign tag or book, so it never says that the row exists.
const notFound = () => new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);

const toTag = ({ _count, ...tag }: TagRow): Tag => ({ ...tag, bookCount: _count.books });

/** Every method acts on the session user and never takes a user id from the client. */
@Injectable()
export class TagsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TagsRepository) private readonly repo: TagsRepository,
    @Inject(LibraryRepository) private readonly books: LibraryRepository,
  ) {}

  async list(user: AuthUser): Promise<TagListResponse> {
    const rows = await this.repo.findAll(user.id);
    return { items: rows.map(toTag) };
  }

  async create(user: AuthUser, body: CreateTagBody): Promise<Tag> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.repo.lockForCreate(tx, user.id);
        if ((await this.repo.count(tx, user.id)) >= TAGS_PER_USER_MAX) {
          throw new ApiException(HttpStatus.CONFLICT, ErrorCode.TAG_LIMIT_REACHED);
        }
        return toTag(await this.repo.create(tx, { id: uuidv7(), userId: user.id, ...body }));
      });
    } catch (error) {
      // (userId, name) is unique and the name ignores case.
      if (isUniqueViolation(error)) throw nameTaken();
      throw error;
    }
  }

  /**
   * The ids of the user's tags with these names (case ignored), creating the missing ones with
   * `color`. At the tag limit the missing names are left out and `truncated` is true (SPEC 55).
   * Call it inside a transaction.
   */
  async findOrCreateByNames(
    tx: PrismaTransaction,
    userId: string,
    wanted: ReadonlyArray<{ name: string; color: Tag['color'] }>,
  ): Promise<{ ids: string[]; truncated: boolean }> {
    await this.repo.lockForCreate(tx, userId);
    const existing = await this.repo.findAllIn(tx, userId);
    const byName = new Map(existing.map((tag) => [tag.name.toLowerCase(), tag.id]));
    const ids: string[] = [];
    let truncated = false;
    for (const { name, color } of wanted) {
      let id = byName.get(name.toLowerCase());
      if (id === undefined) {
        if (byName.size >= TAGS_PER_USER_MAX) {
          truncated = true;
          continue;
        }
        id = uuidv7();
        await this.repo.create(tx, { id, userId, name, color });
        byName.set(name.toLowerCase(), id);
      }
      ids.push(id);
    }
    return { ids, truncated };
  }

  /** Renames or recolors. A change of case alone is allowed: the row keeps its own name. */
  async update(user: AuthUser, id: string, body: UpdateTagBody): Promise<Tag> {
    let row: TagRow | null;
    try {
      row = await this.repo.update(user.id, id, body);
    } catch (error) {
      if (isUniqueViolation(error)) throw nameTaken();
      throw error;
    }
    if (!row) throw notFound();
    return toTag(row);
  }

  async delete(user: AuthUser, id: string): Promise<void> {
    if (!(await this.repo.delete(user.id, id))) throw notFound();
  }

  /**
   * Replaces the tag set of one book. The book row is locked as in a status change. A tag that is
   * not the user's writes nothing.
   */
  setForBook(user: AuthUser, userBookId: string, tagIds: string[]): Promise<BookTagsResponse> {
    const wanted = [...new Set(tagIds)];
    return this.prisma.$transaction(async (tx) => {
      if (!(await this.books.lockActive(tx, user.id, userBookId))) throw notFound();
      const tags = await this.repo.lockOwned(tx, user.id, wanted);
      if (tags.length !== wanted.length) {
        throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.TAG_NOT_FOUND);
      }
      await this.repo.setBookTags(tx, userBookId, wanted);
      return { userBookId, tags };
    });
  }
}
