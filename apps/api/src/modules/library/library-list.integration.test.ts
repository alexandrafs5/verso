import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { libraryResponseSchema, problemSchema } from '@verso/shared';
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
import { LibraryListRepository } from './library-list.repository.js';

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
      progress: { percentBp: 5000, unit: 'PAGES', currentPage: 150, pageCount: 300 },
      tags: [],
    });
    for (const call of calls) expect(call).not.toHaveBeenCalled();
  });

  it('falls back to the oldest saved edition cover of the work, else null', async () => {
    const { cookie, id } = await createSession();
    const fallback = await seed(id, {
      otherCovers: [null, 'https://covers.test/oldest.jpg', 'https://covers.test/newer.jpg'],
    });
    const none = await seed(id);

    const covers = new Map(
      (await list(cookie)).items.map((item) => [item.userBookId, item.coverUrl]),
    );

    expect(covers.get(fallback.id)).toBe('https://covers.test/oldest.jpg');
    expect(covers.get(none.id)).toBeNull();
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

    expect(progress.get(reading.id)?.unit).toBe('PERCENT');
    expect(progress.get(abandoned.id)).toBeNull();
  });

  it('reads the books with the same number of queries for one or many', async () => {
    const { cookie, id } = await createSession();
    const repo = app.get(LibraryListRepository, { strict: false });
    const spies = [vi.spyOn(repo, 'pageIds'), vi.spyOn(repo, 'findByIds')];
    for (let i = 0; i < 3; i += 1) await seed(id);

    await list(cookie);

    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  });
});
