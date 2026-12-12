import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ErrorCode, problemSchema } from '@verso/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module.js';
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

    it('answers 200 with the tick time and no tasks for the right secret', async () => {
      const res = await request(server(app))
        .post('/internal/cron/tick')
        .set('x-cron-secret', SECRET);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ranAt: expect.any(String), tasks: [] });
      expect(Number.isNaN(Date.parse((res.body as { ranAt: string }).ranAt))).toBe(false);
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
