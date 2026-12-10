import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { calendarResponseSchema, problemSchema, statsResponseSchema } from '@verso/shared';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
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
    expect(
      await prisma.externalCache.count({ where: { key: `stats:${user.id}:all:all` } }),
    ).toBe(1);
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
});
