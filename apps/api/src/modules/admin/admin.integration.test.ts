import {
  adminManualBookDetailSchema,
  adminManualBookListSchema,
  problemSchema,
} from '@verso/shared';
import type request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NotificationsService } from '../notifications/notifications.service.js';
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

describe('Admin manual books: approve and reject (HTTP, real Postgres)', () => {
  let t: AdminTestApp;
  let admin: { cookie: string; id: string };
  let creator: { cookie: string; id: string };
  let other: { cookie: string; id: string };
  const TAG2 = `${TAG}b`;

  const createBook = async (title: string) => {
    const res = await t.post('/books/manual', creator.cookie, {
      title: `${TAG2} ${title}`,
      authors: [`${TAG2} Ana`],
    });
    expect(res.status).toBe(201);
    return (res.body as { workRef: string }).workRef;
  };

  const expectProblem = (res: request.Response, status: number, code: string) => {
    expect(res.status).toBe(status);
    expect(problemSchema.parse(res.body).code).toBe(code);
  };

  beforeAll(async () => {
    t = await bootAdminApp('@v1-admin2.local');
    admin = await t.createSession({ admin: true });
    creator = await t.createSession();
    other = await t.createSession();
  });

  afterAll(async () => {
    await t.cleanUsers();
    await t.prisma.work.deleteMany({ where: { title: { startsWith: TAG2 } } });
    await t.prisma.author.deleteMany({ where: { name: { startsWith: TAG2 } } });
    await t.app.close();
  });

  it('is 401 without a session and 403 for a normal user', async () => {
    const workRef = await createBook('Guarded');
    for (const action of ['approve', 'reject', 'merge']) {
      const path = `/admin/manual-books/${workRef}/${action}`;
      expectProblem(await t.post(path, undefined), 401, 'UNAUTHENTICATED');
      expectProblem(await t.post(path, creator.cookie), 403, 'FORBIDDEN');
    }
    const work = await t.prisma.work.findUniqueOrThrow({ where: { id: workRef } });
    expect(work.reviewStatus).toBe('PENDING');
  });

  it('approve makes the book public, readable by others, and leaves the pending list', async () => {
    const workRef = await createBook('To approve');
    expect((await t.get(`/works/${workRef}`, other.cookie)).status).toBe(404);

    const res = await t.post(`/admin/manual-books/${workRef}/approve`, admin.cookie);
    expect(res.status).toBe(204);
    const work = await t.prisma.work.findUniqueOrThrow({ where: { id: workRef } });
    expect(work).toMatchObject({ catalogStatus: 'PUBLIC', reviewStatus: 'APPROVED' });

    expect((await t.get(`/works/${workRef}`, other.cookie)).status).toBe(200);
    const list = await t.get('/admin/manual-books', admin.cookie);
    expect(
      adminManualBookListSchema.parse(list.body).items.some((i) => i.workRef === workRef),
    ).toBe(false);
  });

  it('reject keeps the book private for everyone but its creator and holders', async () => {
    const workRef = await createBook('To reject');
    expect((await t.post(`/admin/manual-books/${workRef}/reject`, admin.cookie)).status).toBe(204);
    const work = await t.prisma.work.findUniqueOrThrow({ where: { id: workRef } });
    expect(work).toMatchObject({ catalogStatus: 'PRIVATE', reviewStatus: 'REJECTED' });

    expect((await t.get(`/works/${workRef}`, creator.cookie)).status).toBe(200);
    expect((await t.get(`/works/${workRef}`, other.cookie)).status).toBe(404);
    const pending = await t.get('/admin/manual-books', admin.cookie);
    expect(
      adminManualBookListSchema.parse(pending.body).items.some((i) => i.workRef === workRef),
    ).toBe(false);
    const rejected = await t.get('/admin/manual-books?status=REJECTED', admin.cookie);
    expect(
      adminManualBookListSchema.parse(rejected.body).items.some((i) => i.workRef === workRef),
    ).toBe(true);
  });

  it('is 409 REVIEW_NOT_PENDING on a book that was already reviewed', async () => {
    const workRef = await createBook('Twice');
    await t.post(`/admin/manual-books/${workRef}/approve`, admin.cookie);
    for (const action of ['approve', 'reject']) {
      expectProblem(
        await t.post(`/admin/manual-books/${workRef}/${action}`, admin.cookie),
        409,
        'REVIEW_NOT_PENDING',
      );
    }
    const rejected = await createBook('Rejected twice');
    await t.post(`/admin/manual-books/${rejected}/reject`, admin.cookie);
    expectProblem(
      await t.post(`/admin/manual-books/${rejected}/approve`, admin.cookie),
      409,
      'REVIEW_NOT_PENDING',
    );
  });

  it('is 404 for an unknown work and for an Open Library work', async () => {
    expectProblem(
      await t.post('/admin/manual-books/nope/approve', admin.cookie),
      404,
      'CATALOG_NOT_FOUND',
    );
    const ol = await t.prisma.work.create({
      data: { id: `${TAG2}-ol`, title: `${TAG2} OL`, source: 'OPEN_LIBRARY' },
    });
    expectProblem(
      await t.post(`/admin/manual-books/${ol.id}/reject`, admin.cookie),
      404,
      'CATALOG_NOT_FOUND',
    );
  });

  const notificationsOf = async (who: { cookie: string }) =>
    (
      (await t.get('/notifications', who.cookie)).body as {
        items: Array<{ type: string; actor: unknown; data: unknown; readAt: string | null }>;
      }
    ).items.filter((n) => n.type === 'MANUAL_BOOK_APPROVED');

  it('approve tells the creator once, with the work id and title, and nobody else', async () => {
    const workRef = await createBook('Notify me');
    const before = (await notificationsOf(creator)).length;
    const othersBefore = (await notificationsOf(other)).length;

    expect((await t.post(`/admin/manual-books/${workRef}/approve`, admin.cookie)).status).toBe(204);
    const mine = (await notificationsOf(creator)).filter(
      (n) => (n.data as { workId: string }).workId === workRef,
    );
    expect((await notificationsOf(creator)).length).toBe(before + 1);
    expect(mine).toEqual([
      expect.objectContaining({
        actor: null,
        data: { workId: workRef, title: `${TAG2} Notify me` },
        readAt: null,
      }),
    ]);
    expect(await notificationsOf(other)).toHaveLength(othersBefore);
    const count = await t.get('/notifications/unread-count', creator.cookie);
    expect((count.body as { count: number }).count).toBeGreaterThanOrEqual(1);

    await t.post(`/admin/manual-books/${workRef}/approve`, admin.cookie);
    expect(await notificationsOf(creator)).toHaveLength(before + 1);
  });

  it('reject writes no notification', async () => {
    const before = (await notificationsOf(creator)).length;
    const workRef = await createBook('No notice');
    await t.post(`/admin/manual-books/${workRef}/reject`, admin.cookie);
    expect(await notificationsOf(creator)).toHaveLength(before);
  });

  it('approve works when the creator is gone and writes nothing', async () => {
    const gone = await t.createSession();
    const res = await t.post('/books/manual', gone.cookie, {
      title: `${TAG2} Orphan`,
      authors: [`${TAG2} Ana`],
    });
    const workRef = (res.body as { workRef: string }).workRef;
    await t.prisma.work.update({ where: { id: workRef }, data: { createdById: null } });
    const before = await t.prisma.notification.count({ where: { type: 'MANUAL_BOOK_APPROVED' } });

    expect((await t.post(`/admin/manual-books/${workRef}/approve`, admin.cookie)).status).toBe(204);
    expect(await t.prisma.notification.count({ where: { type: 'MANUAL_BOOK_APPROVED' } })).toBe(
      before,
    );
  });

  it('notifies an admin who approves their own book', async () => {
    const res = await t.post('/books/manual', admin.cookie, {
      title: `${TAG2} Mine`,
      authors: [`${TAG2} Ana`],
    });
    const workRef = (res.body as { workRef: string }).workRef;
    await t.post(`/admin/manual-books/${workRef}/approve`, admin.cookie);
    expect(await notificationsOf(admin)).toHaveLength(1);
  });

  it('keeps the approve when the notification cannot be written', async () => {
    const workRef = await createBook('Listener fails');
    const spy = vi
      .spyOn(t.app.get(NotificationsService), 'notify')
      .mockRejectedValueOnce(new Error('boom'));
    try {
      expect((await t.post(`/admin/manual-books/${workRef}/approve`, admin.cookie)).status).toBe(
        204,
      );
    } finally {
      spy.mockRestore();
    }
    const work = await t.prisma.work.findUniqueOrThrow({ where: { id: workRef } });
    expect(work).toMatchObject({ catalogStatus: 'PUBLIC', reviewStatus: 'APPROVED' });
  });

  it('writes one notification when approve and reject race', async () => {
    const workRef = await createBook('Race notice');
    const before = (await notificationsOf(creator)).length;
    const results = await Promise.all([
      t.post(`/admin/manual-books/${workRef}/approve`, admin.cookie),
      t.post(`/admin/manual-books/${workRef}/reject`, admin.cookie),
    ]);
    const approved = await t.prisma.work.findUniqueOrThrow({ where: { id: workRef } });
    const expected = approved.reviewStatus === 'APPROVED' ? 1 : 0;
    expect(results.map((r) => r.status).sort()).toEqual([204, 409]);
    expect(await notificationsOf(creator)).toHaveLength(before + expected);
  });

  it('lets only one of two simultaneous actions win', async () => {
    const workRef = await createBook('Race');
    const results = await Promise.all([
      t.post(`/admin/manual-books/${workRef}/approve`, admin.cookie),
      t.post(`/admin/manual-books/${workRef}/reject`, admin.cookie),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([204, 409]);
  });
});
