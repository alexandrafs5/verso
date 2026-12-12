import { describe, expect, it } from 'vitest';
import { InMemoryJobQueue } from '../../infra/jobs/in-memory-job-queue.js';
import { MaintenanceTickTask } from './maintenance.tick-task.js';

describe('MaintenanceTickTask', () => {
  it('enqueues the cleanup job throttled to one per day', async () => {
    const queue = new InMemoryJobQueue();
    await new MaintenanceTickTask(queue).run();
    expect(queue.pending).toHaveLength(1);
    expect(queue.pending[0]).toMatchObject({
      name: 'maintenance.cleanup',
      singletonKey: 'maintenance.cleanup',
      singletonSeconds: 86_400,
    });
  });

  it('adds no second job on the next tick, even after the first ran', async () => {
    const queue = new InMemoryJobQueue();
    queue.work('maintenance.cleanup', async () => {});
    const task = new MaintenanceTickTask(queue);
    await task.run();
    await queue.runPending('maintenance.cleanup');
    await task.run();
    expect(queue.pending).toHaveLength(0);
  });
});
