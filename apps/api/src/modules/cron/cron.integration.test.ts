import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ErrorCode, problemSchema } from '@verso/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import {
  EXTERNAL_CACHE_STORE,
  type ExternalCacheStore,
} from '../../infra/catalog/external-cache.js';
import type { InMemoryJobQueue } from '../../infra/jobs/in-memory-job-queue.js';
import { JOB_QUEUE } from '../../infra/jobs/job-queue.js';
import { FILE_STORAGE, type FileStorage } from '../../infra/storage/file-storage.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { setupApp } from '../../setup-app.js';

process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';
const SECRET = 'integration-cron-secret';

async function createApp(secret: string | undefined): Promise<INestApplication> {
  if (secret === undefined) delete process.env['CRON_SECRET'];
  else process.env['CRON_SECRET'] = secret;
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    logger: false,
    bodyParser: false,
  });
  setupApp(app);
  await app.init();
  return app;
}

const server = (app: INestApplication) => app.getHttpServer() as Parameters<typeof request>[0];

describe('POST /internal/cron/tick', () => {
  describe('with a secret configured', () => {
    let app: INestApplication;
    beforeAll(async () => {
      app = await createApp(SECRET);
    });
    afterAll(async () => {
      await app.close();
    });

    it('answers 200 with the tick time and the cleanup task for the right secret', async () => {
      const res = await request(server(app))
        .post('/internal/cron/tick')
        .set('x-cron-secret', SECRET);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        ranAt: expect.any(String),
        tasks: [
          { name: 'maintenance.cleanup', outcome: 'ok' },
          { name: 'import.goodreads', outcome: 'ok' },
        ],
      });
      expect(Number.isNaN(Date.parse((res.body as { ranAt: string }).ranAt))).toBe(false);
    });

    it('enqueues one cleanup job per day, and the job deletes expired cache rows and old notifications', async () => {
      // The local .env may configure real Supabase; tests never reach the network.
      const listSpy = vi.spyOn(app.get<FileStorage>(FILE_STORAGE), 'list').mockResolvedValue([]);
      const queue = app.get<InMemoryJobQueue>(JOB_QUEUE);
      const prisma = app.get(PrismaService);
      const cache = app.get<ExternalCacheStore>(EXTERNAL_CACHE_STORE);
      const tag = `cron_${Date.now().toString(36)}`;
      const email = `${tag}@cron-test.local`;
      const user = await prisma.user.create({
        data: { id: tag, email, name: 'Cron Test', emailVerified: true },
      });
      try {
        await prisma.externalCache.create({
          data: {
            id: `${tag}_old`,
            key: `${tag}:old`,
            payload: {},
            expiresAt: new Date(Date.now() - 1000),
          },
        });
        await cache.set(`${tag}:fresh`, { ok: true }, 3600);
        const day = 24 * 60 * 60 * 1000;
        await prisma.notification.createMany({
          data: [
            {
              id: `${tag}_n_old`,
              userId: user.id,
              type: 'IMPORT_FINISHED',
              createdAt: new Date(Date.now() - 91 * day),
            },
            {
              id: `${tag}_n_new`,
              userId: user.id,
              type: 'IMPORT_FINISHED',
              createdAt: new Date(Date.now() - 89 * day),
            },
          ],
        });

        const tick = () =>
          request(server(app)).post('/internal/cron/tick').set('x-cron-secret', SECRET);
        await tick().expect(200);
        await tick().expect(200);
        const pending = queue.pending.filter((job) => job.name === 'maintenance.cleanup');
        expect(pending).toHaveLength(1);

        await queue.runPending('maintenance.cleanup');

        expect(await prisma.externalCache.findUnique({ where: { id: `${tag}_old` } })).toBeNull();
        expect(await cache.get(`${tag}:fresh`)).toEqual({ ok: true });
        const ids = (await prisma.notification.findMany({ where: { userId: user.id } })).map(
          (n) => n.id,
        );
        expect(ids).toEqual([`${tag}_n_new`]);

        await tick().expect(200);
        expect(queue.pending.filter((job) => job.name === 'maintenance.cleanup')).toHaveLength(0);
      } finally {
        listSpy.mockRestore();
        await prisma.externalCache.deleteMany({ where: { key: { startsWith: tag } } });
        await prisma.user.delete({ where: { id: user.id } });
      }
    });

    it('answers 401 problem+json UNAUTHENTICATED without the header', async () => {
      const res = await request(server(app)).post('/internal/cron/tick');
      expect(res.status).toBe(401);
      expect(problemSchema.parse(res.body).code).toBe(ErrorCode.UNAUTHENTICATED);
    });

    it('answers 401 for a wrong secret', async () => {
      const res = await request(server(app))
        .post('/internal/cron/tick')
        .set('x-cron-secret', 'nope');
      expect(res.status).toBe(401);
    });

    it('is not served under the /api prefix', async () => {
      const res = await request(server(app))
        .post('/api/internal/cron/tick')
        .set('x-cron-secret', SECRET);
      expect(res.status).not.toBe(200);
    });
  });

  describe('with no secret configured', () => {
    let app: INestApplication;
    beforeAll(async () => {
      app = await createApp(undefined);
    });
    afterAll(async () => {
      await app.close();
    });

    it('rejects every call', async () => {
      const bare = await request(server(app)).post('/internal/cron/tick');
      const empty = await request(server(app)).post('/internal/cron/tick').set('x-cron-secret', '');
      expect(bare.status).toBe(401);
      expect(empty.status).toBe(401);
    });
  });
});
