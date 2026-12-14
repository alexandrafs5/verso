import 'reflect-metadata';
import { type INestApplication, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  addToLibraryResponseSchema,
  libraryDetailSchema,
  type BookStatus,
  libraryStatusSchema,
  problemSchema,
  workDetailSchema,
} from '@verso/shared';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { CATALOG_PROVIDER, type CatalogProvider } from '../../infra/catalog/catalog-provider.js';
import { InMemoryCatalogProvider } from '../../infra/catalog/in-memory-catalog.provider.js';
import { EMAIL_PROVIDER, type EmailProvider } from '../../infra/email/email.provider.js';
import { InMemoryEmailProvider } from '../../infra/email/in-memory-email.provider.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { localToday } from '../reading/domain/local-date.js';
import { type LifecycleChange, ReadingLifecycle } from '../reading/domain/reading-lifecycle.js';
import { ReadingRepository } from '../reading/reading.repository.js';
import { setupApp } from '../../setup-app.js';

process.env['BETTER_AUTH_SECRET'] ??= 'test-secret-test-secret-test-secret';
process.env['BETTER_AUTH_URL'] ??= 'http://localhost:3000';
process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';
process.env['AUTH_RATE_LIMIT_ENABLED'] = 'false';

const ORIGIN = 'http://localhost:3000';
const EMAIL_DOMAIN = '@library-test.local';
const PASSWORD = 'correct horse battery';
const TAG = `lb${Date.now().toString(36)}`;
// Open Library keys no other test file uses, because the columns are unique across the database.
const SEED = `${Date.now()}5`;

let counter = 0;
const uniqueEmail = (): string => `user${Date.now()}-${counter++}${EMAIL_DOMAIN}`;
const uniqueKey = (suffix: 'W' | 'M') => `OL${SEED}${counter++}${suffix}`;

describe('/v1/library (HTTP, real Postgres, fake provider)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  const mailbox = new InMemoryEmailProvider();
  const fake = new InMemoryCatalogProvider();

  const cookieOf = (res: request.Response): string =>
    ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
      .map((c) => c.split(';')[0])
      .join('; ');

  const createSession = async (timeZone = 'UTC'): Promise<{ cookie: string; id: string }> => {
    const email = uniqueEmail();
    await request(server)
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD, name: 'Test User' });
    await vi.waitFor(() => expect(mailbox.lastTo(email)).toBeDefined());
    const link = new URL(
      /https?:\/\/\S+/.exec(mailbox.lastTo(email)?.text as string)?.[0] as string,
    );
    await request(server).get(link.pathname + link.search);
    const user = await prisma.user.update({ where: { email }, data: { timeZone } });
    const signIn = await request(server)
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD });
    return { cookie: cookieOf(signIn), id: user.id };
  };

  const post = (cookie: string, body: object) =>
    request(server).post('/api/v1/library').set('Origin', ORIGIN).set('Cookie', cookie).send(body);

  /** An Open Library work the fake knows, with one edition. */
  const olWork = () => {
    const key = uniqueKey('W');
    const editionKey = uniqueKey('M');
    fake
      .addWork({
        olWorkKey: key,
        title: `${TAG} work`,
        subtitle: null,
        description: null,
        firstPublishYear: 1955,
        coverUrl: null,
        authorKeys: [],
        subjects: ['Fiction'],
      })
      .addEdition({
        olEditionKey: editionKey,
        olWorkKey: key,
        title: `${TAG} edition`,
        isbn10: null,
        isbn13: null,
        publisher: null,
        publishYear: 1955,
        language: 'es',
        pageCount: 124,
        format: 'PAPERBACK',
        coverUrl: null,
        translatedFrom: null,
      });
    return { key, ref: `ol:${key}`, editionRef: `ol:${editionKey}` };
  };

  const booksOf = (userId: string) =>
    prisma.userBook.findMany({
      where: { userId },
      include: { readings: { orderBy: { number: 'asc' } } },
    });
  const day = (date: Date | null | undefined) => date?.toISOString().slice(0, 10) ?? null;

  const expectProblem = (res: request.Response, status: number, code: string) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(problemSchema.parse(res.body).code).toBe(code);
  };

  // Users first: their cascade removes the library rows that block deleting works.
  const clean = async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: EMAIL_DOMAIN } } });
    await prisma.work.deleteMany({ where: { title: { startsWith: TAG } } });
  };

  beforeAll(async () => {
    app = await NestFactory.create(AppModule, {
      bufferLogs: true,
      logger: false,
      bodyParser: false,
    });
    setupApp(app);
    await app.init();
    server = app.getHttpServer() as Parameters<typeof request>[0];
    prisma = app.get(PrismaService);
    app.get<EmailProvider>(EMAIL_PROVIDER).send = (message) => mailbox.send(message);
    // No test hits Open Library: route every provider call to the fake.
    const provider = app.get<CatalogProvider>(CATALOG_PROVIDER);
    provider.searchWorks = (q, page) => fake.searchWorks(q, page);
    provider.getWork = (key) => fake.getWork(key);
    provider.listEditions = (key, opts) => fake.listEditions(key, opts);
    provider.getEditionByIsbn = (isbn) => fake.getEditionByIsbn(isbn);
    provider.getAuthor = (key) => fake.getAuthor(key);
    await clean();
  });

  afterEach(() => {
    fake.unavailable = false;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await clean();
    await app.close();
  });

  it('answers 401 without a session and writes nothing', async () => {
    const { key, ref } = olWork();
    expectProblem(await post('', { workRef: ref, status: 'READ' }), 401, 'UNAUTHENTICATED');
    expect(await prisma.work.count({ where: { olWorkKey: key } })).toBe(0);
  });

  it('answers 403 without the web origin', async () => {
    const { cookie } = await createSession();
    const res = await request(server)
      .post('/api/v1/library')
      .set('Cookie', cookie)
      .send({ workRef: olWork().ref, status: 'READ' });
    expectProblem(res, 403, 'ORIGIN_NOT_ALLOWED');
  });

  it('adds an Open Library work and shows it in the catalog responses', async () => {
    const { cookie, id } = await createSession();
    const { ref, editionRef } = olWork();

    const res = await post(cookie, { workRef: ref, status: 'WANT_TO_READ' });

    expect(res.status).toBe(201);
    const body = addToLibraryResponseSchema.parse(res.body);
    expect(body).toMatchObject({ status: 'WANT_TO_READ', readCount: 0, editionRef });
    const [book] = await booksOf(id);
    expect(book).toMatchObject({ id: body.userBookId, workId: body.workRef, readings: [] });

    const work = await request(server).get(`/api/v1/works/${ref}`).set('Cookie', cookie);
    const { workRef, ...status } = body;
    expect(workDetailSchema.parse(work.body)).toMatchObject({
      ref: workRef,
      libraryStatus: status,
    });
  });

  it('records a finished reading with its dates for Read', async () => {
    const { cookie, id } = await createSession();
    const res = await post(cookie, {
      workRef: olWork().ref,
      status: 'READ',
      startedOn: '2025-01-02',
      finishedOn: '2025-02-10',
    });

    expect(res.body).toMatchObject({ status: 'READ', readCount: 1 });
    const [book] = await booksOf(id);
    expect(book?.readings).toHaveLength(1);
    expect(book?.readings[0]?.state).toBe('FINISHED');
    expect(day(book?.readings[0]?.startedOn)).toBe('2025-01-02');
    expect(day(book?.readings[0]?.finishedOn)).toBe('2025-02-10');
  });

  it('records an abandoned reading for Abandoned', async () => {
    const { cookie, id } = await createSession();
    await post(cookie, { workRef: olWork().ref, status: 'ABANDONED' }).expect(201);
    expect((await booksOf(id))[0]?.readings).toMatchObject([{ state: 'ABANDONED' }]);
  });

  // UTC+14 and UTC-11: at any moment at least one of them is on another date than UTC.
  it.each(['Pacific/Kiritimati', 'Pacific/Pago_Pago'])(
    'starts a Reading book on the date in %s',
    async (timeZone) => {
      const { cookie, id } = await createSession(timeZone);
      const before = localToday(timeZone);

      await post(cookie, { workRef: olWork().ref, status: 'READING' }).expect(201);

      const reading = (await booksOf(id))[0]?.readings[0];
      expect(reading?.state).toBe('IN_PROGRESS');
      expect([before, localToday(timeZone)]).toContain(day(reading?.startedOn));
    },
  );

  it.each([
    { status: 'READING', startedOn: '2025-01-02' },
    { status: 'READ', startedOn: '2025-02-10', finishedOn: '2025-01-02' },
    { status: 'READ', finishedOn: '2025-02-30' },
    { status: 'PAUSED' },
  ])('answers 400 VALIDATION_ERROR for %o', async (extra) => {
    const { cookie } = await createSession();
    expectProblem(await post(cookie, { workRef: olWork().ref, ...extra }), 400, 'VALIDATION_ERROR');
  });

  it('rejects a future date and writes nothing', async () => {
    const { cookie, id } = await createSession();
    const { key, ref } = olWork();

    const res = await post(cookie, { workRef: ref, status: 'READ', finishedOn: '2999-01-01' });

    expectProblem(res, 400, 'READING_DATE_IN_FUTURE');
    expect(await prisma.work.count({ where: { olWorkKey: key } })).toBe(0);
    expect(await booksOf(id)).toEqual([]);
  });

  it('answers 422 for an edition of another work or a work without editions', async () => {
    const { cookie } = await createSession();
    const a = olWork();
    const b = olWork();
    expectProblem(
      await post(cookie, { workRef: a.ref, editionRef: b.editionRef, status: 'READ' }),
      422,
      'EDITION_NOT_IN_WORK',
    );

    const empty = uniqueKey('W');
    fake.addWork({
      olWorkKey: empty,
      title: `${TAG} empty`,
      subtitle: null,
      description: null,
      firstPublishYear: null,
      coverUrl: null,
      authorKeys: [],
      subjects: [],
    });
    expectProblem(
      await post(cookie, { workRef: `ol:${empty}`, status: 'READ' }),
      422,
      'NO_EDITION_AVAILABLE',
    );
    expect(await prisma.work.count({ where: { olWorkKey: empty } })).toBe(0);
  });

  it('answers 409 for a second add, with BOOK_ARCHIVED for an archived book', async () => {
    const { cookie, id } = await createSession();
    const { ref } = olWork();
    const first = await post(cookie, { workRef: ref, status: 'WANT_TO_READ' }).expect(201);
    const body = addToLibraryResponseSchema.parse(first.body);

    expectProblem(
      await post(cookie, { workRef: ref, status: 'READ' }),
      409,
      'BOOK_ALREADY_IN_LIBRARY',
    );
    const active = await post(cookie, { workRef: ref, status: 'READ' });
    expect(problemSchema.parse(active.body).userBookId).toBeUndefined();

    await prisma.userBook.update({
      where: { id: body.userBookId },
      data: { archivedAt: new Date() },
    });
    const before = await booksOf(id);
    // By the local id and by the Open Library ref.
    for (const workRef of [body.workRef, ref]) {
      const res = await post(cookie, { workRef, status: 'READ' });
      expectProblem(res, 409, 'BOOK_ARCHIVED');
      expect(problemSchema.parse(res.body).userBookId).toBe(body.userBookId);
    }
    expect(await booksOf(id)).toEqual(before);
  });

  it('gives one 201 and one 409 for two concurrent adds', async () => {
    const { cookie, id } = await createSession();
    const { key, ref } = olWork();
    const add = () => post(cookie, { workRef: ref, status: 'READ' });

    const results = await Promise.all([add(), add()]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.work.count({ where: { olWorkKey: key } })).toBe(1);
    expect(await prisma.edition.count({ where: { work: { olWorkKey: key } } })).toBe(1);
    const books = await booksOf(id);
    expect(books).toHaveLength(1);
    expect(books[0]?.readings).toHaveLength(1);
  });

  it('shares one work between two users', async () => {
    const a = await createSession();
    const b = await createSession();
    const { key, ref } = olWork();

    const first = await post(a.cookie, { workRef: ref, status: 'READ' }).expect(201);
    const second = await post(b.cookie, { workRef: ref, status: 'READING' }).expect(201);

    expect(second.body.workRef).toBe(first.body.workRef);
    expect(await prisma.work.count({ where: { olWorkKey: key } })).toBe(1);
  });

  it('leaves no book behind when saving the readings fails', async () => {
    const { cookie, id } = await createSession();
    vi.spyOn(app.get(ReadingRepository, { strict: false }), 'create').mockRejectedValueOnce(
      new Error('boom'),
    );

    const res = await post(cookie, { workRef: olWork().ref, status: 'READ' });

    expectProblem(res, 500, 'INTERNAL_ERROR');
    expect(await booksOf(id)).toEqual([]);
    expect(await prisma.reading.count({ where: { userBook: { userId: id } } })).toBe(0);
  });

  it("answers 404 for another user's private work and writes nothing", async () => {
    const owner = await createSession();
    const other = await createSession();
    const work = await prisma.work.create({
      data: {
        id: uuidv7(),
        title: `${TAG} private`,
        source: 'MANUAL',
        catalogStatus: 'PRIVATE',
        createdById: owner.id,
        editions: { create: { id: uuidv7(), title: `${TAG} ed` } },
      },
    });

    expectProblem(
      await post(other.cookie, { workRef: work.id, status: 'READ' }),
      404,
      'CATALOG_NOT_FOUND',
    );
    expect(await booksOf(other.id)).toEqual([]);
    await post(owner.cookie, { workRef: work.id, status: 'READ' }).expect(201);
  });

  it('answers 503 during an outage and writes nothing', async () => {
    const { cookie, id } = await createSession();
    const { key, ref } = olWork();
    fake.unavailable = true;

    expectProblem(await post(cookie, { workRef: ref, status: 'READ' }), 503, 'CATALOG_UNAVAILABLE');
    expect(await prisma.work.count({ where: { olWorkKey: key } })).toBe(0);
    expect(await booksOf(id)).toEqual([]);
  });

  describe('edition changes', () => {
    const patch = (cookie: string, id: string, body: object) =>
      request(server)
        .patch(`/api/v1/library/${id}`)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie)
        .send(body);

    /** A work with two editions, added with the first one. */
    const addWithTwoEditions = async () => {
      const session = await createSession();
      const work = olWork();
      const otherKey = uniqueKey('M');
      fake.addEdition({
        olEditionKey: otherKey,
        olWorkKey: work.key,
        title: `${TAG} other edition`,
        isbn10: null,
        isbn13: null,
        publisher: null,
        publishYear: 1980,
        language: 'en',
        pageCount: 200,
        format: 'HARDCOVER',
        coverUrl: 'https://covers.test/other.jpg',
        translatedFrom: 'es',
      });
      const added = await post(session.cookie, {
        workRef: work.ref,
        editionRef: work.editionRef,
        status: 'ABANDONED',
      }).expect(201);
      const { userBookId } = addToLibraryResponseSchema.parse(added.body);
      return { ...session, userBookId, work, other: `ol:${otherKey}`, otherKey };
    };

    const savedEdition = async (id: string) => {
      const book = await prisma.userBook.findUniqueOrThrow({
        where: { id },
        include: { edition: true, readings: true },
      });
      return { key: book.edition.olEditionKey, status: book.status, readings: book.readings };
    };

    it('saves another edition and keeps the status and the readings', async () => {
      const { cookie, userBookId, other, otherKey } = await addWithTwoEditions();
      const before = await savedEdition(userBookId);

      const res = await patch(cookie, userBookId, { editionRef: other });

      expect(res.status).toBe(200);
      expect(libraryStatusSchema.parse(res.body)).toMatchObject({
        status: 'ABANDONED',
        editionRef: other,
      });
      expect(await savedEdition(userBookId)).toEqual({ ...before, key: otherKey });
    });

    it('changes the edition and the status together', async () => {
      const { cookie, userBookId, other, otherKey } = await addWithTwoEditions();

      const res = await patch(cookie, userBookId, { editionRef: other, status: 'READING' });

      expect(res.status).toBe(200);
      expect(await savedEdition(userBookId)).toMatchObject({ key: otherKey, status: 'READING' });
    });

    it('goes back to the first edition without the provider', async () => {
      const { cookie, userBookId, other, work } = await addWithTwoEditions();
      await patch(cookie, userBookId, { editionRef: other }).expect(200);
      fake.unavailable = true;

      const res = await patch(cookie, userBookId, { editionRef: work.editionRef });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ editionRef: work.editionRef });
    });

    it('rejects an edition of another work and changes nothing', async () => {
      const { cookie, userBookId, work } = await addWithTwoEditions();

      const res = await patch(cookie, userBookId, {
        editionRef: olWork().editionRef,
        status: 'READ',
      });

      expectProblem(res, 422, 'EDITION_NOT_IN_WORK');
      expect(await savedEdition(userBookId)).toMatchObject({
        key: work.editionRef.slice(3),
        status: 'ABANDONED',
      });
    });

    it("answers 404 for another user's book and writes no edition", async () => {
      const { userBookId, other, otherKey } = await addWithTwoEditions();
      const stranger = await createSession();

      const res = await patch(stranger.cookie, userBookId, { editionRef: other });

      expectProblem(res, 404, 'NOT_FOUND');
      expect(await prisma.edition.count({ where: { olEditionKey: otherKey } })).toBe(0);
    });

    it('answers 401 without a session', async () => {
      const { userBookId, other } = await addWithTwoEditions();
      expectProblem(await patch('', userBookId, { editionRef: other }), 401, 'UNAUTHENTICATED');
    });
  });

  describe('progress style (SPEC 27)', () => {
    const patch = (cookie: string, id: string, body: object) =>
      request(server)
        .patch(`/api/v1/library/${id}`)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie)
        .send(body);

    const saved = async (status: BookStatus = 'READING') => {
      const session = await createSession();
      const res = await post(session.cookie, { workRef: olWork().ref, status }).expect(201);
      return { ...session, book: addToLibraryResponseSchema.parse(res.body) };
    };

    const styleOf = async (id: string) =>
      (await prisma.userBook.findUniqueOrThrow({ where: { id } })).progressStyle;

    it('saves the style for the book only, and leaves the status and the user alone', async () => {
      const { cookie, id, book } = await saved('READING');
      const before = await prisma.user.findUniqueOrThrow({ where: { id } });

      const res = await patch(cookie, book.userBookId, { progressStyle: 'PERCENT' }).expect(200);

      expect(res.body).toMatchObject({ userBookId: book.userBookId, status: 'READING' });
      expect(await styleOf(book.userBookId)).toBe('PERCENT');
      expect((await prisma.user.findUniqueOrThrow({ where: { id } })).progressStyle).toBe(
        before.progressStyle,
      );
      expect(await prisma.reading.count({ where: { userBookId: book.userBookId } })).toBe(1);
    });

    it('is a no-op for the current value and works in any status', async () => {
      const { cookie, book } = await saved('READ');
      await patch(cookie, book.userBookId, { progressStyle: 'PAGES' }).expect(200);
      await patch(cookie, book.userBookId, { progressStyle: 'PAGES' }).expect(200);
      expect(await styleOf(book.userBookId)).toBe('PAGES');
    });

    it('answers 400 for an empty body or an unknown style', async () => {
      const { cookie, book } = await saved();
      expectProblem(await patch(cookie, book.userBookId, {}), 400, 'VALIDATION_ERROR');
      expectProblem(
        await patch(cookie, book.userBookId, { progressStyle: 'WORDS' }),
        400,
        'VALIDATION_ERROR',
      );
    });

    it("answers 404 for another user's book and writes nothing", async () => {
      const { book } = await saved();
      const stranger = await createSession();
      expectProblem(
        await patch(stranger.cookie, book.userBookId, { progressStyle: 'PERCENT' }),
        404,
        'NOT_FOUND',
      );
      expect(await styleOf(book.userBookId)).toBeNull();
    });

    it('answers 404 for an archived book', async () => {
      const { cookie, book } = await saved();
      await prisma.userBook.update({
        where: { id: book.userBookId },
        data: { archivedAt: new Date() },
      });
      expectProblem(
        await patch(cookie, book.userBookId, { progressStyle: 'PERCENT' }),
        404,
        'NOT_FOUND',
      );
    });

    it('answers 401 without a session', async () => {
      const { book } = await saved();
      expectProblem(
        await patch('', book.userBookId, { progressStyle: 'PERCENT' }),
        401,
        'UNAUTHENTICATED',
      );
    });
  });

  describe('privacy (SPEC 33)', () => {
    const patch = (cookie: string, id: string, body: object) =>
      request(server)
        .patch(`/api/v1/library/${id}`)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie)
        .send(body);

    const saved = async () => {
      const session = await createSession();
      const res = await post(session.cookie, { workRef: olWork().ref, status: 'READING' });
      return { ...session, book: addToLibraryResponseSchema.parse(res.body) };
    };

    const privacyOf = (id: string) =>
      prisma.userBook.findUniqueOrThrow({
        where: { id },
        select: { hiddenFromProfile: true, annotationVisibility: true },
      });

    const detailOf = async (cookie: string, id: string) => {
      const res = await request(server)
        .get(`/api/v1/library/${id}`)
        .set('Cookie', cookie)
        .expect(200);
      return libraryDetailSchema.parse(res.body);
    };

    it('saves each field alone and returns both in the detail', async () => {
      const { cookie, book } = await saved();
      expect(await detailOf(cookie, book.userBookId)).toMatchObject({
        hiddenFromProfile: false,
        annotationVisibility: 'INHERIT',
      });

      await patch(cookie, book.userBookId, { hiddenFromProfile: true }).expect(200);
      await patch(cookie, book.userBookId, { annotationVisibility: 'PUBLIC' }).expect(200);
      expect(await detailOf(cookie, book.userBookId)).toMatchObject({
        status: 'READING',
        hiddenFromProfile: true,
        annotationVisibility: 'PUBLIC',
      });

      await patch(cookie, book.userBookId, { hiddenFromProfile: false }).expect(200);
      expect(await privacyOf(book.userBookId)).toEqual({
        hiddenFromProfile: false,
        annotationVisibility: 'PUBLIC',
      });
    });

    it('answers 400 for another value', async () => {
      const { cookie, book } = await saved();
      for (const body of [{ annotationVisibility: 'FRIENDS' }, { hiddenFromProfile: 'yes' }]) {
        expectProblem(await patch(cookie, book.userBookId, body), 400, 'VALIDATION_ERROR');
      }
    });

    it("answers 404 for another user's book, 401 without a session, and writes nothing", async () => {
      const { book } = await saved();
      const stranger = await createSession();
      const body = { hiddenFromProfile: true, annotationVisibility: 'PUBLIC' };
      expectProblem(await patch(stranger.cookie, book.userBookId, body), 404, 'NOT_FOUND');
      expectProblem(await patch('', book.userBookId, body), 401, 'UNAUTHENTICATED');
      expect(await privacyOf(book.userBookId)).toEqual({
        hiddenFromProfile: false,
        annotationVisibility: 'INHERIT',
      });
    });

    it('answers 404 for an archived book', async () => {
      const { cookie, book } = await saved();
      await prisma.userBook.update({
        where: { id: book.userBookId },
        data: { archivedAt: new Date() },
      });
      expectProblem(
        await patch(cookie, book.userBookId, { hiddenFromProfile: true }),
        404,
        'NOT_FOUND',
      );
    });
  });

  describe('archive and restore', () => {
    const saved = async (status: BookStatus = 'READ') => {
      const session = await createSession();
      const res = await post(session.cookie, { workRef: olWork().ref, status }).expect(201);
      return { ...session, book: addToLibraryResponseSchema.parse(res.body) };
    };
    const act = (cookie: string, id: string, action: 'archive' | 'restore') =>
      request(server)
        .post(`/api/v1/library/${id}/${action}`)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie);
    const stored = (id: string) =>
      prisma.userBook.findUniqueOrThrow({
        where: { id },
        include: { readings: true, tags: true },
      });

    it('archives a book and restores it as it was', async () => {
      const { cookie, id, book } = await saved('READ');
      const tag = await prisma.tag.create({
        data: { id: uuidv7(), userId: id, name: 'kept', color: 'WINE' },
      });
      await prisma.userBookTag.create({ data: { userBookId: book.userBookId, tagId: tag.id } });
      await prisma.userBook.update({ where: { id: book.userBookId }, data: { rating: 80 } });
      const before = { ...(await stored(book.userBookId)), updatedAt: undefined };

      const archived = await act(cookie, book.userBookId, 'archive');
      expect(archived.status).toBe(200);
      expect(archived.headers['x-ratelimit-limit-writes']).toBe('120');
      expect(libraryStatusSchema.parse(archived.body)).toEqual({
        userBookId: book.userBookId,
        status: 'READ',
        readCount: 1,
        editionRef: book.editionRef,
      });
      expect((await stored(book.userBookId)).archivedAt).not.toBeNull();
      const list = await request(server).get('/api/v1/library').set('Cookie', cookie).expect(200);
      expect(list.body).toMatchObject({ items: [], total: 0, counts: { ALL: 0 } });

      const restored = await act(cookie, book.userBookId, 'restore');
      expect(restored.status).toBe(200);
      expect(restored.headers['x-ratelimit-limit-writes']).toBe('120');
      expect({ ...(await stored(book.userBookId)), updatedAt: undefined }).toEqual(before);
    });

    it('writes nothing when the book is already as asked', async () => {
      const { cookie, book } = await saved();
      const untouched = await stored(book.userBookId);
      await act(cookie, book.userBookId, 'restore').expect(200);
      expect(await stored(book.userBookId)).toEqual(untouched);

      await act(cookie, book.userBookId, 'archive').expect(200);
      const first = await stored(book.userBookId);
      await act(cookie, book.userBookId, 'archive').expect(200);
      expect(await stored(book.userBookId)).toEqual(first);
    });

    it.each(['archive', 'restore'] as const)('guards %s against other callers', async (action) => {
      const { cookie, book } = await saved();
      if (action === 'restore') await act(cookie, book.userBookId, 'archive').expect(200);
      const other = await createSession();
      const before = await stored(book.userBookId);

      expectProblem(await act('', book.userBookId, action), 401, 'UNAUTHENTICATED');
      expectProblem(
        await request(server)
          .post(`/api/v1/library/${book.userBookId}/${action}`)
          .set('Cookie', cookie),
        403,
        'ORIGIN_NOT_ALLOWED',
      );
      expectProblem(await act(other.cookie, book.userBookId, action), 404, 'NOT_FOUND');
      expectProblem(await act(cookie, uuidv7(), action), 404, 'NOT_FOUND');
      expectProblem(await act(cookie, 'nope', action), 400, 'VALIDATION_ERROR');
      expect(await stored(book.userBookId)).toEqual(before);
    });
  });

  describe('permanent delete', () => {
    const saved = async () => {
      const session = await createSession();
      const work = olWork();
      const res = await post(session.cookie, { workRef: work.ref, status: 'READ' }).expect(201);
      return { ...session, work, book: addToLibraryResponseSchema.parse(res.body) };
    };
    const remove = (cookie: string, id: string) =>
      request(server).delete(`/api/v1/library/${id}`).set('Origin', ORIGIN).set('Cookie', cookie);
    const count = (userBookId: string) =>
      Promise.all([
        prisma.userBook.count({ where: { id: userBookId } }),
        prisma.reading.count({ where: { userBookId } }),
        prisma.userBookTag.count({ where: { userBookId } }),
      ]);

    it.each([false, true])(
      'removes the book, its readings and tag links (archived: %s)',
      async (archived) => {
        const { cookie, id, work, book } = await saved();
        const tag = await prisma.tag.create({
          data: { id: uuidv7(), userId: id, name: 'kept', color: 'WINE' },
        });
        await prisma.userBookTag.create({ data: { userBookId: book.userBookId, tagId: tag.id } });
        if (archived) {
          await prisma.userBook.update({
            where: { id: book.userBookId },
            data: { archivedAt: new Date() },
          });
        }

        const res = await remove(cookie, book.userBookId);

        expect(res.status).toBe(204);
        expect(res.headers['x-ratelimit-limit-writes']).toBe('120');
        expect(await count(book.userBookId)).toEqual([0, 0, 0]);
        expect(await prisma.tag.count({ where: { id: tag.id } })).toBe(1);
        expect(await prisma.work.count({ where: { id: book.workRef } })).toBe(1);
        expect(await prisma.edition.count({ where: { workId: book.workRef } })).toBe(1);
        expectProblem(await remove(cookie, book.userBookId), 404, 'NOT_FOUND');
        await post(cookie, { workRef: work.ref, status: 'WANT_TO_READ' }).expect(201);
      },
    );

    it('guards the delete against other callers', async () => {
      const { cookie, book } = await saved();
      const other = await createSession();

      expectProblem(await remove('', book.userBookId), 401, 'UNAUTHENTICATED');
      expectProblem(
        await request(server).delete(`/api/v1/library/${book.userBookId}`).set('Cookie', cookie),
        403,
        'ORIGIN_NOT_ALLOWED',
      );
      expectProblem(await remove(other.cookie, book.userBookId), 404, 'NOT_FOUND');
      expectProblem(await remove(cookie, uuidv7()), 404, 'NOT_FOUND');
      expectProblem(await remove(cookie, 'nope'), 400, 'VALIDATION_ERROR');
      expect(await count(book.userBookId)).toEqual([1, 1, 0]);
    });

    it('leaves nothing behind when a status change runs at the same time', async () => {
      const { cookie, book } = await saved();

      const [deleted, changed] = await Promise.all([
        remove(cookie, book.userBookId),
        request(server)
          .patch(`/api/v1/library/${book.userBookId}`)
          .set('Origin', ORIGIN)
          .set('Cookie', cookie)
          .send({ status: 'READING' }),
      ]);

      expect(deleted.status).toBe(204);
      // Before the delete the change succeeds; after it, the book is gone.
      expect([200, 404]).toContain(changed.status);
      expect(await count(book.userBookId)).toEqual([0, 0, 0]);
    });
  });

  describe('status changes', () => {
    const STATUSES = ['WANT_TO_READ', 'READING', 'READ', 'ABANDONED'] as const;

    /** A new user with one book in the given status. */
    const saved = async (status: BookStatus, timeZone = 'UTC') => {
      const session = await createSession(timeZone);
      const res = await post(session.cookie, { workRef: olWork().ref, status }).expect(201);
      return { ...session, book: addToLibraryResponseSchema.parse(res.body) };
    };
    const patch = (cookie: string, id: string, body: object) =>
      request(server)
        .patch(`/api/v1/library/${id}`)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie)
        .send(body);
    const stored = (id: string) =>
      prisma.userBook.findUniqueOrThrow({
        where: { id },
        include: { readings: { orderBy: { number: 'asc' } } },
      });

    const snapshot = (readings: Awaited<ReturnType<typeof stored>>['readings']) =>
      readings.map((r) => ({
        number: r.number,
        state: r.state,
        startedOn: day(r.startedOn),
        finishedOn: day(r.finishedOn),
        currentPage: r.currentPage,
        percentBp: r.percentBp,
      }));

    /** What the domain says the readings become. */
    const apply = (before: ReturnType<typeof snapshot>, changes: LifecycleChange[]) => {
      let readings = [...before];
      for (const change of changes) {
        if (change.type === 'CREATE_READING') readings.push(change.reading);
        if (change.type === 'DELETE_READING') {
          readings = readings.filter((r) => r.number !== change.number);
        }
        if (change.type === 'UPDATE_READING') {
          readings = readings.map((r) =>
            r.number === change.number ? { ...r, ...change.patch } : r,
          );
        }
      }
      return readings;
    };

    it.each(STATUSES.flatMap((from) => STATUSES.map((to) => [from, to] as const)))(
      'changes %s to %s as the lifecycle says',
      async (from, to) => {
        const { cookie, book } = await saved(from);
        const before = snapshot((await stored(book.userBookId)).readings);

        const res = await patch(cookie, book.userBookId, { status: to });

        expect(res.status).toBe(200);
        const body = libraryStatusSchema.parse(res.body);
        const changes = ReadingLifecycle.changeStatus(
          { status: from, readings: before.map((r) => ({ ...r, hasSessions: false })) },
          to,
          localToday('UTC'),
        );
        const after = await stored(book.userBookId);
        expect(after.status).toBe(to);
        expect(snapshot(after.readings)).toEqual(apply(before, changes));
        expect(body).toEqual({
          userBookId: book.userBookId,
          status: to,
          readCount: after.readings.filter((r) => r.state === 'FINISHED').length,
          editionRef: book.editionRef,
        });
      },
    );

    it('writes nothing for the current status', async () => {
      const { cookie, book } = await saved('READING');
      const before = await stored(book.userBookId);

      await patch(cookie, book.userBookId, { status: 'READING' }).expect(200);

      expect(await stored(book.userBookId)).toEqual(before);
    });

    it.each([{}, { status: 'PAUSED' }])('answers 400 for the body %o', async (body) => {
      const { cookie, book } = await saved('READ');
      expectProblem(await patch(cookie, book.userBookId, body), 400, 'VALIDATION_ERROR');
    });

    it('answers 400 for a malformed id', async () => {
      const { cookie } = await createSession();
      expectProblem(await patch(cookie, 'nope', { status: 'READ' }), 400, 'VALIDATION_ERROR');
    });

    // UTC+14 and UTC-11: at any moment at least one of them is on another date than UTC.
    it.each(['Pacific/Kiritimati', 'Pacific/Pago_Pago'])(
      'starts and finishes on the date in %s',
      async (timeZone) => {
        const { cookie, book } = await saved('WANT_TO_READ', timeZone);
        const before = localToday(timeZone);

        await patch(cookie, book.userBookId, { status: 'READING' }).expect(200);
        await patch(cookie, book.userBookId, { status: 'READ' }).expect(200);

        const [reading] = (await stored(book.userBookId)).readings;
        const today = [before, localToday(timeZone)];
        expect(today).toContain(day(reading?.startedOn));
        expect(today).toContain(day(reading?.finishedOn));
      },
    );

    it('answers 401 without a session and 403 without the web origin', async () => {
      const { cookie, book } = await saved('READ');
      const url = `/api/v1/library/${book.userBookId}`;
      expectProblem(
        await patch('', book.userBookId, { status: 'READING' }),
        401,
        'UNAUTHENTICATED',
      );
      expectProblem(
        await request(server).patch(url).set('Cookie', cookie).send({ status: 'READING' }),
        403,
        'ORIGIN_NOT_ALLOWED',
      );
      expect((await stored(book.userBookId)).status).toBe('READ');
    });

    it("answers 404 for another user's, an archived or an unknown book", async () => {
      const { cookie, book } = await saved('READ');
      const other = await createSession();
      const change = { status: 'READING' };

      expectProblem(await patch(other.cookie, book.userBookId, change), 404, 'NOT_FOUND');
      expectProblem(await patch(cookie, uuidv7(), change), 404, 'NOT_FOUND');
      await prisma.userBook.update({
        where: { id: book.userBookId },
        data: { archivedAt: new Date() },
      });
      expectProblem(await patch(cookie, book.userBookId, change), 404, 'NOT_FOUND');

      const after = await stored(book.userBookId);
      expect(after.status).toBe('READ');
      expect(after.readings).toHaveLength(1);
    });

    it('answers 500 for an inconsistent stored state and writes nothing', async () => {
      const { cookie, book } = await saved('READING');
      await prisma.reading.deleteMany({ where: { userBookId: book.userBookId } });

      const res = await patch(cookie, book.userBookId, { status: 'READ' });

      expectProblem(res, 500, 'INTERNAL_ERROR');
      expect(await stored(book.userBookId)).toMatchObject({ status: 'READING', readings: [] });
    });

    it('creates at most one reading for two concurrent changes to the same status', async () => {
      const { cookie, book } = await saved('WANT_TO_READ');
      const change = () => patch(cookie, book.userBookId, { status: 'READING' });

      const results = await Promise.all([change(), change()]);

      expect(results.map((r) => r.status)).toEqual([200, 200]);
      expect((await stored(book.userBookId)).readings).toHaveLength(1);
    });

    it('counts against the writes bucket', async () => {
      const { cookie, book } = await saved('READ');
      const res = await patch(cookie, book.userBookId, { status: 'READ' }).expect(200);
      expect(res.headers['x-ratelimit-limit-writes']).toBe('120');
    });

    const ACTIONS = [
      ['finish', 'READING', 'READ'],
      ['abandon', 'READING', 'ABANDONED'],
      ['resume', 'ABANDONED', 'READING'],
      ['start-over', 'ABANDONED', 'READING'],
      ['reread', 'READ', 'READING'],
    ] as const;
    const act = (cookie: string, id: string, action: string) =>
      request(server)
        .post(`/api/v1/library/${id}/${action}`)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie);

    it.each(ACTIONS)('runs %s on a %s book', async (action, from, to) => {
      const { cookie, book } = await saved(from);
      const before = snapshot((await stored(book.userBookId)).readings);

      const res = await act(cookie, book.userBookId, action);

      expect(res.status).toBe(200);
      expect(res.headers['x-ratelimit-limit-writes']).toBe('120');
      expect(libraryStatusSchema.parse(res.body)).toMatchObject({ status: to });
      const method = action === 'start-over' ? 'startOver' : action;
      const changes = ReadingLifecycle[method](
        { status: from, readings: before.map((r) => ({ ...r, hasSessions: false })) },
        localToday('UTC'),
      );
      const after = await stored(book.userBookId);
      expect(after.status).toBe(to);
      expect(snapshot(after.readings)).toEqual(apply(before, changes));
    });

    it.each(ACTIONS)('rejects %s from every status but %s', async (action, from) => {
      for (const status of STATUSES.filter((candidate) => candidate !== from)) {
        const { cookie, book } = await saved(status);
        const before = await stored(book.userBookId);

        expectProblem(await act(cookie, book.userBookId, action), 409, 'INVALID_TRANSITION');

        expect(await stored(book.userBookId)).toEqual(before);
      }
    });

    it('resumes the abandoned reading, and starts over with a new one', async () => {
      const resumed = await saved('ABANDONED');
      await act(resumed.cookie, resumed.book.userBookId, 'resume').expect(200);
      expect((await stored(resumed.book.userBookId)).readings).toMatchObject([
        { number: 1, state: 'IN_PROGRESS' },
      ]);

      const restarted = await saved('ABANDONED');
      await act(restarted.cookie, restarted.book.userBookId, 'start-over').expect(200);
      expect((await stored(restarted.book.userBookId)).readings).toMatchObject([
        { number: 1, state: 'ABANDONED' },
        { number: 2, state: 'IN_PROGRESS' },
      ]);
    });

    it('counts one more read after a reread and a finish', async () => {
      const { cookie, book } = await saved('READ');

      await act(cookie, book.userBookId, 'reread').expect(200);
      const res = await act(cookie, book.userBookId, 'finish').expect(200);

      expect(res.body).toMatchObject({ status: 'READ', readCount: book.readCount + 1 });
    });

    it.each(ACTIONS)('guards %s on a %s book against other callers', async (action, from) => {
      const { cookie, book } = await saved(from);
      const other = await createSession();
      const before = await stored(book.userBookId);

      expectProblem(await act('', book.userBookId, action), 401, 'UNAUTHENTICATED');
      expectProblem(
        await request(server)
          .post(`/api/v1/library/${book.userBookId}/${action}`)
          .set('Cookie', cookie),
        403,
        'ORIGIN_NOT_ALLOWED',
      );
      expectProblem(await act(other.cookie, book.userBookId, action), 404, 'NOT_FOUND');
      expectProblem(await act(cookie, uuidv7(), action), 404, 'NOT_FOUND');
      expectProblem(await act(cookie, 'nope', action), 400, 'VALIDATION_ERROR');
      expect(await stored(book.userBookId)).toEqual(before);

      await prisma.userBook.update({
        where: { id: book.userBookId },
        data: { archivedAt: new Date() },
      });
      expectProblem(await act(cookie, book.userBookId, action), 404, 'NOT_FOUND');
      const archived = await stored(book.userBookId);
      expect(archived.status).toBe(before.status);
      expect(archived.readings).toEqual(before.readings);
    });

    it('answers 500 for an action on an inconsistent state, and logs the book', async () => {
      const { cookie, book } = await saved('READING');
      await prisma.reading.deleteMany({ where: { userBookId: book.userBookId } });
      const log = vi.spyOn(Logger.prototype, 'error');

      expectProblem(await act(cookie, book.userBookId, 'finish'), 500, 'INTERNAL_ERROR');

      expect(log).toHaveBeenCalledWith(expect.stringContaining(book.userBookId));
      expect(await stored(book.userBookId)).toMatchObject({ status: 'READING', readings: [] });
    });

    it('gives one 200 and one 409 for two concurrent finishes', async () => {
      const { cookie, book } = await saved('READING');
      const finish = () => act(cookie, book.userBookId, 'finish');

      const results = await Promise.all([finish(), finish()]);

      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect((await stored(book.userBookId)).readings).toMatchObject([{ state: 'FINISHED' }]);
    });
  });
});
