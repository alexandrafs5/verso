import { readFileSync } from 'node:fs';
import { importJobSchema, type ImportJobDto } from '@verso/shared';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ORIGIN, type AdminTestApp, bootAdminApp } from '../admin/admin.test-support.js';
import type { InMemoryJobQueue } from '../../infra/jobs/in-memory-job-queue.js';
import { JOB_QUEUE } from '../../infra/jobs/job-queue.js';
import { IMPORT_GOODREADS_JOB } from './import-runner.js';
import { importJobKey } from './imports.tick-task.js';

const DOMAIN = '@v1-imports-enqueue.local';
const EXPORT = readFileSync(new URL('./domain/fixtures/goodreads-export.csv', import.meta.url));

describe('PUT /v1/imports/{id}/mapping enqueues the job (HTTP, real Postgres)', () => {
  let t: AdminTestApp;
  let alice: { cookie: string; id: string };
  let queue: InMemoryJobQueue;

  const upload = async (): Promise<ImportJobDto> => {
    const res = await request(t.server)
      .post('/api/v1/imports/goodreads')
      .set('Origin', ORIGIN)
      .set('Cookie', alice.cookie)
      .attach('file', EXPORT, 'export.csv');
    expect(res.status).toBe(201);
    return importJobSchema.parse(res.body);
  };
  const confirm = (job: ImportJobDto, cookie = alice.cookie) =>
    request(t.server)
      .put(`/api/v1/imports/${job.id}/mapping`)
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .send({ mapping: Object.fromEntries(job.shelves.map((s) => [s.key, s.target])) });

  beforeAll(async () => {
    t = await bootAdminApp(DOMAIN);
    alice = await t.createSession();
    queue = t.app.get<InMemoryJobQueue>(JOB_QUEUE);
  });

  beforeEach(async () => {
    queue.pending.length = 0;
    await t.prisma.importJob.deleteMany({ where: { userId: alice.id } });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await t.cleanUsers();
    await t.app.close();
  });

  it('enqueues one job with the import id and its singleton key after the mapping is saved', async () => {
    const job = await upload();
    expect(queue.pending).toHaveLength(0);
    expect((await confirm(job)).status).toBe(200);
    expect(queue.pending).toEqual([
      expect.objectContaining({
        name: IMPORT_GOODREADS_JOB,
        data: { importJobId: job.id },
        singletonKey: importJobKey(job.id),
      }),
    ]);
  });

  it('enqueues nothing for a rejected mapping or a second PUT', async () => {
    const job = await upload();
    const bad = await request(t.server)
      .put(`/api/v1/imports/${job.id}/mapping`)
      .set('Origin', ORIGIN)
      .set('Cookie', alice.cookie)
      .send({ mapping: {} });
    expect(bad.status).toBe(400);
    expect(queue.pending).toHaveLength(0);
    await confirm(job);
    expect((await confirm(job)).status).toBe(409);
    expect(queue.pending).toHaveLength(1);
  });

  it('answers 200 and keeps the job QUEUED when the enqueue fails', async () => {
    const job = await upload();
    vi.spyOn(queue, 'enqueue').mockRejectedValueOnce(new Error('queue down'));
    const res = await confirm(job);
    expect(res.status).toBe(200);
    expect(importJobSchema.parse(res.body).status).toBe('QUEUED');
    expect(queue.pending).toHaveLength(0);
  });
});
