import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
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
import { isUniqueViolation } from '../../infra/prisma/unique-violation.js';
import type { AuthUser } from '../auth/index.js';
import { type TagRow, TagsRepository } from './tags.repository.js';

const nameTaken = () => new ApiException(HttpStatus.CONFLICT, ErrorCode.TAG_NAME_TAKEN);

// The same answer for a foreign tag, so it never says that the tag exists.
const tagNotFound = () => new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);

const toTag = ({ _count, ...tag }: TagRow): Tag => ({ ...tag, bookCount: _count.books });

/** Every method acts on the session user and never takes a user id from the client. */
@Injectable()
export class TagsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TagsRepository) private readonly repo: TagsRepository,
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

  /** Renames or recolors. A change of case alone is allowed: the row keeps its own name. */
  async update(user: AuthUser, id: string, body: UpdateTagBody): Promise<Tag> {
    let row: TagRow | null;
    try {
      row = await this.repo.update(user.id, id, body);
    } catch (error) {
      if (isUniqueViolation(error)) throw nameTaken();
      throw error;
    }
    if (!row) throw tagNotFound();
    return toTag(row);
  }

  async delete(user: AuthUser, id: string): Promise<void> {
    if (!(await this.repo.delete(user.id, id))) throw tagNotFound();
  }
}
