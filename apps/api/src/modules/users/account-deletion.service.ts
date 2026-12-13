import { Inject, Injectable, Logger } from '@nestjs/common';
import { ErrorCode } from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import { FILE_STORAGE, type FileStorage } from '../../infra/storage/file-storage.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { unreferencedPaths } from './domain/account-files.js';
import { UsersRepository } from './users.repository.js';

/** Far above what one of the few users can upload. */
const MAX_OBJECTS = 1000;

/** `DELETE /v1/me` (SPEC 59). Acts only on the session user. */
@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    @Inject(UsersRepository) private readonly users: UsersRepository,
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  async delete(userId: string, typedUsername: string): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user?.username || user.username.toLowerCase() !== typedUsername.trim().toLowerCase()) {
      throw new ApiException(400, ErrorCode.USERNAME_MISMATCH);
    }
    // Read first: deleting the user clears the creator of their works.
    const workIds = await this.catalog.privateManualWorkIds(userId);
    await this.users.deleteById(userId);
    // The account is gone from here on: a failure leaves only rows and objects nobody can see.
    await this.bestEffort('works', () => this.catalog.deleteUnusedPrivateWorks(workIds));
    await this.bestEffort('avatars', () => this.deleteAvatars(userId));
    await this.bestEffort('covers', () => this.deleteUnusedCovers(userId));
  }

  private async deleteAvatars(userId: string): Promise<void> {
    const paths = await this.storage.list(`avatars/${userId}/`, MAX_OBJECTS);
    for (const path of paths) await this.storage.delete(path);
  }

  /** A cover of an approved work stays: other readers see it. */
  private async deleteUnusedCovers(userId: string): Promise<void> {
    const paths = await this.storage.list(`covers/${userId}/`, MAX_OBJECTS);
    if (paths.length === 0) return;
    const objects = paths.map((path) => ({ path, url: this.storage.publicUrl(path) }));
    const used = await this.catalog.usedCoverUrls(objects.map((object) => object.url));
    for (const path of unreferencedPaths(objects, used)) await this.storage.delete(path);
  }

  private async bestEffort(step: string, action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      this.logger.warn(
        `Account deletion step "${step}" failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
