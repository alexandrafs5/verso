import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module.js';
import { InMemoryJobQueue } from '../../infra/jobs/in-memory-job-queue.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { IMPORT_GOODREADS_JOB, STALE_AFTER_MS } from './import-runner.js';
import { ImportsRepository } from './imports.repository.js';
import { ImportsTickTask, importJobKey } from './imports.tick-task.js';

process.env['BETTER_AUTH_SECRET'] ??= 'test-secret-test-secret-test-secret';
process.env['BETTER_AUTH_URL'] ??= 'http://localhost:3000';
process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';

const TAG = `it${Date.now().toString(36)}`;
const NOW = new Date();
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

describe('ImportsTickTask (real Postgres, in-memory queue)', () => {
  let prisma: PrismaService;
  let task: ImportsTickTask;
  let queue: InMemoryJobQueue;
  let close: () => Promise<void>;
  let userId: string;

  const job = async (
    status: 'AWAITING_MAPPING' | 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED',
    heartbeatAt: Date | null,
    updatedAt?: Date,
  ) => {
    const id = uuidv7();
    await prisma.importJob.create({
      data: {
        id,
        userId,
        source: 'GOODREADS',
        status,
        detectedShelves: [],
        totalRows: 1,
        heartbeatAt,
      },
    });
    if (updatedAt) {
      // `updatedAt` is managed by Prisma, so write it with SQL.
      await prisma.$executeRaw`UPDATE "ImportJob" SET "updatedAt" = ${updatedAt} WHERE "id" = ${id}`;
    }
    return id;
  };

  beforeAll(async () => {
    const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
    prisma = app.get(PrismaService);
    task = new ImportsTickTask(app.get(ImportsRepository), (queue = new InMemoryJobQueue()));
    close = () => app.close();
  });

  afterEach(async () => {
    queue.pending.length = 0;
    await prisma.user.deleteMany({ where: { name: { startsWith: TAG } } });
  });

  afterAll(async () => {
    await close();
  });

  const newUser = async () => {
    userId = uuidv7();
    await prisma.user.create({
      data: { id: userId, email: `${TAG}-${userId}@example.com`, name: `${TAG} user` },
    });
  };

  it('enqueues a stale RUNNING job and a QUEUED job older than 5 minutes, each with its key', async () => {
    await newUser();
    const stale = await job('RUNNING', minutesAgo(6));
    const lost = await job('QUEUED', null, minutesAgo(6));
    await task.run(NOW);
    expect(queue.pending.map((p) => [p.name, p.data, p.singletonKey]).sort()).toEqual(
      [
        [IMPORT_GOODREADS_JOB, { importJobId: stale }, importJobKey(stale)],
        [IMPORT_GOODREADS_JOB, { importJobId: lost }, importJobKey(lost)],
      ].sort(),
    );
  });

  it('leaves alone fresh, finished and unconfirmed jobs', async () => {
    await newUser();
    await job('RUNNING', minutesAgo(1));
    await job('QUEUED', null, minutesAgo(1));
    await job('RUNNING', minutesAgo(1), minutesAgo(30));
    await job('COMPLETED', minutesAgo(60));
    await job('FAILED', minutesAgo(60));
    await job('AWAITING_MAPPING', null, minutesAgo(60));
    await task.run(NOW);
    expect(queue.pending).toHaveLength(0);
  });

  it('uses the same 5 minute limit as the worker', () => {
    expect(STALE_AFTER_MS).toBe(5 * 60_000);
  });
});
