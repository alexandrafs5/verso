import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  EXTERNAL_CACHE_STORE,
  type ExternalCacheStore,
} from '../../infra/catalog/external-cache.js';
import {
  FILE_STORAGE,
  type FileStorage,
  StorageNotConfiguredError,
} from '../../infra/storage/file-storage.js';
import { ImportsService } from '../imports/imports.service.js';
import { NotificationsService } from '../notifications/index.js';
import { importItemCutoff, notificationCutoff } from './domain/retention.js';

export const MAINTENANCE_CLEANUP_JOB = 'maintenance.cleanup';

/** Any Storage API call counts as activity for the free Supabase project; the result is unused. */
const KEEP_ALIVE_PREFIX = 'avatars/';

type StepOutcome = { ok: true; detail: string } | { ok: false };

/** The four cleanup steps. Each runs even if an earlier one failed (SPEC 49). */
@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger(MaintenanceService.name);

  constructor(
    @Inject(EXTERNAL_CACHE_STORE) private readonly cache: ExternalCacheStore,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(ImportsService) private readonly imports: ImportsService,
  ) {}

  /** Throws after all steps ran if any failed, so the queue retries. Logs counts only. */
  async run(now: Date): Promise<void> {
    const cache = await this.step('cache', async () => `${await this.cache.deleteExpired()}`);
    const notifications = await this.step(
      'notifications',
      async () => `${await this.notifications.deleteOlderThan(notificationCutoff(now))}`,
    );
    const importItems = await this.step(
      'import-items',
      async () => `${await this.imports.deleteItemsFinishedBefore(importItemCutoff(now))}`,
    );
    const storage = await this.step('storage', () => this.keepAlive());

    const detail = (outcome: StepOutcome): string => (outcome.ok ? outcome.detail : 'failed');
    this.logger.log(
      `${MAINTENANCE_CLEANUP_JOB}: cache=${detail(cache)} notifications=${detail(notifications)} importItems=${detail(importItems)} storage=${detail(storage)}`,
    );
    if (![cache, notifications, importItems, storage].every((outcome) => outcome.ok)) {
      throw new Error(`${MAINTENANCE_CLEANUP_JOB}: at least one step failed`);
    }
  }

  private async keepAlive(): Promise<string> {
    try {
      await this.storage.list(KEEP_ALIVE_PREFIX, 1);
      return 'ok';
    } catch (error) {
      if (error instanceof StorageNotConfiguredError) return 'skipped';
      throw error;
    }
  }

  private async step(name: string, action: () => Promise<string>): Promise<StepOutcome> {
    try {
      return { ok: true, detail: await action() };
    } catch (error) {
      this.logger.error(
        `${MAINTENANCE_CLEANUP_JOB}: step "${name}" failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { ok: false };
    }
  }
}
