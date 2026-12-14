import { readFileSync } from 'node:fs';
import { importJobSchema, problemSchema, type ImportJobDto } from '@verso/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ORIGIN, type AdminTestApp, bootAdminApp } from '../admin/admin.test-support.js';
import { ImportsService } from './imports.service.js';

const DOMAIN = '@v1-imports.local';
const fixture = (name: string) =>
  readFileSync(new URL(`./domain/fixtures/${name}`, import.meta.url));
const EXPORT = fixture('goodreads-export.csv');

describe('Goodreads import upload, mapping and status (HTTP, real Postgres)', () => {
  let t: AdminTestApp;
  let alice: { cookie: string; id: string };
  let bob: { cookie: string; id: string };

  const upload = (cookie: string | undefined, file?: Buffer, field = 'file') => {
    const req = request(t.server).post('/api/v1/imports/goodreads').set('Origin', ORIGIN);
    if (cookie) req.set('Cookie', cookie);
    return file ? req.attach(field, file, 'export.csv') : req;
  };
  const putMapping = (cookie: string | undefined, id: string, body: unknown) => {
    const req = request(t.server).put(`/api/v1/imports/${id}/mapping`).set('Origin', ORIGIN);
    return (cookie ? req.set('Cookie', cookie) : req).send(body as object);
  };
  const getJob = (cookie: string | undefined, id: string) => {
    const req = request(t.server).get(`/api/v1/imports/${id}`);
    return cookie ? req.set('Cookie', cookie) : req;
  };
  const expectProblem = (res: request.Response, status: number, code: string) => {
    expect(res.status).toBe(status);
    expect(problemSchema.parse(res.body).code).toBe(code);
  };
  const uploaded = async (cookie: string, file: Buffer = EXPORT): Promise<ImportJobDto> => {
    const res = await upload(cookie, file);
    expect(res.status).toBe(201);
    return importJobSchema.parse(res.body);
  };
  const defaultMapping = (job: ImportJobDto) =>
    Object.fromEntries(job.shelves.map((shelf) => [shelf.key, shelf.target]));
  const csv = (rows: number) =>
    Buffer.from(
      [
        'Title,Author,Exclusive Shelf',
        ...Array.from({ length: rows }, (_, i) => `B${i},A,read`),
      ].join('\n'),
    );

  beforeAll(async () => {
    t = await bootAdminApp(DOMAIN);
    alice = await t.createSession();
    bob = await t.createSession();
  });

  beforeEach(async () => {
    await t.prisma.importJob.deleteMany({ where: { userId: { in: [alice.id, bob.id] } } });
  });

  afterAll(async () => {
    await t.cleanUsers();
    await t.app.close();
  });

  describe('POST /v1/imports/goodreads', () => {
    it('creates a job awaiting mapping with the default shelves and one item per row', async () => {
      const job = await uploaded(alice.cookie);
      expect(job).toMatchObject({
        status: 'AWAITING_MAPPING',
        totalRows: 10,
        processedRows: 0,
        importedCount: 0,
        needsReviewCount: 0,
        skippedCount: 0,
        error: null,
        finishedAt: null,
      });
      const byKey = Object.fromEntries(job.shelves.map((shelf) => [shelf.key, shelf]));
      expect(byKey['read']).toMatchObject({
        exclusive: true,
        target: { kind: 'STATUS', status: 'READ' },
      });
      expect(byKey['dnf']?.target).toEqual({ kind: 'STATUS', status: 'ABANDONED' });
      expect(job.shelves.some((shelf) => shelf.target.kind === 'TAG')).toBe(true);

      const items = await t.prisma.importItem.findMany({
        where: { importJobId: job.id },
        orderBy: { rowIndex: 'asc' },
      });
      expect(items.map((item) => item.rowIndex)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect(new Set(items.map((item) => item.status))).toEqual(new Set(['PENDING']));
      expect(items[0]?.raw).toMatchObject({ line: 1, title: 'The Salt Orchard' });
    });

    it('stores rows the parser rejects as SKIPPED and leaves them out of totalRows', async () => {
      const job = await uploaded(bob.cookie, fixture('goodreads-bad-rows.csv'));
      const skipped = await t.prisma.importItem.findMany({
        where: { importJobId: job.id, status: 'SKIPPED' },
        orderBy: { rowIndex: 'asc' },
      });
      expect(job.skippedCount).toBe(skipped.length);
      expect(job.skippedCount).toBe(2);
      expect(skipped.map((item) => item.message).sort()).toEqual([
        'INVALID_RATING',
        'MISSING_TITLE',
      ]);
      const total = await t.prisma.importItem.count({ where: { importJobId: job.id } });
      expect(job.totalRows).toBe(total - 2);
      expect((await getJob(bob.cookie, job.id)).body).toMatchObject({ skippedCount: 2 });
    });

    it('answers 400 IMPORT_FILE_INVALID for a CSV without Exclusive Shelf and stores nothing', async () => {
      const before = await t.prisma.importJob.count({ where: { userId: alice.id } });
      const res = await upload(alice.cookie, fixture('goodreads-missing-columns.csv'));
      expectProblem(res, 400, 'IMPORT_FILE_INVALID');
      expect(problemSchema.parse(res.body).detail).toContain('Exclusive Shelf');
      expect(await t.prisma.importJob.count({ where: { userId: alice.id } })).toBe(before);
    });

    it('answers 400 IMPORT_FILE_INVALID for no rows, a binary file and a missing file field', async () => {
      expectProblem(
        await upload(alice.cookie, Buffer.from('Title,Author,Exclusive Shelf\n')),
        400,
        'IMPORT_FILE_INVALID',
      );
      expectProblem(
        await upload(alice.cookie, Buffer.from([0, 159, 146, 150, 255, 0, 1, 2])),
        400,
        'IMPORT_FILE_INVALID',
      );
      expectProblem(await upload(alice.cookie), 400, 'IMPORT_FILE_INVALID');
      expectProblem(await upload(alice.cookie, EXPORT, 'other'), 400, 'IMPORT_FILE_INVALID');
    });

    it('answers 413 for a file over 5 MB and 400 for more than 5000 rows', async () => {
      const big = Buffer.concat([csv(1), Buffer.alloc(5 * 1024 * 1024 + 1, 'x')]);
      expectProblem(await upload(alice.cookie, big), 413, 'IMPORT_FILE_TOO_LARGE');
      expectProblem(await upload(alice.cookie, csv(5001)), 400, 'IMPORT_TOO_MANY_ROWS');
      expect((await upload(alice.cookie, csv(5000))).status).toBe(201);
    });

    it('replaces an AWAITING_MAPPING job and removes its items', async () => {
      const first = await uploaded(alice.cookie);
      const second = await uploaded(alice.cookie);
      expect(second.id).not.toBe(first.id);
      expect(await t.prisma.importJob.count({ where: { id: first.id } })).toBe(0);
      expect(await t.prisma.importItem.count({ where: { importJobId: first.id } })).toBe(0);
      expect(await t.prisma.importJob.count({ where: { userId: alice.id } })).toBe(1);
    });

    it('answers 409 IMPORT_IN_PROGRESS while a job is QUEUED or RUNNING, not after it ends', async () => {
      const job = await uploaded(alice.cookie);
      await putMapping(alice.cookie, job.id, { mapping: defaultMapping(job) });
      expectProblem(await upload(alice.cookie, EXPORT), 409, 'IMPORT_IN_PROGRESS');
      await t.prisma.importJob.update({ where: { id: job.id }, data: { status: 'RUNNING' } });
      expectProblem(await upload(alice.cookie, EXPORT), 409, 'IMPORT_IN_PROGRESS');
      expect(await t.prisma.importJob.count({ where: { userId: alice.id } })).toBe(1);
      await t.prisma.importJob.update({ where: { id: job.id }, data: { status: 'COMPLETED' } });
      const next = await uploaded(alice.cookie);
      expect(next.id).not.toBe(job.id);
      expect(await t.prisma.importJob.count({ where: { id: job.id } })).toBe(1);
    });

    it('lets two users upload at once and serializes one user', async () => {
      await t.prisma.importJob.deleteMany({ where: { userId: { in: [alice.id, bob.id] } } });
      const both = await Promise.all([upload(alice.cookie, EXPORT), upload(bob.cookie, EXPORT)]);
      expect(both.map((res) => res.status)).toEqual([201, 201]);
      const same = await Promise.all([upload(alice.cookie, EXPORT), upload(alice.cookie, EXPORT)]);
      expect(same.map((res) => res.status)).toEqual([201, 201]);
      expect(await t.prisma.importJob.count({ where: { userId: alice.id } })).toBe(1);
    });

    it('answers 401 without a session and stores nothing', async () => {
      const before = await t.prisma.importJob.count();
      expectProblem(await upload(undefined, EXPORT), 401, 'UNAUTHENTICATED');
      expect(await t.prisma.importJob.count()).toBe(before);
    });

    it('creates no library, catalog, reading or notification row', async () => {
      const counts = async () =>
        Promise.all([
          t.prisma.userBook.count({ where: { userId: alice.id } }),
          t.prisma.notification.count({ where: { userId: alice.id } }),
          t.prisma.tag.count({ where: { userId: alice.id } }),
        ]);
      const before = await counts();
      const job = await uploaded(alice.cookie);
      await putMapping(alice.cookie, job.id, { mapping: defaultMapping(job) });
      expect(await counts()).toEqual(before);
    });
  });

  describe('PUT /v1/imports/{id}/mapping', () => {
    let job: ImportJobDto;

    it('saves a changed mapping, queues the job and shows the saved targets', async () => {
      job = await uploaded(alice.cookie);
      const tag = job.shelves.find((shelf) => shelf.target.kind === 'TAG');
      expect(tag).toBeDefined();
      const mapping = {
        ...defaultMapping(job),
        [tag!.key]: { kind: 'STATUS', status: 'READING' },
      };
      const res = await putMapping(alice.cookie, job.id, { mapping });
      expect(res.status).toBe(200);
      const saved = importJobSchema.parse(res.body);
      expect(saved.status).toBe('QUEUED');
      expect(saved.shelves.find((shelf) => shelf.key === tag!.key)?.target).toEqual({
        kind: 'STATUS',
        status: 'READING',
      });
      expect((await getJob(alice.cookie, job.id)).body).toEqual(saved);
    });

    it('answers 409 IMPORT_NOT_AWAITING_MAPPING for a second PUT and keeps the first mapping', async () => {
      job = await uploaded(alice.cookie);
      expect(
        (await putMapping(alice.cookie, job.id, { mapping: defaultMapping(job) })).status,
      ).toBe(200);
      const before = (await getJob(alice.cookie, job.id)).body;
      const res = await putMapping(alice.cookie, job.id, {
        mapping: Object.fromEntries(job.shelves.map((s) => [s.key, { kind: 'TAG' }])),
      });
      expectProblem(res, 409, 'IMPORT_NOT_AWAITING_MAPPING');
      expect((await getJob(alice.cookie, job.id)).body).toEqual(before);
    });

    it('answers 400 for a missing key, an unknown key and an invalid target, and keeps the job awaiting', async () => {
      const fresh = await uploaded(alice.cookie);
      const full = defaultMapping(fresh);
      const [firstKey] = Object.keys(full);
      const missing = Object.fromEntries(Object.entries(full).filter(([key]) => key !== firstKey));
      expectProblem(
        await putMapping(alice.cookie, fresh.id, { mapping: missing }),
        400,
        'IMPORT_MAPPING_INVALID',
      );
      expectProblem(
        await putMapping(alice.cookie, fresh.id, { mapping: { ...full, nope: { kind: 'TAG' } } }),
        400,
        'IMPORT_MAPPING_INVALID',
      );
      expectProblem(
        await putMapping(alice.cookie, fresh.id, {
          mapping: { ...full, [firstKey!]: { kind: 'STATUS', status: 'DONE' } },
        }),
        400,
        'VALIDATION_ERROR',
      );
      expectProblem(await putMapping(alice.cookie, fresh.id, {}), 400, 'VALIDATION_ERROR');
      expect((await getJob(alice.cookie, fresh.id)).body).toMatchObject({
        status: 'AWAITING_MAPPING',
      });
      job = fresh;
    });

    it('lets exactly one of two parallel PUTs win', async () => {
      job = await uploaded(alice.cookie);
      const body = { mapping: defaultMapping(job) };
      const results = await Promise.all([
        putMapping(alice.cookie, job.id, body),
        putMapping(alice.cookie, job.id, body),
      ]);
      expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
    });

    it('answers 404 for another user, an unknown id and 400 for a non-UUID id', async () => {
      const mine = await uploaded(alice.cookie);
      const body = { mapping: defaultMapping(mine) };
      expectProblem(await putMapping(bob.cookie, mine.id, body), 404, 'IMPORT_NOT_FOUND');
      expectProblem(
        await putMapping(bob.cookie, '0190b1c2-3d4e-7f5a-8b6c-1d2e3f4a5b6c', body),
        404,
        'IMPORT_NOT_FOUND',
      );
      expectProblem(await putMapping(bob.cookie, 'nope', body), 400, 'VALIDATION_ERROR');
      expect((await getJob(alice.cookie, mine.id)).body).toMatchObject({
        status: 'AWAITING_MAPPING',
      });
    });

    it('answers 401 without a session', async () => {
      job = await uploaded(alice.cookie);
      expectProblem(await putMapping(undefined, job.id, { mapping: {} }), 401, 'UNAUTHENTICATED');
    });
  });

  describe('GET /v1/imports/{id}', () => {
    it('returns the job to its owner, 404 to another user or unknown id, 401 anonymous', async () => {
      const job = await uploaded(alice.cookie);
      const res = await getJob(alice.cookie, job.id);
      expect(res.status).toBe(200);
      expect(importJobSchema.parse(res.body)).toEqual(job);
      expectProblem(await getJob(bob.cookie, job.id), 404, 'IMPORT_NOT_FOUND');
      expectProblem(
        await getJob(alice.cookie, '0190b1c2-3d4e-7f5a-8b6c-1d2e3f4a5b6c'),
        404,
        'IMPORT_NOT_FOUND',
      );
      expectProblem(await getJob(undefined, job.id), 401, 'UNAUTHENTICATED');
    });
  });

  describe('GET /v1/imports/latest', () => {
    const latest = (cookie?: string) => {
      const req = request(t.server).get('/api/v1/imports/latest');
      return cookie ? req.set('Cookie', cookie) : req;
    };

    it('is null with no job, else the newest one of the session user', async () => {
      expect((await latest(alice.cookie)).body).toEqual({ job: null });
      const first = await uploaded(alice.cookie);
      await t.prisma.importJob.update({ where: { id: first.id }, data: { status: 'COMPLETED' } });
      const second = await uploaded(alice.cookie);
      expect((await latest(alice.cookie)).body.job).toMatchObject({
        id: second.id,
        reviewExpired: false,
      });
      expect((await latest(bob.cookie)).body).toEqual({ job: null });
    });

    it('says a finished job with no items has expired', async () => {
      const job = await uploaded(alice.cookie);
      await t.prisma.importItem.deleteMany({ where: { importJobId: job.id } });
      await t.prisma.importJob.update({ where: { id: job.id }, data: { status: 'COMPLETED' } });
      expect((await latest(alice.cookie)).body.job).toMatchObject({ reviewExpired: true });
    });

    it('needs a session', async () => {
      expect((await latest()).status).toBe(401);
    });
  });

  describe('GET /v1/imports/{id}/items', () => {
    const items = (cookie: string | undefined, id: string, query = 'status=NEEDS_REVIEW') => {
      const req = request(t.server).get(`/api/v1/imports/${id}/items?${query}`);
      return cookie ? req.set('Cookie', cookie) : req;
    };

    it('pages the review rows of the job in row order', async () => {
      const job = await uploaded(alice.cookie);
      await t.prisma.importItem.updateMany({
        where: { importJobId: job.id, rowIndex: { in: [1, 3, 5] } },
        data: { status: 'NEEDS_REVIEW', message: 'NO_MATCH' },
      });
      const first = (await items(alice.cookie, job.id, 'status=NEEDS_REVIEW&limit=2')).body;
      expect(first.items).toHaveLength(2);
      expect(first.items[0]).toMatchObject({ title: 'The Salt Orchard', reason: 'NO_MATCH' });
      expect(first.nextCursor).toBe('3');
      const rest = (
        await items(alice.cookie, job.id, `status=NEEDS_REVIEW&limit=2&cursor=${first.nextCursor}`)
      ).body;
      expect(rest.items).toHaveLength(1);
      expect(rest.nextCursor).toBeNull();
    });

    it('hides the job from others, needs a session and takes only NEEDS_REVIEW', async () => {
      const job = await uploaded(alice.cookie);
      expectProblem(await items(bob.cookie, job.id), 404, 'IMPORT_NOT_FOUND');
      expect((await items(undefined, job.id)).status).toBe(401);
      expect((await items(alice.cookie, job.id, 'status=IMPORTED')).status).toBe(400);
    });
  });

  it('cleanup deletes only the items of jobs finished before the cutoff', async () => {
    const cutoff = new Date('2026-11-12T00:00:00.000Z');
    const service = t.app.get(ImportsService);
    const finishedAt = async (
      cookie: string,
      status: 'COMPLETED' | 'RUNNING' | 'FAILED',
      date: string,
    ) => {
      const job = await uploaded(cookie);
      await t.prisma.importJob.update({
        where: { id: job.id },
        data: { status, finishedAt: status === 'RUNNING' ? null : new Date(date) },
      });
      return job.id;
    };
    const old = await finishedAt(alice.cookie, 'COMPLETED', '2026-11-11T00:00:00.000Z');
    const recent = await finishedAt(alice.cookie, 'COMPLETED', '2026-11-13T00:00:00.000Z');
    const running = await finishedAt(bob.cookie, 'RUNNING', '');

    const failed = await finishedAt(alice.cookie, 'FAILED', '2026-11-11T00:00:00.000Z');

    await service.deleteItemsFinishedBefore(cutoff);

    const count = (importJobId: string) => t.prisma.importItem.count({ where: { importJobId } });
    expect(await count(old)).toBe(0);
    expect(await count(recent)).toBe(10);
    expect(await count(running)).toBe(10);
    expect(await count(failed)).toBe(0);
    expect((await getJob(alice.cookie, old)).body).toMatchObject({
      reviewExpired: true,
      totalRows: 10,
    });
  });
});
