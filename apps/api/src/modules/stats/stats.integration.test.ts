import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  calendarResponseSchema,
  problemSchema,
  statsBooksResponseSchema,
  statsResponseSchema,
} from '@verso/shared';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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
const EMAIL_DOMAIN = '@stats-test.local';
const PASSWORD = 'correct horse battery';
const TAG = `st${Date.now().toString(36)}`;

let counter = 0;
const uniqueEmail = (): string => `user${Date.now()}-${counter++}${EMAIL_DOMAIN}`;
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe('GET /v1/me/stats (HTTP, real Postgres)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  const mailbox = new InMemoryEmailProvider();
  const fake = new InMemoryCatalogProvider();

  const cookieOf = (res: request.Response): string =>
    ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
      .map((c) => c.split(';')[0])
      .join('; ');

  const createUser = async (): Promise<{ cookie: string; id: string }> => {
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
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const signIn = await request(server)
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD });
    return { cookie: cookieOf(signIn), id: user.id };
  };

  const get = (path: string, cookie = '') => {
    const req = request(server).get(`/api/v1/me/stats${path}`);
    return cookie ? req.set('Cookie', cookie) : req;
  };
  const stats = async (cookie: string, path = '') => {
    const res = await get(path, cookie).expect(200);
    return statsResponseSchema.parse(res.body);
  };

  const author = (name: string) =>
    prisma.author.create({ data: { id: uuidv7(), name: `${TAG} ${name}` } });

  const genre = (slug: string) =>
    prisma.genre.upsert({
      where: { slug: `${TAG}-${slug}` },
      create: { id: uuidv7(), slug: `${TAG}-${slug}`, name: `${TAG} ${slug}` },
      update: {},
    });

  /** A library book written straight to the database. */
  const book = async (
    userId: string,
    options: {
      title: string;
      pageCount: number | null;
      rating?: number;
      archived?: boolean;
      hidden?: boolean;
      authorId?: string;
      genreId?: string;
    },
  ) => {
    const work = await prisma.work.create({
      data: { id: uuidv7(), title: `${TAG} ${options.title}` },
    });
    const edition = await prisma.edition.create({
      data: {
        id: uuidv7(),
        workId: work.id,
        title: work.title,
        pageCount: options.pageCount,
        coverUrl: `https://covers.test/${options.title}.jpg`,
      },
    });
    if (options.authorId) {
      await prisma.workAuthor.create({ data: { workId: work.id, authorId: options.authorId } });
    }
    if (options.genreId) {
      await prisma.workGenre.create({ data: { workId: work.id, genreId: options.genreId } });
    }
    return prisma.userBook.create({
      data: {
        id: uuidv7(),
        userId,
        workId: work.id,
        editionId: edition.id,
        status: 'READ',
        rating: options.rating ?? null,
        archivedAt: options.archived ? new Date() : null,
        hiddenFromProfile: options.hidden ?? false,
      },
    });
  };

  const reading = (
    userBookId: string,
    number: number,
    options: {
      state?: 'FINISHED' | 'ABANDONED' | 'IN_PROGRESS';
      startedOn?: string;
      finishedOn?: string;
    } = {},
  ) =>
    prisma.reading.create({
      data: {
        id: uuidv7(),
        userBookId,
        number,
        state: options.state ?? 'FINISHED',
        startedOn: options.startedOn ? day(options.startedOn) : null,
        finishedOn: options.finishedOn ? day(options.finishedOn) : null,
      },
    });

  const session = (
    userId: string,
    readingId: string,
    localDate: string,
    pagesRead: number | null,
    percent: [number, number] = [0, 0],
  ) =>
    prisma.readingSession.create({
      data: {
        id: uuidv7(),
        readingId,
        userId,
        localDate: day(localDate),
        fromPercentBp: percent[0],
        toPercentBp: percent[1],
        pagesRead,
      },
    });

  /** Two finished books, a reread, an abandoned book, an undated read and one old year. */
  const seed = async () => {
    const user = await createUser();
    const ana = await author('Ana');
    const bo = await author('Bo');
    const fiction = await genre('fiction');
    const poetry = await genre('poetry');

    const long = await book(user.id, {
      title: 'long',
      pageCount: 300,
      rating: 80,
      // Hidden from the profile: its owner still gets it in the stats.
      hidden: true,
      authorId: ana.id,
      genreId: fiction.id,
    });
    const first = await reading(long.id, 1, { startedOn: '2026-01-01', finishedOn: '2026-01-10' });
    const reread = await reading(long.id, 2, { finishedOn: '2026-03-05' });

    const quick = await book(user.id, {
      title: 'quick',
      pageCount: 100,
      rating: 95,
      archived: true,
      authorId: bo.id,
      genreId: poetry.id,
    });
    await reading(quick.id, 1, { startedOn: '2026-02-01', finishedOn: '2026-02-01' });

    const dropped = await book(user.id, {
      title: 'dropped',
      pageCount: 900,
      rating: 100,
      authorId: bo.id,
      genreId: poetry.id,
    });
    const abandoned = await reading(dropped.id, 1, { state: 'ABANDONED' });

    const old = await book(user.id, { title: 'old', pageCount: null, authorId: ana.id });
    await reading(old.id, 1, { finishedOn: '2025-06-01' });
    await reading(old.id, 2);

    await session(user.id, first.id, '2026-01-01', 40);
    await session(user.id, first.id, '2026-01-02', 20);
    // Percent only on a 300-page edition: 150 pages.
    await session(user.id, reread.id, '2026-03-04', null, [0, 5000]);
    await session(user.id, abandoned.id, '2026-03-05', 10);
    await session(user.id, abandoned.id, '2025-12-31', 5);
    await prisma.yearlyGoal.create({
      data: { id: uuidv7(), userId: user.id, year: 2026, targetBooks: 12 },
    });
    return { ...user, long, quick, ana, bo };
  };

  let seeded: Awaited<ReturnType<typeof seed>>;

  const clean = async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: EMAIL_DOMAIN } } });
    await prisma.work.deleteMany({ where: { title: { startsWith: TAG } } });
    await prisma.author.deleteMany({ where: { name: { startsWith: TAG } } });
    await prisma.genre.deleteMany({ where: { slug: { startsWith: TAG } } });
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
    provider.getWork = (key) => fake.getWork(key);
    provider.listEditions = (key, opts) => fake.listEditions(key, opts);
    provider.getAuthor = (key) => fake.getAuthor(key);
    await clean();
    seeded = await seed();
  });

  afterAll(async () => {
    await clean();
    await app.close();
  });

  it('answers 401 without a session on both routes', async () => {
    await get('').expect(401);
    await get('/calendar?year=2026').expect(401);
  });

  it('answers 400 for a bad range or year', async () => {
    for (const path of [
      '?from=2026-01-01',
      '?from=2026-02-01&to=2026-01-01',
      '?from=soon&to=later',
      '/calendar',
      '/calendar?year=abc',
    ]) {
      const res = await get(path, seeded.cookie).expect(400);
      expect(problemSchema.parse(res.body).code).toBe('VALIDATION_ERROR');
    }
  });

  it('gives zeros and empty lists to a user without data, never another user rows', async () => {
    const other = await createUser();

    expect(await stats(other.cookie, '?from=2026-01-01&to=2026-12-31')).toEqual({
      from: '2026-01-01',
      to: '2026-12-31',
      totals: {
        booksFinished: 0,
        pagesRead: 0,
        daysRead: 0,
        avgPagesPerDay: null,
        longestStreak: 0,
        unknownDateBooks: 0,
      },
      goal: { year: 2026, target: null, finished: 0 },
      months: [],
      booksPerYear: [],
      genres: [],
      authors: [],
      records: { longestBook: null, fastestRead: null, highestRated: null },
    });
    const calendar = await get('/calendar?year=2026', other.cookie).expect(200);
    expect(calendar.body).toEqual({ year: 2026, days: [] });
  });

  it('aggregates one year', async () => {
    const body = await stats(seeded.cookie, '?from=2026-01-01&to=2026-12-31');

    expect(body.totals).toEqual({
      booksFinished: 3,
      pagesRead: 220,
      daysRead: 4,
      avgPagesPerDay: 55,
      longestStreak: 2,
      unknownDateBooks: 1,
    });
    expect(body.goal).toEqual({ year: 2026, target: 12, finished: 3 });
    expect(body.months).toHaveLength(12);
    expect(body.months.slice(0, 3)).toEqual([
      { month: '2026-01', pages: 60, daysRead: 2, avgPagesPerDay: 30 },
      { month: '2026-02', pages: 0, daysRead: 0, avgPagesPerDay: null },
      { month: '2026-03', pages: 160, daysRead: 2, avgPagesPerDay: 80 },
    ]);
    expect(body.booksPerYear).toEqual([]);
    expect(body.genres).toEqual([
      { slug: `${TAG}-fiction`, name: `${TAG} fiction`, books: 2 },
      { slug: `${TAG}-poetry`, name: `${TAG} poetry`, books: 1 },
    ]);
    expect(body.authors).toEqual([
      {
        ref: seeded.ana.id,
        name: `${TAG} Ana`,
        books: 2,
        coverUrls: ['https://covers.test/long.jpg'],
      },
      {
        ref: seeded.bo.id,
        name: `${TAG} Bo`,
        books: 1,
        coverUrls: ['https://covers.test/quick.jpg'],
      },
    ]);
    expect(body.records).toEqual({
      longestBook: {
        userBookId: seeded.long.id,
        title: `${TAG} long`,
        coverUrl: 'https://covers.test/long.jpg',
        pageCount: 300,
      },
      fastestRead: {
        userBookId: null,
        title: `${TAG} quick`,
        coverUrl: 'https://covers.test/quick.jpg',
        pagesPerDay: 100,
        days: 1,
      },
      highestRated: {
        userBookId: null,
        title: `${TAG} quick`,
        coverUrl: 'https://covers.test/quick.jpg',
        rating: 95,
      },
    });
  });

  it('counts undated reads and every year in all time', async () => {
    const body = await stats(seeded.cookie);

    expect(body.from).toBeNull();
    expect(body.goal).toBeNull();
    expect(body.totals).toMatchObject({
      booksFinished: 5,
      pagesRead: 225,
      daysRead: 5,
      unknownDateBooks: 1,
    });
    expect(body.booksPerYear).toEqual([
      { year: 2025, books: 1 },
      { year: 2026, books: 3 },
    ]);
    expect(body.months.map((month) => month.month)).toEqual([
      '2025-12',
      '2026-01',
      '2026-02',
      '2026-03',
    ]);
    expect(body.authors[0]).toMatchObject({ name: `${TAG} Ana`, books: 4 });
  });

  it('includes both ends of a custom range', async () => {
    const body = await stats(seeded.cookie, '?from=2026-01-02&to=2026-02-01');

    expect(body.goal).toBeNull();
    expect(body.totals).toMatchObject({
      booksFinished: 2,
      pagesRead: 20,
      daysRead: 1,
      longestStreak: 1,
    });
  });

  it('answers the same request again from the cache', async () => {
    const user = await createUser();
    await stats(user.cookie);
    const added = await book(user.id, { title: 'late', pageCount: 50 });
    // Written behind the API: no event, so the cached answer stays.
    await reading(added.id, 1, { finishedOn: '2026-05-01' });

    expect((await stats(user.cookie)).totals.booksFinished).toBe(0);
    expect(await prisma.externalCache.count({ where: { key: `stats:${user.id}:all:all` } })).toBe(
      1,
    );
  });

  it('shows every write made through the API in the next answer', async () => {
    const user = await createUser();
    const year = new Date().getUTCFullYear();
    const range = `?from=${year}-01-01&to=${year}-12-31`;
    const send = (method: 'post' | 'put' | 'patch' | 'delete', path: string) =>
      request(server)[method](`/api/v1${path}`).set('Origin', ORIGIN).set('Cookie', user.cookie);
    const now = () => stats(user.cookie, range);

    const saved = await book(user.id, { title: 'writes', pageCount: 200 });
    await prisma.userBook.update({ where: { id: saved.id }, data: { status: 'WANT_TO_READ' } });
    await stats(user.cookie, range);

    // Yearly goal.
    await send('put', `/me/goals/${year}`).send({ targetBooks: 7 }).expect(200);
    expect((await now()).goal?.target).toBe(7);

    // Status change, then a session: log, edit, delete.
    await send('patch', `/library/${saved.id}`).send({ status: 'READING' }).expect(200);
    const logged = await send('post', `/library/${saved.id}/sessions`)
      .send({ page: 50 })
      .expect(201);
    expect((await now()).totals.pagesRead).toBe(50);
    const sessionId = (logged.body as { session: { id: string } }).session.id;
    await send('patch', `/sessions/${sessionId}`).send({ page: 80 }).expect(200);
    expect((await now()).totals.pagesRead).toBe(80);
    await send('delete', `/sessions/${sessionId}`).expect(204);
    expect((await now()).totals.pagesRead).toBe(0);

    // Named action, rating, reading date.
    await send('post', `/library/${saved.id}/finish`).expect(200);
    expect((await now()).totals.booksFinished).toBe(1);
    await send('patch', `/library/${saved.id}`).send({ rating: 60 }).expect(200);
    expect((await now()).records.highestRated?.rating).toBe(60);
    const done = await prisma.reading.findFirstOrThrow({ where: { userBookId: saved.id } });
    await send('patch', `/readings/${done.id}`)
      .send({ finishedOn: `${year - 1}-06-01`, startedOn: null })
      .expect(200);
    expect((await now()).totals.booksFinished).toBe(0);
    await send('patch', `/readings/${done.id}`)
      .send({ finishedOn: `${year}-01-01` })
      .expect(200);

    // Archive, restore, delete: the record loses its link, gets it back, then goes.
    await send('post', `/library/${saved.id}/archive`).expect(200);
    expect((await now()).records.longestBook?.userBookId).toBeNull();
    await send('post', `/library/${saved.id}/restore`).expect(200);
    expect((await now()).records.longestBook?.userBookId).toBe(saved.id);
    await send('delete', `/library/${saved.id}`).expect(204);
    expect((await now()).totals.booksFinished).toBe(0);
  });

  it('refreshes after a book is added and after its edition changes', async () => {
    const user = await createUser();
    // Open Library keys no other test file uses, because the columns are unique.
    const [workKey, short, long] = [
      `OL${Date.now()}8W`,
      `OL${Date.now()}81M`,
      `OL${Date.now()}82M`,
    ];
    fake.addWork({
      olWorkKey: workKey,
      title: `${TAG} added`,
      subtitle: null,
      description: null,
      firstPublishYear: 1955,
      coverUrl: null,
      authorKeys: [],
      subjects: [],
    });
    for (const [olEditionKey, pageCount] of [
      [short, 100],
      [long, 400],
    ] as const) {
      fake.addEdition({
        olEditionKey,
        olWorkKey: workKey,
        title: `${TAG} added`,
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
    }
    const send = (method: 'post' | 'patch', path: string) =>
      request(server)[method](`/api/v1${path}`).set('Origin', ORIGIN).set('Cookie', user.cookie);
    expect((await stats(user.cookie)).totals.booksFinished).toBe(0);

    const added = await send('post', '/library')
      .send({ workRef: `ol:${workKey}`, editionRef: `ol:${short}`, status: 'READ' })
      .expect(201);
    const after = await stats(user.cookie);
    expect(after.totals.booksFinished).toBe(1);
    expect(after.records.longestBook?.pageCount).toBe(100);

    const { userBookId } = added.body as { userBookId: string };
    await send('patch', `/library/${userBookId}`)
      .send({ editionRef: `ol:${long}` })
      .expect(200);
    expect((await stats(user.cookie)).records.longestBook?.pageCount).toBe(400);
  });

  it('lists the days of a year with their pages', async () => {
    const res = await get('/calendar?year=2026', seeded.cookie).expect(200);

    expect(calendarResponseSchema.parse(res.body).days).toEqual([
      { date: '2026-01-01', pages: 40 },
      { date: '2026-01-02', pages: 20 },
      { date: '2026-03-04', pages: 150 },
      { date: '2026-03-05', pages: 10 },
    ]);
  });

  describe('/books (SPEC 38)', () => {
    const books = async (cookie: string, query: string) => {
      const res = await get(`/books?${query}`, cookie).expect(200);
      return statsBooksResponseSchema.parse(res.body).items;
    };
    const year = 'from=2026-01-01&to=2026-12-31';

    it('lists one row per book of an author, with the reads of the period', async () => {
      const user = await seed();
      const dated = await books(user.cookie, `author=${user.ana.id}&${year}`);
      expect(dated).toEqual([
        {
          userBookId: user.long.id,
          title: `${TAG} long`,
          authors: [user.ana.name],
          coverUrl: 'https://covers.test/long.jpg',
          finishedOn: '2026-03-05',
          reads: 2,
        },
      ]);
      // All time adds the old book, whose reads add up with its undated one.
      const all = await books(user.cookie, `author=${user.ana.id}`);
      expect(all.map((item) => [item.title, item.reads])).toEqual([
        [`${TAG} long`, 2],
        [`${TAG} old`, 2],
      ]);
    });

    it('lists a genre, without the abandoned book and without a link to an archived one', async () => {
      const user = await seed();
      const items = await books(user.cookie, `genre=${TAG}-poetry&${year}`);
      expect(items.map((item) => [item.title, item.userBookId, item.reads])).toEqual([
        [`${TAG} quick`, null, 1],
      ]);
    });

    it('needs a session and a valid query, and never shows the books of another user', async () => {
      const user = await seed();
      const other = await createUser();
      await get(`/books?author=${user.ana.id}`).expect(401);
      await get('/books', user.cookie).expect(400);
      expect(await books(other.cookie, `author=${user.ana.id}`)).toEqual([]);
    });
  });
});
