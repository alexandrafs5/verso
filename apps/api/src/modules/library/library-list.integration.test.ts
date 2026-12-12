import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  archivedResponseSchema,
  hiddenResponseSchema,
  libraryResponseSchema,
  problemSchema,
} from '@verso/shared';
import pg from 'pg';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { CATALOG_PROVIDER, type CatalogProvider } from '../../infra/catalog/catalog-provider.js';
import { EMAIL_PROVIDER, type EmailProvider } from '../../infra/email/email.provider.js';
import { InMemoryEmailProvider } from '../../infra/email/in-memory-email.provider.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { setupApp } from '../../setup-app.js';

process.env['BETTER_AUTH_SECRET'] ??= 'test-secret-test-secret-test-secret';
process.env['BETTER_AUTH_URL'] ??= 'http://localhost:3000';
process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';
process.env['AUTH_RATE_LIMIT_ENABLED'] = 'false';

const ORIGIN = 'http://localhost:3000';
const EMAIL_DOMAIN = '@library-list-test.local';
const PASSWORD = 'correct horse battery';
const PREFIX = `ll${Date.now().toString(36)}`;

let counter = 0;
const uniqueEmail = (): string => `user${Date.now()}-${counter++}${EMAIL_DOMAIN}`;
const asDate = (day: string): Date => new Date(`${day}T00:00:00Z`);

type SeedBook = {
  title?: string;
  authors?: string[];
  status?: 'READING' | 'READ' | 'WANT_TO_READ' | 'ABANDONED';
  rating?: number | null;
  addedAt?: string;
  archived?: boolean;
  hidden?: boolean;
  progressStyle?: 'PAGES' | 'PERCENT';
  coverUrl?: string | null;
  /** Covers of other editions of the work, oldest first. */
  otherCovers?: (string | null)[];
  pageCount?: number | null;
  readings?: Omit<Prisma.ReadingUncheckedCreateWithoutUserBookInput, 'id' | 'number'>[];
};

describe('GET /v1/library (HTTP, real Postgres)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  const mailbox = new InMemoryEmailProvider();
  const authorIds: string[] = [];

  const cookieOf = (res: request.Response): string =>
    ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
      .map((c) => c.split(';')[0])
      .join('; ');

  const createSession = async (): Promise<{ cookie: string; id: string }> => {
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

  /** Writes a work, its editions and one library book of the user, straight to the database. */
  const seed = async (userId: string, book: SeedBook = {}) => {
    const workId = uuidv7();
    const title = `${PREFIX} ${book.title ?? `book ${counter++}`}`;
    await prisma.work.create({ data: { id: workId, title } });
    for (const [position, name] of (book.authors ?? []).entries()) {
      const authorId = uuidv7();
      authorIds.push(authorId);
      await prisma.author.create({ data: { id: authorId, name } });
      await prisma.workAuthor.create({ data: { workId, authorId, position } });
    }
    for (const [index, coverUrl] of (book.otherCovers ?? []).entries()) {
      await prisma.edition.create({
        data: {
          id: uuidv7(),
          workId,
          title,
          coverUrl,
          createdAt: new Date(Date.UTC(2020, 0, index + 1)),
        },
      });
    }
    const editionId = uuidv7();
    await prisma.edition.create({
      data: {
        id: editionId,
        workId,
        title,
        coverUrl: book.coverUrl ?? null,
        pageCount: book.pageCount ?? null,
      },
    });
    const id = uuidv7();
    await prisma.userBook.create({
      data: {
        id,
        userId,
        workId,
        editionId,
        status: book.status ?? 'WANT_TO_READ',
        rating: book.rating ?? null,
        hiddenFromProfile: book.hidden ?? false,
        progressStyle: book.progressStyle ?? null,
        archivedAt: book.archived ? new Date() : null,
        ...(book.addedAt ? { addedAt: new Date(book.addedAt) } : {}),
        readings: {
          create: (book.readings ?? []).map((reading, index) => ({
            ...reading,
            id: uuidv7(),
            number: index + 1,
          })),
        },
      },
    });
    return { id, workId, editionId, title };
  };

  const get = (cookie: string, query = '') =>
    request(server).get(`/api/v1/library${query}`).set('Cookie', cookie);

  const list = async (cookie: string, query = '') => {
    const res = await get(cookie, query);
    expect(res.status).toBe(200);
    return libraryResponseSchema.parse(res.body);
  };

  const idsOf = async (cookie: string, query = '') =>
    (await list(cookie, query)).items.map((item) => item.userBookId);

  const expectProblem = (res: request.Response, status: number, code: string) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(problemSchema.parse(res.body).code).toBe(code);
  };

  // Users first: their cascade removes the library rows that block deleting works.
  const clean = async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: EMAIL_DOMAIN } } });
    await prisma.work.deleteMany({ where: { title: { startsWith: PREFIX } } });
    await prisma.author.deleteMany({ where: { id: { in: authorIds } } });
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
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await clean();
    await app.close();
  });

  describe('GET /v1/library/archived', () => {
    const getArchived = (cookie: string, query = '') => get(cookie, `/archived${query}`);
    const archivedPage = async (cookie: string, query = '') => {
      const res = await getArchived(cookie, query);
      expect(res.status).toBe(200);
      return archivedResponseSchema.parse(res.body);
    };
    const archive = (id: string, at: string) =>
      prisma.userBook.update({ where: { id }, data: { archivedAt: new Date(at) } });

    it('answers 401 without a session', async () => {
      expectProblem(await getArchived(''), 401, 'UNAUTHENTICATED');
    });

    it("lists only the user's archived books, newest first", async () => {
      const mine = await createSession();
      const other = await createSession();
      const older = await seed(mine.id, { title: 'older', authors: ['B', 'A'], coverUrl: 'c' });
      const newer = await seed(mine.id, { title: 'newer' });
      await seed(mine.id);
      await archive(older.id, '2026-01-01T00:00:00Z');
      await archive(newer.id, '2026-02-01T00:00:00Z');
      await seed(other.id, { archived: true });

      const res = await getArchived(mine.cookie);
      const body = archivedResponseSchema.parse(res.body);

      expect(res.headers['x-ratelimit-limit-writes']).toBeUndefined();
      expect(body.nextCursor).toBeNull();
      expect(body.items.map((item) => item.userBookId)).toEqual([newer.id, older.id]);
      expect(body.items[1]).toEqual({
        userBookId: older.id,
        workRef: older.workId,
        title: older.title,
        authors: ['B', 'A'],
        coverUrl: 'c',
        archivedAt: '2026-01-01T00:00:00.000Z',
      });
    });

    it('pages without repeating or missing a book, also with equal dates', async () => {
      const { cookie, id } = await createSession();
      const ids: string[] = [];
      for (let i = 0; i < 5; i++) {
        const book = await seed(id);
        await archive(book.id, i < 3 ? '2026-03-01T00:00:00Z' : '2026-02-01T00:00:00Z');
        ids.push(book.id);
      }

      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const page: Awaited<ReturnType<typeof archivedPage>> = await archivedPage(
          cookie,
          `?limit=2${cursor ? `&cursor=${cursor}` : ''}`,
        );
        seen.push(...page.items.map((item) => item.userBookId));
        cursor = page.nextCursor;
      } while (cursor);

      expect([...seen].sort()).toEqual([...ids].sort());
      expect(seen).toHaveLength(5);
    });

    it('answers 400 for a bad cursor or limit', async () => {
      const { cookie } = await createSession();
      expectProblem(await getArchived(cookie, '?cursor=nope'), 400, 'INVALID_CURSOR');
      expectProblem(await getArchived(cookie, '?limit=61'), 400, 'VALIDATION_ERROR');
    });
  });

  describe('GET /v1/library/hidden', () => {
    const getHidden = (cookie: string, query = '') => get(cookie, `/hidden${query}`);
    const hiddenPage = async (cookie: string, query = '') => {
      const res = await getHidden(cookie, query);
      expect(res.status).toBe(200);
      return hiddenResponseSchema.parse(res.body);
    };

    it('answers 401 without a session', async () => {
      expectProblem(await getHidden(''), 401, 'UNAUTHENTICATED');
    });

    it("lists only the user's active hidden books, newest added first", async () => {
      const mine = await createSession();
      const other = await createSession();
      const older = await seed(mine.id, {
        title: 'older',
        authors: ['B', 'A'],
        coverUrl: 'c',
        hidden: true,
        addedAt: '2026-01-01T00:00:00Z',
      });
      const newer = await seed(mine.id, {
        title: 'newer',
        hidden: true,
        addedAt: '2026-02-01T00:00:00Z',
      });
      await seed(mine.id);
      await seed(mine.id, { hidden: true, archived: true });
      await seed(other.id, { hidden: true });

      const res = await getHidden(mine.cookie);
      const body = hiddenResponseSchema.parse(res.body);

      expect(res.headers['x-ratelimit-limit-writes']).toBeUndefined();
      expect(body.nextCursor).toBeNull();
      expect(body.items.map((item) => item.userBookId)).toEqual([newer.id, older.id]);
      expect(body.items[1]).toEqual({
        userBookId: older.id,
        workRef: older.workId,
        title: older.title,
        authors: ['B', 'A'],
        coverUrl: 'c',
      });
    });

    it('answers an empty list for a user with no hidden book', async () => {
      const { cookie, id } = await createSession();
      await seed(id);
      expect(await hiddenPage(cookie)).toEqual({ items: [], nextCursor: null });
    });

    it('drops a book once it is shown again', async () => {
      const { cookie, id } = await createSession();
      const book = await seed(id, { hidden: true });
      expect((await hiddenPage(cookie)).items).toHaveLength(1);
      await prisma.userBook.update({ where: { id: book.id }, data: { hiddenFromProfile: false } });
      expect((await hiddenPage(cookie)).items).toEqual([]);
    });

    it('pages without repeating or missing a book, also with equal dates', async () => {
      const { cookie, id } = await createSession();
      const ids: string[] = [];
      for (let i = 0; i < 5; i++) {
        const book = await seed(id, {
          hidden: true,
          addedAt: i < 3 ? '2026-03-01T00:00:00Z' : '2026-02-01T00:00:00Z',
        });
        ids.push(book.id);
      }

      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const page: Awaited<ReturnType<typeof hiddenPage>> = await hiddenPage(
          cookie,
          `?limit=2${cursor ? `&cursor=${cursor}` : ''}`,
        );
        seen.push(...page.items.map((item) => item.userBookId));
        cursor = page.nextCursor;
      } while (cursor);

      expect([...seen].sort()).toEqual([...ids].sort());
      expect(seen).toHaveLength(5);
    });

    it('answers 400 for a bad cursor or limit', async () => {
      const { cookie } = await createSession();
      expectProblem(await getHidden(cookie, '?cursor=nope'), 400, 'INVALID_CURSOR');
      expectProblem(await getHidden(cookie, '?limit=61'), 400, 'VALIDATION_ERROR');
    });
  });

  it('answers 401 without a session', async () => {
    expectProblem(await get(''), 401, 'UNAUTHENTICATED');
  });

  it('answers an empty library with zero counts', async () => {
    const { cookie } = await createSession();
    expect(await list(cookie)).toEqual({
      items: [],
      nextCursor: null,
      counts: { ALL: 0, READING: 0, READ: 0, WANT_TO_READ: 0, ABANDONED: 0 },
      total: 0,
      tags: [],
    });
  });

  it("never shows or counts another user's books or archived ones", async () => {
    const mine = await createSession();
    const other = await createSession();
    const book = await seed(mine.id, { status: 'READ' });
    await seed(mine.id, { status: 'READ', archived: true });
    await seed(other.id, { status: 'READ' });

    const body = await list(mine.cookie);

    expect(body.items.map((item) => item.userBookId)).toEqual([book.id]);
    expect(body.counts).toMatchObject({ ALL: 1, READ: 1 });
    expect(body.total).toBe(1);
  });

  it('filters by status without changing the counts or the total', async () => {
    const { cookie, id } = await createSession();
    const reading = await seed(id, { status: 'READING' });
    await seed(id, { status: 'READ' });
    await seed(id, { status: 'ABANDONED' });

    const body = await list(cookie, '?status=READING');

    expect(body.items.map((item) => item.userBookId)).toEqual([reading.id]);
    expect(body.counts).toEqual({ ALL: 3, READING: 1, READ: 1, WANT_TO_READ: 0, ABANDONED: 1 });
    expect(body.total).toBe(3);
  });

  it('sorts by date added, newest first, by default', async () => {
    const { cookie, id } = await createSession();
    const old = await seed(id, { addedAt: '2025-01-01T00:00:00Z' });
    const recent = await seed(id, { addedAt: '2026-01-01T00:00:00Z' });
    const middle = await seed(id, { addedAt: '2025-06-01T00:00:00Z' });

    expect(await idsOf(cookie)).toEqual([recent.id, middle.id, old.id]);
  });

  it('sorts by title, ignoring case and accents', async () => {
    const { cookie, id } = await createSession();
    const zama = await seed(id, { title: 'Zama' });
    const angel = await seed(id, { title: 'Ángel' });
    const beloved = await seed(id, { title: 'beloved' });
    const ada = await seed(id, { title: 'Ada' });

    expect(await idsOf(cookie, '?sort=title')).toEqual([ada.id, angel.id, beloved.id, zama.id]);
  });

  it('pages through every book once', async () => {
    const { cookie, id } = await createSession();
    const addedAt = '2026-01-01T00:00:00Z';
    const books = [];
    for (let i = 0; i < 5; i += 1) books.push(await seed(id, { addedAt }));

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const body: Awaited<ReturnType<typeof list>> = await list(
        cookie,
        `?limit=2${cursor ? `&cursor=${cursor}` : ''}`,
      );
      seen.push(...body.items.map((item) => item.userBookId));
      cursor = body.nextCursor;
      pages += 1;
    } while (cursor !== null);

    expect(pages).toBe(3);
    expect([...seen].sort()).toEqual(books.map((book) => book.id).sort());
  });

  it('gives no cursor when the last page is full', async () => {
    const { cookie, id } = await createSession();
    await seed(id);
    await seed(id);

    expect((await list(cookie, '?limit=2')).nextCursor).toBeNull();
  });

  it('rejects a bad cursor and bad parameters', async () => {
    const { cookie } = await createSession();
    expectProblem(await get(cookie, '?cursor=garbage'), 400, 'INVALID_CURSOR');
    for (const query of ['?status=PAUSED', '?sort=year', '?tags=x', '?limit=0', '?limit=61']) {
      expectProblem(await get(cookie, query), 400, 'VALIDATION_ERROR');
    }
  });

  it('describes a book from its saved rows, without calling the provider', async () => {
    const { cookie, id } = await createSession();
    const provider = app.get<CatalogProvider>(CATALOG_PROVIDER);
    const calls = [
      vi.spyOn(provider, 'getWork'),
      vi.spyOn(provider, 'listEditions'),
      vi.spyOn(provider, 'getAuthor'),
    ];
    const book = await seed(id, {
      title: 'Rayuela',
      authors: ['Julio Cortázar', 'Second Author'],
      status: 'READING',
      rating: 80,
      hidden: true,
      addedAt: '2026-03-04T05:06:07Z',
      coverUrl: 'https://covers.test/saved.jpg',
      otherCovers: ['https://covers.test/other.jpg'],
      pageCount: 300,
      readings: [
        { state: 'FINISHED', finishedOn: asDate('2024-05-05') },
        { state: 'FINISHED', finishedOn: asDate('2025-02-10') },
        { state: 'FINISHED' },
        { state: 'IN_PROGRESS', percentBp: 5000, currentPage: 150 },
      ],
    });

    const [item] = (await list(cookie)).items;

    expect(item).toEqual({
      userBookId: book.id,
      status: 'READING',
      readCount: 3,
      editionRef: book.editionId,
      workRef: book.workId,
      title: book.title,
      authors: ['Julio Cortázar', 'Second Author'],
      coverUrl: 'https://covers.test/saved.jpg',
      rating: 80,
      hiddenFromProfile: true,
      addedAt: '2026-03-04T05:06:07.000Z',
      finishedOn: '2025-02-10',
      progress: {
        percentBp: 5000,
        unit: 'PAGES',
        style: 'PAGES',
        currentPage: 150,
        pageCount: 300,
      },
      tags: [],
    });
    for (const call of calls) expect(call).not.toHaveBeenCalled();
  });

  it('never borrows the cover of another edition of the work', async () => {
    const { cookie, id } = await createSession();
    await seed(id, { otherCovers: ['https://covers.test/other.jpg'] });

    expect((await list(cookie)).items[0]?.coverUrl).toBeNull();
  });

  it("uses the book's progress style and shows progress only while reading", async () => {
    const { cookie, id } = await createSession();
    const open = { state: 'IN_PROGRESS' as const, percentBp: 2500, currentPage: 75 };
    const reading = await seed(id, {
      status: 'READING',
      progressStyle: 'PERCENT',
      pageCount: 300,
      readings: [open],
    });
    const abandoned = await seed(id, {
      status: 'ABANDONED',
      readings: [{ state: 'ABANDONED', percentBp: 2500 }],
    });

    const progress = new Map(
      (await list(cookie)).items.map((item) => [item.userBookId, item.progress]),
    );

    expect(progress.get(reading.id)).toMatchObject({ unit: 'PERCENT', style: 'PERCENT' });
    expect(progress.get(abandoned.id)).toBeNull();
  });

  it('runs the same number of database queries for one book or many', async () => {
    const queriesFor = async (books: number) => {
      const { cookie, id } = await createSession();
      for (let i = 0; i < books; i += 1) {
        const book = await seed(id, {
          status: 'READING',
          authors: [`Author ${i}`],
          readings: [{ state: 'IN_PROGRESS' }],
        });
        await prisma.tag.create({
          data: {
            id: uuidv7(),
            userId: id,
            name: `tag ${i}`,
            color: 'WINE',
            books: { create: { userBookId: book.id } },
          },
        });
      }
      // Every query of the Postgres driver, whatever sends it.
      const query = vi.spyOn(pg.Client.prototype, 'query');
      expect((await list(cookie)).items).toHaveLength(books);
      const count = query.mock.calls.length;
      query.mockRestore();
      return count;
    };

    const one = await queriesFor(1);

    expect(one).toBeGreaterThan(0);
    expect(await queriesFor(6)).toBe(one);
  });

  it('sorts by the last word of the first author, books without authors last', async () => {
    const { cookie, id } = await createSession();
    // "Zoe Adams" would be last by full name, and "Aaron Zapata" first.
    const rulfo = await seed(id, { authors: ['Juan Rulfo'] });
    const zapata = await seed(id, { authors: ['Aaron Zapata', 'Aaron Abad'] });
    const unknown = await seed(id);
    const adams = await seed(id, { authors: ['Zoe Adams'] });
    const angel = await seed(id, { authors: ['Ángel'] });
    // Same surname: the full name decides.
    const ana = await seed(id, { authors: ['Ana Rulfo'] });

    expect(await idsOf(cookie, '?sort=author')).toEqual(
      [adams, angel, ana, rulfo, zapata, unknown].map((book) => book.id),
    );
  });

  it('sorts by rating, highest first, unrated books last', async () => {
    const { cookie, id } = await createSession();
    const unrated = await seed(id);
    const zero = await seed(id, { rating: 0 });
    const high = await seed(id, { rating: 90 });

    expect(await idsOf(cookie, '?sort=rating')).toEqual([high.id, zero.id, unrated.id]);
  });

  it('sorts by progress of the books being read, the rest last', async () => {
    const { cookie, id } = await createSession();
    const at = (percentBp: number) => ({ state: 'IN_PROGRESS' as const, percentBp });
    const added = (month: string) => `2026-${month}-01T00:00:00Z`;
    const low = await seed(id, { status: 'READING', readings: [at(100)] });
    const high = await seed(id, { status: 'READING', readings: [at(9000)] });
    const stopped = await seed(id, {
      status: 'ABANDONED',
      addedAt: added('01'),
      readings: [{ state: 'ABANDONED', percentBp: 9999 }],
    });
    const wanted = await seed(id, { addedAt: added('02') });

    expect(await idsOf(cookie, '?sort=progress')).toEqual([high.id, low.id, wanted.id, stopped.id]);
  });

  it('sorts by the latest finish date, books without one last', async () => {
    const { cookie, id } = await createSession();
    const done = (day?: string) => ({
      state: 'FINISHED' as const,
      finishedOn: day ? asDate(day) : null,
    });
    const reread = await seed(id, {
      status: 'READ',
      readings: [done('2020-01-01'), done('2026-01-01')],
    });
    const once = await seed(id, { status: 'READ', readings: [done('2025-01-01')] });
    const undated = await seed(id, {
      status: 'READ',
      addedAt: '2020-01-01T00:00:00Z',
      readings: [done()],
    });
    const wanted = await seed(id, { addedAt: '2026-01-01T00:00:00Z' });

    expect(await idsOf(cookie, '?sort=finished')).toEqual([
      reread.id,
      once.id,
      wanted.id,
      undated.id,
    ]);
  });

  describe('tags', () => {
    const tag = async (userId: string, name: string, bookIds: string[] = []) => {
      const id = uuidv7();
      await prisma.tag.create({
        data: {
          id,
          userId,
          name,
          color: 'WINE',
          books: { create: bookIds.map((userBookId) => ({ userBookId })) },
        },
      });
      return { id, name, color: 'WINE' as const };
    };

    it('lists every tag of the user by name, and the tags of each book', async () => {
      const mine = await createSession();
      const other = await createSession();
      const book = await seed(mine.id);
      const zeta = await tag(mine.id, 'zeta', [book.id]);
      const alpha = await tag(mine.id, 'Alpha', [book.id]);
      const unused = await tag(mine.id, 'unused');
      await tag(other.id, 'private');

      const body = await list(mine.cookie);

      expect(body.tags).toEqual([alpha, unused, zeta]);
      expect(body.items[0]?.tags).toEqual([alpha, zeta]);
    });

    it('returns books with any of the tags, once each, and counts them', async () => {
      const { cookie, id } = await createSession();
      const both = await seed(id, { status: 'READ', addedAt: '2026-03-01T00:00:00Z' });
      const first = await seed(id, { status: 'READING', addedAt: '2026-02-01T00:00:00Z' });
      const second = await seed(id, { status: 'READ', addedAt: '2026-01-01T00:00:00Z' });
      await seed(id, { status: 'READ' });
      const a = await tag(id, 'a', [both.id, first.id]);
      const b = await tag(id, 'b', [both.id, second.id]);

      const body = await list(cookie, `?tags=${a.id},${b.id}&status=READ`);

      expect(body.items.map((item) => item.userBookId)).toEqual([both.id, second.id]);
      expect(body.counts).toEqual({ ALL: 3, READING: 1, READ: 2, WANT_TO_READ: 0, ABANDONED: 0 });
      expect(body.total).toBe(4);
    });

    it("matches nothing for an unknown tag or another user's tag", async () => {
      const mine = await createSession();
      const other = await createSession();
      await seed(mine.id);
      const theirs = await seed(other.id);
      const foreign = await tag(other.id, 'theirs', [theirs.id]);

      for (const tagId of [foreign.id, uuidv7()]) {
        const body = await list(mine.cookie, `?tags=${tagId}`);
        expect(body.items).toEqual([]);
        expect(body.counts.ALL).toBe(0);
        expect(body.total).toBe(1);
        expect(body.tags).toEqual([]);
      }
    });
  });
});
