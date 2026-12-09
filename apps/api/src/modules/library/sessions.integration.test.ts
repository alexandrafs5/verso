import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  addToLibraryResponseSchema,
  type BookStatus,
  problemSchema,
  sessionListSchema,
  sessionWriteSchema,
} from '@verso/shared';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { CATALOG_PROVIDER, type CatalogProvider } from '../../infra/catalog/catalog-provider.js';
import { InMemoryCatalogProvider } from '../../infra/catalog/in-memory-catalog.provider.js';
import { EMAIL_PROVIDER, type EmailProvider } from '../../infra/email/email.provider.js';
import { InMemoryEmailProvider } from '../../infra/email/in-memory-email.provider.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { localToday } from '../reading/domain/local-date.js';
import { addDays } from '../reading/domain/local-date.js';
import { setupApp } from '../../setup-app.js';

process.env['BETTER_AUTH_SECRET'] ??= 'test-secret-test-secret-test-secret';
process.env['BETTER_AUTH_URL'] ??= 'http://localhost:3000';
process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';
process.env['AUTH_RATE_LIMIT_ENABLED'] = 'false';

const ORIGIN = 'http://localhost:3000';
const EMAIL_DOMAIN = '@sessions-test.local';
const PASSWORD = 'correct horse battery';
const TAG = `ss${Date.now().toString(36)}`;
// Open Library keys no other test file uses, because the columns are unique across the database.
const SEED = `${Date.now()}6`;

let counter = 0;
const uniqueEmail = (): string => `user${Date.now()}-${counter++}${EMAIL_DOMAIN}`;
const uniqueKey = (suffix: 'W' | 'M') => `OL${SEED}${counter++}${suffix}`;

describe('reading sessions (HTTP, real Postgres, fake provider)', () => {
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

  const send = (method: 'get' | 'post' | 'patch' | 'delete', path: string, cookie: string) => {
    const req = request(server)[method](`/api${path}`).set('Origin', ORIGIN);
    return cookie ? req.set('Cookie', cookie) : req;
  };

  /** An Open Library work the fake knows, with one edition of `pageCount` pages. */
  const olWork = (pageCount: number | null = 300) => {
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
        pageCount,
        format: 'PAPERBACK',
        coverUrl: null,
        translatedFrom: null,
      });
    return { key, ref: `ol:${key}`, editionRef: `ol:${editionKey}` };
  };

  /** A signed-in user with one book in the library. */
  const saved = async (
    status: BookStatus = 'READING',
    pageCount: number | null = 300,
    tz = 'UTC',
  ) => {
    const session = await createSession(tz);
    const work = olWork(pageCount);
    const res = await send('post', '/v1/library', session.cookie)
      .send({ workRef: work.ref, editionRef: work.editionRef, status })
      .expect(201);
    const { userBookId } = addToLibraryResponseSchema.parse(res.body);
    return { ...session, userBookId, work };
  };

  const log = (s: { cookie: string; userBookId: string }, body: object) =>
    send('post', `/v1/library/${s.userBookId}/sessions`, s.cookie).send(body);

  const expectProblem = (res: request.Response, status: number, code: string) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(problemSchema.parse(res.body).code).toBe(code);
  };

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
  });

  afterAll(async () => {
    await clean();
    await app.close();
  });

  describe('POST /v1/library/{id}/sessions', () => {
    it('logs a page and answers with the session, the reading, suggestFinish and the streak', async () => {
      const book = await saved();
      const today = localToday('UTC');

      const res = await log(book, { page: 150 });

      expect(res.status).toBe(201);
      const body = sessionWriteSchema.parse(res.body);
      expect(body.session).toMatchObject({
        readingNumber: 1,
        localDate: today,
        fromPage: 0,
        toPage: 150,
        pagesRead: 150,
      });
      expect(body.reading).toEqual({
        number: 1,
        percentBp: 5000,
        currentPage: 150,
        pageCount: 300,
      });
      expect(body.suggestFinish).toBe(false);
      expect(body.streak).toMatchObject({ current: 1, longest: 1 });
      expect(body.streak.last7.at(-1)).toEqual({ date: today, read: true });
    });

    it('chains the next session from the previous one', async () => {
      const book = await saved();
      await log(book, { page: 150 }).expect(201);
      const res = await log(book, { page: 182 });
      expect(sessionWriteSchema.parse(res.body).session).toMatchObject({
        fromPage: 150,
        pagesRead: 32,
      });
    });

    it('logs a percent on a book without a page count', async () => {
      const book = await saved('READING', null);
      const res = await log(book, { percentBp: 2500 });
      expect(res.status).toBe(201);
      expect(sessionWriteSchema.parse(res.body)).toMatchObject({
        session: { toPage: null, pagesRead: null, toPercentBp: 2500 },
        reading: { percentBp: 2500, currentPage: null, pageCount: null },
      });
    });

    it('suggests finishing at the last page and leaves the book in Reading', async () => {
      const book = await saved();
      const res = await log(book, { page: 300 });
      expect(sessionWriteSchema.parse(res.body).suggestFinish).toBe(true);
      const stored = await prisma.userBook.findUniqueOrThrow({ where: { id: book.userBookId } });
      expect(stored.status).toBe('READING');
    });

    it('counts the streak in the time zone of the user', async () => {
      const book = await saved('READING', 300, 'Asia/Tokyo');
      const today = localToday('Asia/Tokyo');
      await log(book, { page: 10, localDate: addDays(today, -1) }).expect(201);
      const res = await log(book, { page: 20 });
      expect(sessionWriteSchema.parse(res.body).streak.current).toBe(2);
    });

    it.each([
      ['both page and percentBp', { page: 1, percentBp: 10 }],
      ['neither', {}],
      ['a negative page', { page: -1 }],
      ['a percentBp over 10000', { percentBp: 10_001 }],
      ['a bad date', { page: 1, localDate: 'soon' }],
    ])('answers 400 for %s', async (_name, body) => {
      const book = await saved();
      expectProblem(await log(book, body), 400, 'VALIDATION_ERROR');
    });

    it('answers 422 for a page without a page count and a page past the end', async () => {
      const noPages = await saved('READING', null);
      expectProblem(await log(noPages, { page: 5 }), 422, 'PAGE_COUNT_UNKNOWN');
      const book = await saved();
      expectProblem(await log(book, { page: 301 }), 422, 'PROGRESS_OUT_OF_RANGE');
      expect(await prisma.readingSession.count({ where: { userId: book.id } })).toBe(0);
    });

    it('answers 400 for a date after today in the time zone of the user', async () => {
      const book = await saved();
      const tomorrow = addDays(localToday('UTC'), 1);
      expectProblem(
        await log(book, { page: 5, localDate: tomorrow }),
        400,
        'READING_DATE_IN_FUTURE',
      );
    });

    it.each<BookStatus>(['WANT_TO_READ', 'READ', 'ABANDONED'])(
      'answers 409 NO_OPEN_READING for a %s book and writes nothing',
      async (status) => {
        const book = await saved(status);
        expectProblem(await log(book, { page: 5 }), 409, 'NO_OPEN_READING');
        expect(await prisma.readingSession.count({ where: { userId: book.id } })).toBe(0);
      },
    );

    it('answers 401 without a session', async () => {
      const book = await saved();
      expectProblem(await log({ ...book, cookie: '' }, { page: 5 }), 401, 'UNAUTHENTICATED');
    });

    it('answers 404 for another user book and writes nothing', async () => {
      const book = await saved();
      const stranger = await createSession();
      expectProblem(await log({ ...book, cookie: stranger.cookie }, { page: 5 }), 404, 'NOT_FOUND');
      expect(await prisma.readingSession.count({ where: { userId: book.id } })).toBe(0);
    });

    it('answers 404 for an archived book, and 400 for an id that is not a UUID', async () => {
      const book = await saved();
      await prisma.userBook.update({
        where: { id: book.userBookId },
        data: { archivedAt: new Date() },
      });
      expectProblem(await log(book, { page: 5 }), 404, 'NOT_FOUND');
      expectProblem(
        await send('post', '/v1/library/nope/sessions', book.cookie).send({ page: 5 }),
        400,
        'VALIDATION_ERROR',
      );
    });
  });

  describe('GET /v1/library/{id}/sessions', () => {
    it('lists newest first across readings and pages with a cursor', async () => {
      const book = await saved();
      const today = localToday('UTC');
      for (const back of [2, 1, 0]) {
        await log(book, { page: 100 - back * 10, localDate: addDays(today, -back) }).expect(201);
      }
      const first = sessionListSchema.parse(
        (
          await send('get', `/v1/library/${book.userBookId}/sessions?limit=2`, book.cookie).expect(
            200,
          )
        ).body,
      );
      expect(first.items.map((item) => item.localDate)).toEqual([today, addDays(today, -1)]);
      expect(first.items[0]?.readingNumber).toBe(1);
      expect(first.nextCursor).not.toBeNull();
      const second = sessionListSchema.parse(
        (
          await send(
            'get',
            `/v1/library/${book.userBookId}/sessions?limit=2&cursor=${first.nextCursor}`,
            book.cookie,
          ).expect(200)
        ).body,
      );
      expect(second.items.map((item) => item.localDate)).toEqual([addDays(today, -2)]);
      expect(second.nextCursor).toBeNull();
    });

    it('answers an empty list for a book without sessions', async () => {
      const book = await saved();
      const res = await send('get', `/v1/library/${book.userBookId}/sessions`, book.cookie);
      expect(res.body).toEqual({ items: [], nextCursor: null });
    });

    it('answers 400 for a bad cursor, 401 without a session and 404 for another user book', async () => {
      const book = await saved();
      const path = `/v1/library/${book.userBookId}/sessions`;
      expectProblem(await send('get', `${path}?cursor=nope`, book.cookie), 400, 'INVALID_CURSOR');
      expectProblem(await send('get', `${path}?limit=0`, book.cookie), 400, 'VALIDATION_ERROR');
      expectProblem(await send('get', path, ''), 401, 'UNAUTHENTICATED');
      const stranger = await createSession();
      expectProblem(await send('get', path, stranger.cookie), 404, 'NOT_FOUND');
    });
  });

  describe('PATCH and DELETE /v1/sessions/{id}', () => {
    const sessionId = async (book: { cookie: string; userBookId: string }, body: object) =>
      sessionWriteSchema.parse((await log(book, body).expect(201)).body).session.id;

    it('edits a position and recomputes the next session', async () => {
      const book = await saved();
      const today = localToday('UTC');
      const first = await sessionId(book, { page: 100, localDate: addDays(today, -1) });
      await log(book, { page: 150 }).expect(201);

      const res = await send('patch', `/v1/sessions/${first}`, book.cookie).send({ page: 120 });

      expect(res.status).toBe(200);
      expect(sessionWriteSchema.parse(res.body).session).toMatchObject({
        toPage: 120,
        pagesRead: 120,
      });
      const list = sessionListSchema.parse(
        (await send('get', `/v1/library/${book.userBookId}/sessions`, book.cookie)).body,
      );
      expect(list.items[0]).toMatchObject({ fromPage: 120, pagesRead: 30 });
    });

    it('moves a session to another date, and a backdated one does not move the reading', async () => {
      const book = await saved();
      const today = localToday('UTC');
      await log(book, { page: 200 }).expect(201);
      const old = await sessionId(book, { page: 40, localDate: addDays(today, -3) });
      const res = await send('patch', `/v1/sessions/${old}`, book.cookie).send({
        localDate: addDays(today, -2),
      });
      expect(sessionWriteSchema.parse(res.body).reading).toMatchObject({ currentPage: 200 });
    });

    it('deletes the last session and sets the reading back to the one before, then to 0', async () => {
      const book = await saved();
      const today = localToday('UTC');
      const first = await sessionId(book, { page: 100, localDate: addDays(today, -1) });
      const second = await sessionId(book, { page: 150 });

      await send('delete', `/v1/sessions/${second}`, book.cookie).expect(204);
      expect(
        await prisma.reading.findFirstOrThrow({ where: { userBookId: book.userBookId } }),
      ).toMatchObject({ currentPage: 100, percentBp: 3333 });

      await send('delete', `/v1/sessions/${first}`, book.cookie).expect(204);
      expect(
        await prisma.reading.findFirstOrThrow({ where: { userBookId: book.userBookId } }),
      ).toMatchObject({ currentPage: null, percentBp: 0 });
    });

    it('does not change a finished reading when its session is edited', async () => {
      const book = await saved();
      const id = await sessionId(book, { page: 100 });
      await send('post', `/v1/library/${book.userBookId}/finish`, book.cookie).expect(200);

      const res = await send('patch', `/v1/sessions/${id}`, book.cookie)
        .send({ page: 50 })
        .expect(200);
      expect(sessionWriteSchema.parse(res.body)).toMatchObject({
        suggestFinish: false,
        reading: { number: 1, percentBp: 10_000 },
      });

      expect(
        await prisma.reading.findFirstOrThrow({ where: { userBookId: book.userBookId } }),
      ).toMatchObject({ state: 'FINISHED', percentBp: 10_000 });
    });

    it('answers 400 for an empty or conflicting body', async () => {
      const book = await saved();
      const id = await sessionId(book, { page: 10 });
      expectProblem(
        await send('patch', `/v1/sessions/${id}`, book.cookie).send({}),
        400,
        'VALIDATION_ERROR',
      );
      expectProblem(
        await send('patch', `/v1/sessions/${id}`, book.cookie).send({ page: 1, percentBp: 5 }),
        400,
        'VALIDATION_ERROR',
      );
    });

    it('answers 422 for a page past the end of the logged scale', async () => {
      const book = await saved();
      const id = await sessionId(book, { page: 10 });
      expectProblem(
        await send('patch', `/v1/sessions/${id}`, book.cookie).send({ page: 999 }),
        422,
        'PROGRESS_OUT_OF_RANGE',
      );
    });

    it('answers 400 for a future date and 422 for a page on a session logged without pages', async () => {
      const book = await saved();
      const id = await sessionId(book, { page: 10 });
      expectProblem(
        await send('patch', `/v1/sessions/${id}`, book.cookie).send({
          localDate: addDays(localToday('UTC'), 1),
        }),
        400,
        'READING_DATE_IN_FUTURE',
      );
      const noPages = await saved('READING', null);
      const percentOnly = await sessionId(noPages, { percentBp: 2500 });
      expectProblem(
        await send('patch', `/v1/sessions/${percentOnly}`, noPages.cookie).send({ page: 5 }),
        422,
        'PAGE_COUNT_UNKNOWN',
      );
      expect(
        await prisma.readingSession.findUniqueOrThrow({ where: { id: percentOnly } }),
      ).toMatchObject({ toPercentBp: 2500, toPage: null });
    });

    it('deletes a session for good: it leaves the list', async () => {
      const book = await saved();
      const id = await sessionId(book, { page: 10 });
      await send('delete', `/v1/sessions/${id}`, book.cookie).expect(204);
      const list = await send('get', `/v1/library/${book.userBookId}/sessions`, book.cookie);
      expect(list.body).toEqual({ items: [], nextCursor: null });
      expectProblem(await send('delete', `/v1/sessions/${id}`, book.cookie), 404, 'NOT_FOUND');
    });

    it('leaves an abandoned reading alone and never suggests finishing', async () => {
      const book = await saved();
      const id = await sessionId(book, { page: 280 });
      await send('post', `/v1/library/${book.userBookId}/abandon`, book.cookie).expect(200);
      const res = await send('patch', `/v1/sessions/${id}`, book.cookie).send({ page: 300 });
      expect(res.status).toBe(200);
      expect(sessionWriteSchema.parse(res.body)).toMatchObject({
        suggestFinish: false,
        reading: { number: 1, percentBp: 9333, currentPage: 280, pageCount: 300 },
      });
    });

    it('answers 401, and 404 for another user session or a missing one, writing nothing', async () => {
      const book = await saved();
      const id = await sessionId(book, { page: 10 });
      const stranger = await createSession();
      expectProblem(
        await send('patch', `/v1/sessions/${id}`, '').send({ page: 20 }),
        401,
        'UNAUTHENTICATED',
      );
      expectProblem(await send('delete', `/v1/sessions/${id}`, ''), 401, 'UNAUTHENTICATED');
      expectProblem(
        await send('patch', `/v1/sessions/${id}`, stranger.cookie).send({ page: 20 }),
        404,
        'NOT_FOUND',
      );
      expectProblem(await send('delete', `/v1/sessions/${id}`, stranger.cookie), 404, 'NOT_FOUND');
      expectProblem(
        await send('delete', '/v1/sessions/0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b', book.cookie),
        404,
        'NOT_FOUND',
      );
      expect(await prisma.readingSession.findUniqueOrThrow({ where: { id } })).toMatchObject({
        toPage: 10,
      });
    });

    it('answers 404 for a session of an archived book', async () => {
      const book = await saved();
      const id = await sessionId(book, { page: 10 });
      await prisma.userBook.update({
        where: { id: book.userBookId },
        data: { archivedAt: new Date() },
      });
      expectProblem(await send('delete', `/v1/sessions/${id}`, book.cookie), 404, 'NOT_FOUND');
    });
  });

  describe('edition change (PATCH /v1/library/{id} with editionRef)', () => {
    /** A work with a second edition of `pages` pages (null: none). */
    const withOtherEdition = (work: { key: string }, pages: number | null) => {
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
        pageCount: pages,
        format: 'HARDCOVER',
        coverUrl: null,
        translatedFrom: null,
      });
      return `ol:${otherKey}`;
    };
    const change = (book: { cookie: string; userBookId: string }, editionRef: string) =>
      send('patch', `/v1/library/${book.userBookId}`, book.cookie).send({ editionRef });
    const readingOf = (userBookId: string, number = 1) =>
      prisma.reading.findFirstOrThrow({ where: { userBookId, number } });

    it('converts 150/300 to 200/400 and leaves the past sessions as logged', async () => {
      const book = await saved();
      await log(book, { page: 150 }).expect(201);

      await change(book, withOtherEdition(book.work, 400)).expect(200);

      expect(await readingOf(book.userBookId)).toMatchObject({ currentPage: 200, percentBp: 5000 });
      expect(
        await prisma.readingSession.findFirstOrThrow({ where: { userId: book.id } }),
      ).toMatchObject({ toPage: 150, pageCount: 300, pagesRead: 150 });
      // The next session is in the new scale and starts at the converted page.
      const next = sessionWriteSchema.parse((await log(book, { page: 240 }).expect(201)).body);
      expect(next.session).toMatchObject({ fromPage: 200, pagesRead: 40 });
    });

    it('drops the page and keeps the percent for an edition without a page count', async () => {
      const book = await saved();
      await log(book, { page: 150 }).expect(201);

      await change(book, withOtherEdition(book.work, null)).expect(200);

      expect(await readingOf(book.userBookId)).toMatchObject({
        currentPage: null,
        percentBp: 5000,
      });
    });

    it('converts an abandoned reading and leaves a finished one', async () => {
      const book = await saved();
      await log(book, { page: 150 }).expect(201);
      await send('post', `/v1/library/${book.userBookId}/abandon`, book.cookie).expect(200);
      await prisma.reading.create({
        data: {
          id: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
          userBookId: book.userBookId,
          number: 2,
          state: 'FINISHED',
          percentBp: 10_000,
          currentPage: 300,
        },
      });

      await change(book, withOtherEdition(book.work, 400)).expect(200);

      expect(await readingOf(book.userBookId, 1)).toMatchObject({
        state: 'ABANDONED',
        currentPage: 200,
      });
      expect(await readingOf(book.userBookId, 2)).toMatchObject({
        currentPage: 300,
        percentBp: 10_000,
      });
    });

    it('leaves a reading without progress with no page', async () => {
      const book = await saved();

      await change(book, withOtherEdition(book.work, 400)).expect(200);

      expect(await readingOf(book.userBookId)).toMatchObject({ currentPage: null, percentBp: 0 });
    });

    it('changes nothing when the edition does not belong to the work', async () => {
      const book = await saved();
      await log(book, { page: 150 }).expect(201);
      const stranger = olWork();

      expectProblem(await change(book, stranger.editionRef), 422, 'EDITION_NOT_IN_WORK');

      expect(await readingOf(book.userBookId)).toMatchObject({ currentPage: 150, percentBp: 5000 });
    });
  });

  describe('streak and limits', () => {
    it('counts the sessions of an archived book in the streak', async () => {
      const first = await saved();
      const today = localToday('UTC');
      await log(first, { page: 10, localDate: addDays(today, -1) }).expect(201);
      await prisma.userBook.update({
        where: { id: first.userBookId },
        data: { archivedAt: new Date() },
      });
      const second = await send('post', '/v1/library', first.cookie)
        .send({ workRef: olWork().ref, status: 'READING' })
        .expect(201);
      const { userBookId } = addToLibraryResponseSchema.parse(second.body);
      const res = await log({ cookie: first.cookie, userBookId }, { percentBp: 100 });
      expect(sessionWriteSchema.parse(res.body).streak.current).toBe(2);
    });

    it('limits writes to 120 a minute and never limits the list', async () => {
      const book = await saved();
      const missing = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
      const statuses: number[] = [];
      for (let i = 0; i < 122; i += 1) {
        statuses.push((await send('delete', `/v1/sessions/${missing}`, book.cookie)).status);
      }
      expect(statuses.filter((status) => status === 429).length).toBeGreaterThan(0);
      expect(statuses.slice(0, 100).every((status) => status === 404)).toBe(true);
      const list = await send('get', `/v1/library/${book.userBookId}/sessions`, book.cookie);
      expect(list.status).toBe(200);
    });
  });

  describe('book lifecycle', () => {
    it('keeps the sessions when Reading goes back to Want to read, as an abandoned reading', async () => {
      const book = await saved();
      await log(book, { page: 10 }).expect(201);
      await send('patch', `/v1/library/${book.userBookId}`, book.cookie)
        .send({ status: 'WANT_TO_READ' })
        .expect(200);
      expect(
        (await prisma.reading.findMany({ where: { userBookId: book.userBookId } })).map(
          (r) => r.state,
        ),
      ).toEqual(['ABANDONED']);
      expect(await prisma.readingSession.count({ where: { userId: book.id } })).toBe(1);
    });

    it('removes the sessions when the book is deleted permanently', async () => {
      const book = await saved();
      await log(book, { page: 10 }).expect(201);
      await send('delete', `/v1/library/${book.userBookId}`, book.cookie).expect(204);
      expect(await prisma.readingSession.count({ where: { userId: book.id } })).toBe(0);
    });
  });
});
