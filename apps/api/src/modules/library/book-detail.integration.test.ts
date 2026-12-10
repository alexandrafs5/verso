import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  addToLibraryResponseSchema,
  type BookStatus,
  problemSchema,
  libraryDetailSchema,
  readingSchema,
  readingsResponseSchema,
} from '@verso/shared';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { CATALOG_PROVIDER, type CatalogProvider } from '../../infra/catalog/catalog-provider.js';
import { InMemoryCatalogProvider } from '../../infra/catalog/in-memory-catalog.provider.js';
import { EMAIL_PROVIDER, type EmailProvider } from '../../infra/email/email.provider.js';
import { InMemoryEmailProvider } from '../../infra/email/in-memory-email.provider.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { addDays, localToday } from '../reading/domain/local-date.js';
import { setupApp } from '../../setup-app.js';

process.env['BETTER_AUTH_SECRET'] ??= 'test-secret-test-secret-test-secret';
process.env['BETTER_AUTH_URL'] ??= 'http://localhost:3000';
process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';
process.env['AUTH_RATE_LIMIT_ENABLED'] = 'false';

const ORIGIN = 'http://localhost:3000';
const EMAIL_DOMAIN = '@book-detail-test.local';
const PASSWORD = 'correct horse battery';
const TAG = `bd${Date.now().toString(36)}`;
// Open Library keys no other test file uses, because the columns are unique across the database.
const SEED = `${Date.now()}7`;

let counter = 0;
const uniqueEmail = (): string => `user${Date.now()}-${counter++}${EMAIL_DOMAIN}`;
const uniqueKey = (suffix: 'W' | 'M') => `OL${SEED}${counter++}${suffix}`;

describe('book detail, readings and rating (HTTP, real Postgres, fake provider)', () => {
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

  const send = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    cookie: string,
  ) => {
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

  const detail = (s: { cookie: string }, id: string) => send('get', `/v1/library/${id}`, s.cookie);
  const readingsOf = (s: { cookie: string }, id: string) =>
    send('get', `/v1/library/${id}/readings`, s.cookie);
  const editReading = (cookie: string, id: string, body: object) =>
    send('patch', `/v1/readings/${id}`, cookie).send(body);
  const patchBook = (cookie: string, id: string, body: object) =>
    send('patch', `/v1/library/${id}`, cookie).send(body);

  /** The id of the only reading of a book. */
  const firstReadingId = async (s: { cookie: string; userBookId: string }) =>
    readingsResponseSchema.parse((await readingsOf(s, s.userBookId)).body).items[0]?.id as string;

  describe('GET /v1/library/{id}', () => {
    it('answers with the book, its edition, progress and tags', async () => {
      const book = await saved();
      await log(book, { page: 150 }).expect(201);
      const tag = await send('post', '/v1/tags', book.cookie)
        .send({ name: 'Favorites', color: 'WINE' })
        .expect(201);
      await send('put', `/v1/library/${book.userBookId}/tags`, book.cookie)
        .send({ tagIds: [tag.body.id] })
        .expect(200);

      const res = await detail(book, book.userBookId);

      expect(res.status).toBe(200);
      const body = libraryDetailSchema.parse(res.body);
      expect(body).toMatchObject({
        userBookId: book.userBookId,
        status: 'READING',
        readCount: 0,
        rating: null,
        title: `${TAG} work`,
        editionRef: book.work.editionRef,
        edition: { ref: book.work.editionRef, language: 'es', pageCount: 300, year: 1955 },
        progress: { percentBp: 5000, unit: 'PAGES', currentPage: 150, pageCount: 300 },
      });
      expect(body.tags).toEqual([{ id: tag.body.id, name: 'Favorites', color: 'WINE' }]);
    });

    it('has no progress for a book that is not being read', async () => {
      const book = await saved('READ');
      const body = libraryDetailSchema.parse((await detail(book, book.userBookId)).body);
      expect(body.progress).toBeNull();
      expect(body.readCount).toBe(1);
    });

    it('is 401 without a session', async () => {
      const book = await saved();
      expectProblem(await detail({ cookie: '' }, book.userBookId), 401, 'UNAUTHENTICATED');
    });

    it('is 404 for another user, a missing book and an archived book, 400 for a bad id', async () => {
      const book = await saved();
      const stranger = await createSession();
      expectProblem(await detail(stranger, book.userBookId), 404, 'NOT_FOUND');
      expectProblem(await detail(book, '0190f0f0-1234-7abc-8def-0123456789ab'), 404, 'NOT_FOUND');
      expectProblem(await detail(book, 'not-an-id'), 400, 'VALIDATION_ERROR');
      await send('post', `/v1/library/${book.userBookId}/archive`, book.cookie).expect(200);
      expectProblem(await detail(book, book.userBookId), 404, 'NOT_FOUND');
    });
  });

  describe('GET /v1/library/{id}/readings', () => {
    it('lists every reading, highest number first', async () => {
      const book = await saved('READ');
      await send('post', `/v1/library/${book.userBookId}/reread`, book.cookie).expect(200);

      const res = await readingsOf(book, book.userBookId);

      expect(res.status).toBe(200);
      const { items } = readingsResponseSchema.parse(res.body);
      expect(items.map((item) => [item.number, item.state])).toEqual([
        [2, 'IN_PROGRESS'],
        [1, 'FINISHED'],
      ]);
      expect(items[0]?.startedOn).toBe(localToday('UTC'));
    });

    it('is 401 without a session and 404 for another user or an archived book', async () => {
      const book = await saved();
      const stranger = await createSession();
      expectProblem(await readingsOf({ cookie: '' }, book.userBookId), 401, 'UNAUTHENTICATED');
      expectProblem(await readingsOf(stranger, book.userBookId), 404, 'NOT_FOUND');
      await send('post', `/v1/library/${book.userBookId}/archive`, book.cookie).expect(200);
      expectProblem(await readingsOf(book, book.userBookId), 404, 'NOT_FOUND');
    });
  });

  describe('PATCH /v1/readings/{id}', () => {
    const addRead = async (dates: { startedOn?: string; finishedOn?: string }) => {
      const session = await createSession();
      const work = olWork();
      const res = await send('post', '/v1/library', session.cookie)
        .send({ workRef: work.ref, editionRef: work.editionRef, status: 'READ', ...dates })
        .expect(201);
      const { userBookId } = addToLibraryResponseSchema.parse(res.body);
      return { ...session, userBookId };
    };

    it('stores a new start date and keeps the finish date', async () => {
      const book = await addRead({ startedOn: '2025-01-02', finishedOn: '2025-02-10' });
      const id = await firstReadingId(book);

      const res = await editReading(book.cookie, id, { startedOn: '2025-01-05' });

      expect(res.status).toBe(200);
      expect(readingSchema.parse(res.body)).toMatchObject({
        id,
        startedOn: '2025-01-05',
        finishedOn: '2025-02-10',
        state: 'FINISHED',
      });
    });

    it('clears a date with null', async () => {
      const book = await addRead({ startedOn: '2025-01-02', finishedOn: '2025-02-10' });
      const id = await firstReadingId(book);
      const res = await editReading(book.cookie, id, { startedOn: null, finishedOn: null });
      expect(readingSchema.parse(res.body)).toMatchObject({ startedOn: null, finishedOn: null });
    });

    it('edits the start date of an open reading', async () => {
      const book = await saved();
      const id = await firstReadingId(book);
      const res = await editReading(book.cookie, id, { startedOn: '2026-03-03' });
      expect(readingSchema.parse(res.body)).toMatchObject({
        state: 'IN_PROGRESS',
        startedOn: '2026-03-03',
      });
    });

    it('rejects a date after today in the time zone of the user', async () => {
      const book = await saved('READING', 300, 'Pacific/Kiritimati');
      const id = await firstReadingId(book);
      const tomorrow = addDays(localToday('Pacific/Kiritimati'), 1);
      expectProblem(
        await editReading(book.cookie, id, { startedOn: tomorrow }),
        400,
        'READING_DATE_IN_FUTURE',
      );
      // Today for this user is already tomorrow in UTC.
      await editReading(book.cookie, id, { startedOn: localToday('Pacific/Kiritimati') }).expect(
        200,
      );
    });

    it('rejects a finish date on an open or abandoned reading', async () => {
      const book = await saved();
      const id = await firstReadingId(book);
      expectProblem(
        await editReading(book.cookie, id, { finishedOn: '2025-01-01' }),
        422,
        'FINISHED_DATE_NOT_ALLOWED',
      );
      await send('post', `/v1/library/${book.userBookId}/abandon`, book.cookie).expect(200);
      expectProblem(
        await editReading(book.cookie, id, { finishedOn: '2025-01-01' }),
        422,
        'FINISHED_DATE_NOT_ALLOWED',
      );
    });

    it('rejects a finish before the start, also against the stored date', async () => {
      const book = await addRead({ startedOn: '2025-01-02', finishedOn: '2025-02-10' });
      const id = await firstReadingId(book);
      expectProblem(
        await editReading(book.cookie, id, { finishedOn: '2025-01-01' }),
        400,
        'READING_DATES_ORDER',
      );
      expectProblem(
        await editReading(book.cookie, id, { startedOn: '2025-03-01' }),
        400,
        'READING_DATES_ORDER',
      );
      const stored = readingsResponseSchema.parse((await readingsOf(book, book.userBookId)).body);
      expect(stored.items[0]).toMatchObject({ startedOn: '2025-01-02', finishedOn: '2025-02-10' });
    });

    it('is 400 for an empty body, an unknown key only, or a bad date', async () => {
      const book = await saved();
      const id = await firstReadingId(book);
      expectProblem(await editReading(book.cookie, id, {}), 400, 'VALIDATION_ERROR');
      expectProblem(
        await editReading(book.cookie, id, { startedOn: 'soon' }),
        400,
        'VALIDATION_ERROR',
      );
      expectProblem(
        await editReading(book.cookie, 'not-an-id', { startedOn: null }),
        400,
        'VALIDATION_ERROR',
      );
    });

    it('is 401 without a session', async () => {
      const book = await saved();
      const id = await firstReadingId(book);
      expectProblem(await editReading('', id, { startedOn: null }), 401, 'UNAUTHENTICATED');
    });

    it('is 404 for another user, a missing reading and an archived book', async () => {
      const book = await saved();
      const id = await firstReadingId(book);
      const stranger = await createSession();
      expectProblem(await editReading(stranger.cookie, id, { startedOn: null }), 404, 'NOT_FOUND');
      expectProblem(
        await editReading(book.cookie, '0190f0f0-1234-7abc-8def-0123456789ab', { startedOn: null }),
        404,
        'NOT_FOUND',
      );
      await send('post', `/v1/library/${book.userBookId}/archive`, book.cookie).expect(200);
      expectProblem(await editReading(book.cookie, id, { startedOn: null }), 404, 'NOT_FOUND');
    });
  });

  describe('PATCH /v1/library/{id} with rating', () => {
    it('sets, repeats and clears the rating without touching anything else', async () => {
      const book = await saved('READ');

      const set = await patchBook(book.cookie, book.userBookId, { rating: 80 });
      expect(set.status).toBe(200);
      expect(set.body).toMatchObject({ status: 'READ', editionRef: book.work.editionRef });
      expect(libraryDetailSchema.parse((await detail(book, book.userBookId)).body).rating).toBe(80);

      await patchBook(book.cookie, book.userBookId, { rating: 80 }).expect(200);
      expect(libraryDetailSchema.parse((await detail(book, book.userBookId)).body).rating).toBe(80);

      await patchBook(book.cookie, book.userBookId, { rating: 0 }).expect(200);
      expect(libraryDetailSchema.parse((await detail(book, book.userBookId)).body).rating).toBe(0);

      await patchBook(book.cookie, book.userBookId, { rating: null }).expect(200);
      const after = libraryDetailSchema.parse((await detail(book, book.userBookId)).body);
      expect(after.rating).toBeNull();
      expect(after.status).toBe('READ');
    });

    it('rates an abandoned book and keeps the rating editable in later statuses', async () => {
      const book = await saved('ABANDONED');
      await patchBook(book.cookie, book.userBookId, { rating: 40 }).expect(200);

      await patchBook(book.cookie, book.userBookId, { status: 'READING' }).expect(200);
      await patchBook(book.cookie, book.userBookId, { rating: 60 }).expect(200);
      expect(libraryDetailSchema.parse((await detail(book, book.userBookId)).body)).toMatchObject({
        rating: 60,
        canAnnotate: true,
      });
    });

    it('is 422 RATING_NOT_ALLOWED before a read ends, and a clear is always allowed', async () => {
      for (const status of ['WANT_TO_READ', 'READING'] as const) {
        const book = await saved(status);
        expectProblem(
          await patchBook(book.cookie, book.userBookId, { rating: 60 }),
          422,
          'RATING_NOT_ALLOWED',
        );
        expect(
          libraryDetailSchema.parse((await detail(book, book.userBookId)).body).rating,
        ).toBeNull();
        await patchBook(book.cookie, book.userBookId, { rating: null }).expect(200);
      }
    });

    it('is 400 outside 0-100, for fractions, strings and an empty body', async () => {
      const book = await saved();
      for (const rating of [101, -1, 1.5, '80']) {
        expectProblem(
          await patchBook(book.cookie, book.userBookId, { rating }),
          400,
          'VALIDATION_ERROR',
        );
      }
      expectProblem(await patchBook(book.cookie, book.userBookId, {}), 400, 'VALIDATION_ERROR');
    });

    it('is 401 without a session and 404 for another user or an archived book', async () => {
      const book = await saved();
      const stranger = await createSession();
      expectProblem(await patchBook('', book.userBookId, { rating: 50 }), 401, 'UNAUTHENTICATED');
      expectProblem(
        await patchBook(stranger.cookie, book.userBookId, { rating: 50 }),
        404,
        'NOT_FOUND',
      );
      await send('post', `/v1/library/${book.userBookId}/archive`, book.cookie).expect(200);
      expectProblem(
        await patchBook(book.cookie, book.userBookId, { rating: 50 }),
        404,
        'NOT_FOUND',
      );
    });
  });
});
