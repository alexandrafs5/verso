import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  addToLibraryResponseSchema,
  reviewResponseSchema,
  type BookStatus,
  problemSchema,
} from '@verso/shared';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { CATALOG_PROVIDER, type CatalogProvider } from '../../infra/catalog/catalog-provider.js';
import { InMemoryCatalogProvider } from '../../infra/catalog/in-memory-catalog.provider.js';
import { EMAIL_PROVIDER, type EmailProvider } from '../../infra/email/email.provider.js';
import { InMemoryEmailProvider } from '../../infra/email/in-memory-email.provider.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { setupApp } from '../../setup-app.js';

process.env['BETTER_AUTH_SECRET'] ??= 'test-secret-test-secret-test-secret';
process.env['BETTER_AUTH_URL'] ??= 'http://localhost:3000';
process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';
process.env['AUTH_RATE_LIMIT_ENABLED'] = 'false';

const ORIGIN = 'http://localhost:3000';
const EMAIL_DOMAIN = '@reviews-test.local';
const PASSWORD = 'correct horse battery';
const TAG = `rv${Date.now().toString(36)}`;
// Open Library keys no other test file uses, because the columns are unique across the database.
const SEED = `${Date.now()}9`;

let counter = 0;
const uniqueEmail = (): string => `user${Date.now()}-${counter++}${EMAIL_DOMAIN}`;
const uniqueKey = (suffix: 'W' | 'M') => `OL${SEED}${counter++}${suffix}`;

describe('reviews (HTTP, real Postgres, fake provider)', () => {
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
    method: 'get' | 'post' | 'patch' | 'put' | 'delete',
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
  const saved = async (status: BookStatus = 'READ', pageCount: number | null = 300, tz = 'UTC') => {
    const session = await createSession(tz);
    const work = olWork(pageCount);
    const res = await send('post', '/v1/library', session.cookie)
      .send({ workRef: work.ref, editionRef: work.editionRef, status })
      .expect(201);
    const { userBookId } = addToLibraryResponseSchema.parse(res.body);
    return { ...session, userBookId, work };
  };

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

  type Book = { cookie: string; userBookId: string };

  const path = (userBookId: string) => `/v1/library/${userBookId}/review`;
  const put = (book: Book, body: object) =>
    send('put', path(book.userBookId), book.cookie).send(body);
  const read = async (book: Book) => {
    const res = await send('get', path(book.userBookId), book.cookie).expect(200);
    return reviewResponseSchema.parse(res.body).review;
  };
  const rows = (book: Book) => prisma.review.count({ where: { userBookId: book.userBookId } });
  const draft = { body: 'Loved it', visibility: 'PRIVATE', containsSpoilers: null };

  it('creates, replaces and deletes the one review of a book', async () => {
    const book = await saved('READ');
    expect(await read(book)).toBeNull();

    await put(book, draft).expect(200);
    const res = await put(book, {
      body: '  Even better\nthe second time ',
      visibility: 'PUBLIC',
      containsSpoilers: true,
    }).expect(200);
    expect(reviewResponseSchema.parse(res.body).review).toMatchObject({
      body: 'Even better\nthe second time',
      visibility: 'PUBLIC',
      containsSpoilers: true,
    });
    expect(await rows(book)).toBe(1);

    await send('delete', path(book.userBookId), book.cookie).expect(204);
    expect(await read(book)).toBeNull();
    expectProblem(await send('delete', path(book.userBookId), book.cookie), 404, 'NOT_FOUND');
  });

  it('accepts a review for an abandoned book', async () => {
    await put(await saved('ABANDONED'), draft).expect(200);
  });

  it.each(['READING', 'WANT_TO_READ'] as const)(
    'refuses a first review of a %s book, writing nothing',
    async (status) => {
      const book = await saved(status);
      expectProblem(await put(book, draft), 422, 'REVIEW_NOT_ALLOWED');
      expect(await rows(book)).toBe(0);
    },
  );

  it('keeps the review editable while the book is reread', async () => {
    const book = await saved('READ');
    await put(book, draft).expect(200);
    await send('post', `/v1/library/${book.userBookId}/reread`, book.cookie).expect(200);

    await put(book, { ...draft, body: 'Second thoughts' }).expect(200);
    await send('delete', path(book.userBookId), book.cookie).expect(204);
    await put(book, draft).expect(200);
  });

  it('rejects a public review without a spoiler answer, a blank body and a bad id', async () => {
    const book = await saved();
    expectProblem(await put(book, { ...draft, visibility: 'PUBLIC' }), 400, 'VALIDATION_ERROR');
    expectProblem(await put(book, { ...draft, body: ' ' }), 400, 'VALIDATION_ERROR');
    expectProblem(await put({ ...book, userBookId: 'nope' }, draft), 400, 'VALIDATION_ERROR');
    expect(await rows(book)).toBe(0);
  });

  it('answers 401 without a session, writing nothing', async () => {
    const book = await saved();
    const anonymous = { ...book, cookie: '' };
    expectProblem(await put(anonymous, draft), 401, 'UNAUTHENTICATED');
    expectProblem(await send('get', path(book.userBookId), ''), 401, 'UNAUTHENTICATED');
    expectProblem(await send('delete', path(book.userBookId), ''), 401, 'UNAUTHENTICATED');
    expect(await rows(book)).toBe(0);
  });

  it('answers 404 for a foreign or archived book, writing nothing', async () => {
    const book = await saved();
    await put(book, draft).expect(200);
    const stranger = { ...(await createSession()), userBookId: book.userBookId };
    const gone = async (as: Book) => {
      expectProblem(await send('get', path(as.userBookId), as.cookie), 404, 'NOT_FOUND');
      expectProblem(await put(as, { ...draft, body: 'Hijacked' }), 404, 'NOT_FOUND');
      expectProblem(await send('delete', path(as.userBookId), as.cookie), 404, 'NOT_FOUND');
    };

    await gone(stranger);
    await send('post', `/v1/library/${book.userBookId}/archive`, book.cookie).expect(200);
    await gone(book);

    expect(
      await prisma.review.findUnique({ where: { userBookId: book.userBookId } }),
    ).toMatchObject({ body: 'Loved it' });
  });

  it('goes with a permanently deleted book', async () => {
    const book = await saved();
    await put(book, draft).expect(200);
    await send('delete', `/v1/library/${book.userBookId}`, book.cookie).expect(204);
    expect(await rows(book)).toBe(0);
  });
});
