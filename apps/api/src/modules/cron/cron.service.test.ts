import { describe, expect, it, vi } from 'vitest';
import { CronService } from './cron.service.js';
import type { TickTask } from './tick-task.js';

const NOW = new Date('2026-12-11T10:00:00.000Z');

describe('CronService.runTick', () => {
  it('returns an empty task list when nothing is registered', async () => {
    expect(await new CronService([]).runTick(NOW)).toEqual({
      ranAt: '2026-12-11T10:00:00.000Z',
      tasks: [],
    });
  });

  it('runs every task with the tick time', async () => {
    const a: TickTask = { name: 'a', run: vi.fn(async () => {}) };
    const b: TickTask = { name: 'b', run: vi.fn(async () => {}) };
    const result = await new CronService([a, b]).runTick(NOW);
    expect(a.run).toHaveBeenCalledWith(NOW);
    expect(b.run).toHaveBeenCalledWith(NOW);
    expect(result.tasks).toEqual([
      { name: 'a', outcome: 'ok' },
      { name: 'b', outcome: 'ok' },
    ]);
  });

  it('reports a throwing task as failed and still runs the others', async () => {
    const bad: TickTask = {
      name: 'bad',
      run: vi.fn(async () => {
        throw new Error('boom');
      }),
    };
    const good: TickTask = { name: 'good', run: vi.fn(async () => {}) };
    const result = await new CronService([bad, good]).runTick(NOW);
    expect(good.run).toHaveBeenCalled();
    expect(result.tasks).toEqual([
      { name: 'bad', outcome: 'failed' },
      { name: 'good', outcome: 'ok' },
    ]);
  });
});
