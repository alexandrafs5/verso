import {
  adminManualBookDetailSchema,
  adminManualBookListSchema,
  problemSchema,
} from '@verso/shared';
import type request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AdminTestApp, bootAdminApp } from './admin.test-support.js';

const TAG = `adm${Date.now().toString(36)}`;
const DOMAIN = '@v1-admin.local';

describe('Admin manual books: list and detail (HTTP, real Postgres)', () => {
  let t: AdminTestApp;
  let admin: { cookie: string; id: string };
  let creator: { cookie: string; id: string };

  const expectProblem = (res: request.Response, status: number, code: string) => {
    expect(res.status).toBe(status);
    expect(problemSchema.parse(res.body).code).toBe(code);
  };

  const createBook = async (title: string, who = creator) => {
    const res = await t.post('/books/manual', who.cookie, {
      title: `${TAG} ${title}`,
      authors: [`${TAG} Ana`],
      genres: ['fantasy'],
      series: { name: `${TAG} Saga`, position: 2 },
      pageCount: 300,
    });
    expect(res.status).toBe(201);
    return res.body as { workRef: string; editionRef: string };
  };

  beforeAll(async () => {
    t = await bootAdminApp(DOMAIN);
    admin = await t.createSession({ admin: true });
    creator = await t.createSession();
  });

  afterAll(async () => {
    await t.cleanUsers();
    await t.prisma.work.deleteMany({ where: { title: { startsWith: TAG } } });
    await t.prisma.author.deleteMany({ where: { name: { startsWith: TAG } } });
    await t.prisma.series.deleteMany({ where: { name: { startsWith: TAG } } });
    await t.app.close();
  });

  it('answers 401 without a session and 403 for a normal user on every route', async () => {
    const { workRef } = await createBook('Guarded');
    const routes: Array<[string, string]> = [
      ['get', '/admin/manual-books'],
      ['get', `/admin/manual-books/${workRef}`],
    ];
    for (const [method, path] of routes) {
      const anon = method === 'get' ? t.get(path) : t.post(path, undefined);
      expectProblem(await anon, 401, 'UNAUTHENTICATED');
      const user = method === 'get' ? t.get(path, creator.cookie) : t.post(path, creator.cookie);
      expectProblem(await user, 403, 'FORBIDDEN');
    }
  });

  it('lists pending manual books oldest first with creator and user count', async () => {
    const first = await createBook('Queue A');
    const second = await createBook('Queue B');
    expect(
      (await t.post('/library', creator.cookie, { workRef: first.workRef, status: 'WANT_TO_READ' }))
        .status,
    ).toBe(201);

    const res = await t.get('/admin/manual-books', admin.cookie);
    expect(res.status).toBe(200);
    const items = adminManualBookListSchema
      .parse(res.body)
      .items.filter((i) => i.title.startsWith(TAG));
    const a = items.findIndex((i) => i.workRef === first.workRef);
    const b = items.findIndex((i) => i.workRef === second.workRef);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(b);
    expect(items[a]).toMatchObject({
      authors: [`${TAG} Ana`],
      coverUrl: null,
      userCount: 1,
      creator: { id: creator.id },
    });
    expect(items[b]?.userCount).toBe(0);
  });

  it('lists REJECTED books on request and rejects any other status', async () => {
    const { workRef } = await createBook('Was rejected');
    await t.prisma.work.update({ where: { id: workRef }, data: { reviewStatus: 'REJECTED' } });

    const rejected = await t.get('/admin/manual-books?status=REJECTED', admin.cookie);
    expect(
      adminManualBookListSchema.parse(rejected.body).items.some((i) => i.workRef === workRef),
    ).toBe(true);
    const pending = await t.get('/admin/manual-books', admin.cookie);
    expect(
      adminManualBookListSchema.parse(pending.body).items.some((i) => i.workRef === workRef),
    ).toBe(false);

    for (const status of ['APPROVED', 'MERGED', 'nope']) {
      expectProblem(
        await t.get(`/admin/manual-books?status=${status}`, admin.cookie),
        400,
        'VALIDATION_ERROR',
      );
    }
  });

  it('returns the detail of a pending book', async () => {
    const { workRef, editionRef } = await createBook('Detail');
    const res = await t.get(`/admin/manual-books/${workRef}`, admin.cookie);
    expect(res.status).toBe(200);
    expect(adminManualBookDetailSchema.parse(res.body)).toMatchObject({
      workRef,
      editionRef,
      reviewStatus: 'PENDING',
      genres: ['fantasy'],
      series: { name: `${TAG} Saga`, position: 2 },
      pageCount: 300,
    });
  });

  it('answers 404 for a work that is not a manual book in review', async () => {
    const { workRef } = await createBook('Public now');
    await t.prisma.work.update({
      where: { id: workRef },
      data: { reviewStatus: 'APPROVED', catalogStatus: 'PUBLIC' },
    });
    expectProblem(
      await t.get(`/admin/manual-books/${workRef}`, admin.cookie),
      404,
      'CATALOG_NOT_FOUND',
    );
    expectProblem(
      await t.get('/admin/manual-books/does-not-exist', admin.cookie),
      404,
      'CATALOG_NOT_FOUND',
    );
  });
});
