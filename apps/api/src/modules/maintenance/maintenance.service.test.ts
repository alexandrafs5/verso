import { describe, expect, it, vi } from 'vitest';
import { InMemoryExternalCache } from '../../infra/catalog/in-memory-external-cache.js';
import { StorageNotConfiguredError } from '../../infra/storage/file-storage.js';
import { InMemoryFileStorage } from '../../infra/storage/in-memory-file-storage.js';
import type { ImportsService } from '../imports/imports.service.js';
import type { NotificationsService } from '../notifications/index.js';
import { MaintenanceService } from './maintenance.service.js';

const NOW = new Date('2026-12-12T03:00:00.000Z');

function setup() {
  const cache = new InMemoryExternalCache();
  vi.spyOn(cache, 'deleteExpired').mockResolvedValue(3);
  const deleteOlderThan = vi.fn<(cutoff: Date) => Promise<number>>(async () => 5);
  const notifications = { deleteOlderThan } as unknown as NotificationsService;
  const storage = new InMemoryFileStorage();
  const deleteItems = vi.fn<(cutoff: Date) => Promise<number>>(async () => 7);
  const imports = { deleteItemsFinishedBefore: deleteItems } as unknown as ImportsService;
  return { cache, deleteOlderThan, deleteItems, notifications, storage, imports };
}

describe('MaintenanceService.run', () => {
  it('runs every step with its cutoff', async () => {
    const { cache, deleteOlderThan, deleteItems, notifications, storage, imports } = setup();
    await new MaintenanceService(cache, notifications, storage, imports).run(NOW);
    expect(cache.deleteExpired).toHaveBeenCalledTimes(1);
    expect(deleteOlderThan).toHaveBeenCalledWith(new Date('2026-09-13T03:00:00.000Z'));
    expect(deleteItems).toHaveBeenCalledWith(new Date('2026-11-12T03:00:00.000Z'));
    expect(storage.listRequests).toEqual([{ prefix: 'avatars/', limit: 1 }]);
  });

  it('runs every step and rejects when one fails', async () => {
    const { cache, deleteOlderThan, notifications, storage, imports } = setup();
    vi.spyOn(cache, 'deleteExpired').mockRejectedValue(new Error('db down'));
    await expect(
      new MaintenanceService(cache, notifications, storage, imports).run(NOW),
    ).rejects.toThrow(/at least one step failed/);
    expect(deleteOlderThan).toHaveBeenCalledTimes(1);
    expect(storage.listRequests).toHaveLength(1);
  });

  it('rejects when the storage call fails', async () => {
    const { cache, notifications, storage, imports } = setup();
    storage.failWith = new Error('403');
    await expect(
      new MaintenanceService(cache, notifications, storage, imports).run(NOW),
    ).rejects.toThrow();
  });

  it('skips the keep-alive when storage is not configured and still succeeds', async () => {
    const { cache, notifications, storage, imports } = setup();
    storage.failWith = new StorageNotConfiguredError();
    await expect(
      new MaintenanceService(cache, notifications, storage, imports).run(NOW),
    ).resolves.toBeUndefined();
  });

  it('logs counts only', async () => {
    const { cache, notifications, storage, imports } = setup();
    const service = new MaintenanceService(cache, notifications, storage, imports);
    const log = vi.spyOn(service['logger'], 'log').mockImplementation(() => {});
    await service.run(NOW);
    expect(log).toHaveBeenCalledWith(
      'maintenance.cleanup: cache=3 notifications=5 importItems=7 storage=ok',
    );
  });
});
