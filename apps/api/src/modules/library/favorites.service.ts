import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ErrorCode, type FavoritesBody, type FavoritesResponse } from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { AuthUser } from '../auth/index.js';
import { FavoritesRepository } from './favorites.repository.js';

/** The four books pinned on the user's profile (SPEC 42). Acts on the session user only. */
@Injectable()
export class FavoritesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FavoritesRepository) private readonly repo: FavoritesRepository,
  ) {}

  /** Replaces the list. Every work must sit in an active book that is shown on the profile. */
  async replace(user: AuthUser, { workRefs }: FavoritesBody): Promise<FavoritesResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.repo.lock(tx, user.id);
      const pinnable = await this.repo.findPinnableWorkIds(tx, user.id, workRefs);
      if (workRefs.some((id) => !pinnable.has(id))) {
        throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.FAVORITE_NOT_IN_LIBRARY);
      }
      await this.repo.replace(tx, user.id, workRefs);
      const rows = await this.repo.findBooks(tx, user.id, workRefs);
      const byWork = new Map(rows.map((row) => [row.workId, row]));
      return {
        favorites: workRefs.flatMap((id) => {
          const row = byWork.get(id);
          return row
            ? [
                {
                  workRef: row.work.id,
                  title: row.work.title,
                  authors: row.work.authors.map(({ author }) => author.name),
                  coverUrl: row.edition.coverUrl,
                },
              ]
            : [];
        }),
      };
    });
  }
}
