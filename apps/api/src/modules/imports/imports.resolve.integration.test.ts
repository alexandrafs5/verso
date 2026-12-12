import { readFileSync } from 'node:fs';
import {
  importJobSchema,
  problemSchema,
  resolveImportItemResponseSchema,
  type ResolveImportItemBody,
} from '@verso/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ORIGIN, type AdminTestApp, bootAdminApp } from '../admin/admin.test-support.js';

const DOMAIN = '@v1-imports-resolve.local';
const EXPORT = readFileSync(new URL('./domain/fixtures/goodreads-export.csv', import.meta.url));
/** Row 1 of the fixture: read, 5 stars, a review and the tags favorites and fantasy. */
const ROW = 1;
const ISBN13 = '9780316769488';

describe('Resolving import review rows (HTTP, real Postgres)', () => {
  let t: AdminTestApp;
  let alice: { cookie: string; id: string };
  let bob: { cookie: string; id: string };

  const resolve = (
    cookie: string | undefined,
    jobId: string,
    itemId: string,
    body: ResolveImportItemBody,
  ) => {
    const req = request(t.server)
      .post(`/api/v1/imports/${jobId}/items/${itemId}/resolve`)
      .set('Origin', ORIGIN);
    return (cookie ? req.set('Cookie', cookie) : req).send(body);
  };
  const expectProblem = (res: request.Response, status: number, code: string) => {
    expect(res.status).toBe(status);
    expect(problemSchema.parse(res.body).code).toBe(code);
  };

  /** A finished job whose first row needs review. */
  const reviewJob = async (cookie: string, status: 'COMPLETED' | 'RUNNING' = 'COMPLETED') => {
    const res = await request(t.server)
      .post('/api/v1/imports/goodreads')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .attach('file', EXPORT, 'export.csv');
    const job = importJobSchema.parse(res.body);
    await t.prisma.importJob.update({
      where: { id: job.id },
      data: {
        status,
        needsReviewCount: 1,
        shelfMapping: Object.fromEntries(job.shelves.map((shelf) => [shelf.key, shelf.target])),
      },
    });
    const item = await t.prisma.importItem.update({
      where: { importJobId_rowIndex: { importJobId: job.id, rowIndex: ROW } },
      data: { status: 'NEEDS_REVIEW', message: 'NO_MATCH' },
    });
    return { jobId: job.id, itemId: item.id };
  };
  const itemOf = (id: string) => t.prisma.importItem.findUniqueOrThrow({ where: { id } });
  const booksOf = (userId: string) =>
    t.prisma.userBook.findMany({
      where: { userId },
      include: { work: true, edition: true, readings: true, tags: { include: { tag: true } } },
    });
  const manualBook = async (cookie: string, title: string) => {
    const res = await t.post('/books/manual', cookie, { title, authors: ['Someone'] });
    expect(res.status).toBe(201);
    return (res.body as { workRef: string }).workRef;
  };
  const cleanBooks = async () => {
    const users = { in: [alice.id, bob.id] };
    await t.prisma.userBook.deleteMany({ where: { userId: users } });
    await t.prisma.work.deleteMany({ where: { createdById: users } });
    await t.prisma.tag.deleteMany({ where: { userId: users } });
    await t.prisma.importJob.deleteMany({ where: { userId: users } });
  };

  beforeAll(async () => {
    t = await bootAdminApp(DOMAIN);
    alice = await t.createSession();
    bob = await t.createSession();
  });

  beforeEach(cleanBooks);

  afterAll(async () => {
    await cleanBooks();
    await t.cleanUsers();
    await t.app.close();
  });

  it('keeps a row as a private pending manual book with the Goodreads data', async () => {
    const { jobId, itemId } = await reviewJob(alice.cookie);
    const res = await resolve(alice.cookie, jobId, itemId, { action: 'MANUAL' });
    expect(res.status).toBe(200);
    const body = resolveImportItemResponseSchema.parse(res.body);
    expect(body.outcome).toBe('ADDED');
    expect(body.job).toMatchObject({ importedCount: 1, needsReviewCount: 0 });

    const [book] = await booksOf(alice.id);
    expect(book).toMatchObject({ status: 'READ', rating: 100 });
    expect(book?.work).toMatchObject({ title: 'The Salt Orchard', createdById: alice.id });
    expect(book?.edition).toMatchObject({ isbn13: ISBN13, pageCount: 412 });
    expect(book?.readings).toHaveLength(1);
    expect(book?.tags.map((link) => link.tag.name).sort()).toEqual(['fantasy', 'favorites']);
    expect(await t.prisma.review.count({ where: { userId: alice.id } })).toBe(1);
    expect(await itemOf(itemId)).toMatchObject({ status: 'RESOLVED', userBookId: book?.id });
  });

  it('still creates the manual book when the ISBN is taken', async () => {
    const mine = await reviewJob(bob.cookie);
    await resolve(bob.cookie, mine.jobId, mine.itemId, { action: 'MANUAL' });
    const { jobId, itemId } = await reviewJob(alice.cookie);
    const res = await resolve(alice.cookie, jobId, itemId, { action: 'MANUAL' });
    expect(res.status).toBe(200);
    const [book] = await booksOf(alice.id);
    expect(book?.edition?.isbn13).toBeNull();
  });

  it('still creates the manual book when the ISBN is not valid', async () => {
    const { jobId, itemId } = await reviewJob(alice.cookie);
    const { raw } = await itemOf(itemId);
    await t.prisma.importItem.update({
      where: { id: itemId },
      data: { raw: { ...(raw as object), isbn13: '9780000000000', isbn10: null } },
    });
    const res = await resolve(alice.cookie, jobId, itemId, { action: 'MANUAL' });
    expect(res.status).toBe(200);
    const [book] = await booksOf(alice.id);
    expect(book?.edition?.isbn13).toBeNull();
  });

  it('adds the picked work with the row data, once even in parallel', async () => {
    const workRef = await manualBook(alice.cookie, 'Picked work');
    const { jobId, itemId } = await reviewJob(alice.cookie);
    const pick = () => resolve(alice.cookie, jobId, itemId, { action: 'PICK', workRef });
    const results = await Promise.all([pick(), pick()]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
    const books = await booksOf(alice.id);
    expect(books).toHaveLength(1);
    expect(books[0]).toMatchObject({ workId: workRef, status: 'READ', rating: 100 });
    expectProblem(await pick(), 409, 'IMPORT_ITEM_ALREADY_RESOLVED');
    const job = await t.prisma.importJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job).toMatchObject({ importedCount: 1, needsReviewCount: 0 });
  });

  it('closes the row without a second copy when the book is already in the library', async () => {
    const workRef = await manualBook(alice.cookie, 'Owned work');
    const first = await reviewJob(alice.cookie);
    await resolve(alice.cookie, first.jobId, first.itemId, { action: 'PICK', workRef });
    const second = await reviewJob(alice.cookie);
    const res = await resolve(alice.cookie, second.jobId, second.itemId, {
      action: 'PICK',
      workRef,
    });
    expect(res.body).toMatchObject({
      outcome: 'ALREADY_IN_LIBRARY',
      job: { importedCount: 0, needsReviewCount: 0 },
    });
    expect(await booksOf(alice.id)).toHaveLength(1);
  });

  it('puts the row back when the work cannot be added', async () => {
    const theirs = await manualBook(bob.cookie, 'Private of Bob');
    const { jobId, itemId } = await reviewJob(alice.cookie);
    const res = await resolve(alice.cookie, jobId, itemId, { action: 'PICK', workRef: theirs });
    expect(res.status).toBe(404);
    expect(await itemOf(itemId)).toMatchObject({ status: 'NEEDS_REVIEW' });
    expect(await booksOf(alice.id)).toHaveLength(0);
  });

  it('refuses a running job, another user, an unknown item and no session', async () => {
    const running = await reviewJob(alice.cookie, 'RUNNING');
    const body: ResolveImportItemBody = { action: 'MANUAL' };
    expectProblem(
      await resolve(alice.cookie, running.jobId, running.itemId, body),
      409,
      'IMPORT_NOT_FINISHED',
    );
    const mine = await reviewJob(bob.cookie);
    expectProblem(
      await resolve(alice.cookie, mine.jobId, mine.itemId, body),
      404,
      'IMPORT_NOT_FOUND',
    );
    expectProblem(
      await resolve(bob.cookie, mine.jobId, running.itemId, body),
      404,
      'IMPORT_ITEM_NOT_FOUND',
    );
    expect((await resolve(undefined, mine.jobId, mine.itemId, body)).status).toBe(401);
  });
});
