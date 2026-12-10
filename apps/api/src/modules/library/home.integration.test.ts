import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  addToLibraryResponseSchema,
  type BookStatus,
  homeResponseSchema,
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
import { v7 as uuidv7 } from 'uuid';
import type { AuthUser } from '../auth/index.js';
import { addDays, localToday } from '../reading/domain/local-date.js';
import { HomeService } from './home.service.js';
import { setupApp } from '../../setup-app.js';

process.env['BETTER_AUTH_SECRET'] ??= 'test-secret-test-secret-test-secret';
process.env['BETTER_AUTH_URL'] ??= 'http://localhost:3000';
process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';
process.env['AUTH_RATE_LIMIT_ENABLED'] = 'false';

const ORIGIN = 'http://localhost:3000';
const EMAIL_DOMAIN = '@home-test.local';
const PASSWORD = 'correct horse battery';
const TAG = `hm${Date.now().toString(36)}`;
// Open Library keys no other test file uses, because the columns are unique across the database.
const SEED = `${Date.now()}9`;

let counter = 0;
const uniqueEmail = (): string => `user${Date.now()}-${counter++}${EMAIL_DOMAIN}`;
const uniqueKey = (suffix: 'W' | 'M') => `OL${SEED}${counter++}${suffix}`;

describe('GET /v1/home (HTTP, real Postgres, fake provider)', () => {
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

  const home = (cookie: string) => send('get', '/v1/home', cookie);
  const parsed = async (cookie: string) => homeResponseSchema.parse((await home(cookie)).body);

  /** A book written straight to the database, for lists too long to build through the API. */
  const direct = async (userId: string, status: BookStatus, open = status === 'READING') => {
    const work = await prisma.work.create({ data: { id: uuidv7(), title: `${TAG} direct` } });
    const edition = await prisma.edition.create({
      data: { id: uuidv7(), workId: work.id, title: `${TAG} direct ed`, pageCount: 200 },
    });
    const book = await prisma.userBook.create({
      data: { id: uuidv7(), userId, workId: work.id, editionId: edition.id, status },
    });
    if (open) {
      await prisma.reading.create({
        data: { id: uuidv7(), userBookId: book.id, number: 1, state: 'IN_PROGRESS' },
      });
    }
    return book;
  };

  const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

  describe('access', () => {
    it('answers 401 without a session', async () => {
      const res = await home('');
      expect(res.status).toBe(401);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expect(problemSchema.parse(res.body).code).toBeDefined();
    });
  });

  describe('a new user', () => {
    it('gets an empty payload with a goal year and no target', async () => {
      const session = await createSession();
      const body = await parsed(session.cookie);

      expect(body).toMatchObject({
        displayName: 'Test User',
        line: null,
        libraryTotal: 0,
        reading: [],
        goal: { target: null, finished: 0 },
        month: { pagesRead: 0, booksFinished: 0, avgPagesPerDay: 0 },
        highlights: [],
        wantToRead: { items: [], total: 0 },
      });
      expect(body.streak.current).toBe(0);
      expect(body.streak.last7).toHaveLength(7);
      expect(body.goal.year).toBe(Number(localToday('UTC').slice(0, 4)));
    });
  });

  describe('a reader', () => {
    it('sees the book being read, its progress, the streak and the month', async () => {
      const book = await saved('READING', 300);
      await log(book, { page: 150 }).expect(201);

      const body = await parsed(book.cookie);

      expect(body.libraryTotal).toBe(1);
      expect(body.reading).toHaveLength(1);
      expect(body.reading[0]).toMatchObject({
        userBookId: book.userBookId,
        title: `${TAG} work`,
        isReread: false,
        readCount: 0,
        progress: { unit: 'PAGES', currentPage: 150, pageCount: 300, percentBp: 5000 },
      });
      expect(body.streak.current).toBe(1);
      expect(body.streak.last7.at(-1)?.read).toBe(true);
      expect(body.month.pagesRead).toBe(150);
      expect(body.month.avgPagesPerDay).toBe(Math.round(150 / Number(localToday('UTC').slice(8))));
      // A session today turns the line into the streak.
      expect(body.line).toEqual({ kind: 'STREAK', days: 1 });
    });

    it('counts a percent-only session on the page count the edition has now', async () => {
      const book = await saved('READING', null);
      await log(book, { percentBp: 5000 }).expect(201);
      await prisma.edition.updateMany({
        where: { userBooks: { some: { id: book.userBookId } } },
        data: { pageCount: 300 },
      });

      expect((await parsed(book.cookie)).month.pagesRead).toBe(150);
    });

    it('counts the pages left when the last session was yesterday', async () => {
      const book = await saved('READING', 300);
      await log(book, { page: 260, localDate: addDays(localToday('UTC'), -1) }).expect(201);

      const body = await parsed(book.cookie);

      expect(body.line).toEqual({ kind: 'PAGES_LEFT', title: `${TAG} work`, pages: 40 });
    });

    it('has no line for a user without books', async () => {
      const session = await createSession();
      expect((await parsed(session.cookie)).line).toBeNull();
    });

    it('says nothing was logged today for a book without pages', async () => {
      const book = await saved('READING', null);
      expect((await parsed(book.cookie)).line).toEqual({ kind: 'NOT_LOGGED_TODAY' });
    });

    it('counts a finished book in the goal and the month, and shows the target', async () => {
      const book = await saved('READING', 300);
      const year = Number(localToday('UTC').slice(0, 4));
      await send('put', `/v1/me/goals/${year}`, book.cookie).send({ targetBooks: 3 }).expect(200);
      await send('post', `/v1/library/${book.userBookId}/finish`, book.cookie).expect(200);

      const body = await parsed(book.cookie);

      expect(body.goal).toEqual({ year, target: 3, finished: 1 });
      expect(body.month.booksFinished).toBe(1);
      expect(body.reading).toEqual([]);
    });

    it('marks a reread and counts the earlier finish', async () => {
      const book = await saved('READING', 300);
      await send('post', `/v1/library/${book.userBookId}/finish`, book.cookie).expect(200);
      await send('post', `/v1/library/${book.userBookId}/reread`, book.cookie).expect(200);

      const body = await parsed(book.cookie);

      expect(body.reading[0]).toMatchObject({ isReread: true, readCount: 1 });
    });

    it('keeps archived books out of the lists but still counts their readings', async () => {
      const book = await saved('READING', 300);
      await send('post', `/v1/library/${book.userBookId}/finish`, book.cookie).expect(200);
      await send('post', `/v1/library/${book.userBookId}/archive`, book.cookie).expect(200);

      const body = await parsed(book.cookie);

      expect(body.libraryTotal).toBe(0);
      expect(body.goal.finished).toBe(1);
      expect(body.month.booksFinished).toBe(1);
    });

    it('lists Want to read newest first with the full total', async () => {
      const session = await createSession();
      for (let i = 0; i < 13; i += 1) await direct(session.id, 'WANT_TO_READ');
      const first = await prisma.userBook.findFirst({
        where: { userId: session.id },
        orderBy: { addedAt: 'asc' },
      });

      const body = await parsed(session.cookie);

      expect(body.wantToRead.total).toBe(13);
      expect(body.wantToRead.items).toHaveLength(12);
      expect(body.wantToRead.items.map((item) => item.userBookId)).not.toContain(first?.id);
    });

    it('caps Currently reading at 20, the most recently touched first', async () => {
      const session = await createSession();
      const oldest = await direct(session.id, 'READING');
      for (let i = 0; i < 20; i += 1) await direct(session.id, 'READING');
      // Touch the oldest book last: its reading gets the newest updatedAt.
      await prisma.reading.updateMany({
        where: { userBookId: oldest.id },
        data: { percentBp: 100 },
      });

      const body = await parsed(session.cookie);

      expect(body.reading).toHaveLength(20);
      expect(body.reading[0]?.userBookId).toBe(oldest.id);
    });
  });

  describe('recent highlights', () => {
    const annotate = (s: { cookie: string; userBookId: string }, body: object) =>
      send('post', `/v1/library/${s.userBookId}/annotations`, s.cookie).send(body).expect(201);
    const highlight = (s: { cookie: string; userBookId: string }, text: string, page = 10) =>
      annotate(s, { type: 'HIGHLIGHT', text, page });

    it('returns the 3 newest highlights with their book, and no bookmarks or notes', async () => {
      const book = await saved('READING', 300);
      for (const text of ['first', 'second', 'third']) await highlight(book, text);
      const fourth = await highlight(book, 'fourth', 42);
      await send('post', `/v1/annotations/${(fourth.body as { id: string }).id}/notes`, book.cookie)
        .send({ body: 'a note' })
        .expect(201);
      await annotate(book, { type: 'BOOKMARK', page: 80 });

      const body = await parsed(book.cookie);

      expect(body.highlights.map((item) => item.text)).toEqual(['fourth', 'third', 'second']);
      expect(body.highlights[0]).toMatchObject({
        userBookId: book.userBookId,
        title: `${TAG} work`,
        page: 42,
        percentBp: 1400,
      });
    });

    it('leaves out an archived book until it is restored', async () => {
      const book = await saved('READING', 300);
      await highlight(book, 'kept for later');
      await send('post', `/v1/library/${book.userBookId}/archive`, book.cookie).expect(200);
      expect((await parsed(book.cookie)).highlights).toEqual([]);

      await send('post', `/v1/library/${book.userBookId}/restore`, book.cookie).expect(200);
      expect((await parsed(book.cookie)).highlights).toHaveLength(1);
    });

    it('shows the owner a private highlight of a hidden book, whatever its status', async () => {
      const book = await saved('ABANDONED', 300);
      await annotate(book, {
        type: 'HIGHLIGHT',
        text: 'only mine',
        page: 5,
        visibility: 'PRIVATE',
      });
      await send('patch', `/v1/library/${book.userBookId}`, book.cookie)
        .send({ hiddenFromProfile: true, annotationVisibility: 'PRIVATE' })
        .expect(200);

      expect((await parsed(book.cookie)).highlights.map((item) => item.text)).toEqual([
        'only mine',
      ]);
    });

    it('does not move a highlight when it is edited', async () => {
      const book = await saved('READING', 300);
      const older = await highlight(book, 'older');
      await highlight(book, 'newer');
      await send('patch', `/v1/annotations/${(older.body as { id: string }).id}`, book.cookie)
        .send({ text: 'older, edited' })
        .expect(200);

      const body = await parsed(book.cookie);

      expect(body.highlights.map((item) => item.text)).toEqual(['newer', 'older, edited']);
    });

    it('never shows another user a highlight', async () => {
      const other = await saved('READING', 300);
      await highlight(other, 'private line');
      const mine = await saved('READING', 300);

      expect((await parsed(mine.cookie)).highlights).toEqual([]);
    });
  });

  describe('isolation', () => {
    it('never shows another user a book, a session or a goal', async () => {
      const other = await saved('READING', 300);
      await log(other, { page: 100 }).expect(201);
      const year = Number(localToday('UTC').slice(0, 4));
      await send('put', `/v1/me/goals/${year}`, other.cookie).send({ targetBooks: 9 }).expect(200);
      const mine = await createSession();

      const body = await parsed(mine.cookie);

      expect(body.libraryTotal).toBe(0);
      expect(body.reading).toEqual([]);
      expect(body.streak.current).toBe(0);
      expect(body.goal.target).toBeNull();
      expect(body.month.pagesRead).toBe(0);
    });
  });

  describe('time zones and calendar edges (service with a fixed clock)', () => {
    const asUser = async (timeZone: string): Promise<AuthUser> => {
      const session = await createSession(timeZone);
      return (await prisma.user.findUniqueOrThrow({ where: { id: session.id } })) as AuthUser;
    };
    const service = () => app.get(HomeService);

    it('leaves the last day of the previous month out of the month', async () => {
      const user = await asUser('UTC');
      const book = await direct(user.id, 'READING');
      const reading = await prisma.reading.findFirstOrThrow({ where: { userBookId: book.id } });
      for (const [localDate, pagesRead] of [
        ['2026-11-30', 90],
        ['2026-12-01', 10],
        ['2026-12-09', 20],
      ] as const) {
        await prisma.readingSession.create({
          data: {
            id: uuidv7(),
            readingId: reading.id,
            userId: user.id,
            localDate: day(localDate),
            toPercentBp: 0,
            fromPercentBp: 0,
            pagesRead,
          },
        });
      }

      const body = await service().get(user, new Date('2026-12-09T12:00:00Z'));

      expect(body.month.pagesRead).toBe(30);
      expect(body.month.avgPagesPerDay).toBe(3);
    });

    it('uses the year of the user clock for the goal and the finished count', async () => {
      const user = await asUser('Pacific/Auckland');
      const book = await direct(user.id, 'READ', false);
      await prisma.reading.create({
        data: {
          id: uuidv7(),
          userBookId: book.id,
          number: 1,
          state: 'FINISHED',
          finishedOn: day('2026-12-30'),
        },
      });
      await prisma.reading.create({
        data: {
          id: uuidv7(),
          userBookId: book.id,
          number: 2,
          state: 'FINISHED',
          finishedOn: day('2027-01-01'),
        },
      });

      // 23:30 UTC on New Year's Eve is already 2027 in Auckland.
      const body = await service().get(user, new Date('2026-12-31T23:30:00Z'));

      expect(body.goal).toEqual({ year: 2027, target: null, finished: 1 });
      expect(body.month.booksFinished).toBe(1);
    });

    it('reads the greeting from the clock of the user time zone', async () => {
      const user = await asUser('America/Mexico_City');
      expect((await service().get(user, new Date('2026-12-09T03:00:00Z'))).timeOfDay).toBe(
        'EVENING',
      );
      expect((await service().get(user, new Date('2026-12-09T15:00:00Z'))).timeOfDay).toBe(
        'MORNING',
      );
    });
  });
});
