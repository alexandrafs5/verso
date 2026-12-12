import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { manualBookCreatedSchema, problemSchema, signedUploadSchema } from '@verso/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { EMAIL_PROVIDER, type EmailProvider } from '../../infra/email/email.provider.js';
import { InMemoryEmailProvider } from '../../infra/email/in-memory-email.provider.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { FILE_STORAGE, type FileStorage } from '../../infra/storage/file-storage.js';
import { InMemoryFileStorage } from '../../infra/storage/in-memory-file-storage.js';
import { setupApp } from '../../setup-app.js';

process.env['BETTER_AUTH_SECRET'] ??= 'test-secret-test-secret-test-secret';
process.env['BETTER_AUTH_URL'] ??= 'http://localhost:3000';
process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';
process.env['AUTH_RATE_LIMIT_ENABLED'] = 'false';

const ORIGIN = 'http://localhost:3000';
const EMAIL_DOMAIN = '@v1-manual.local';
const PASSWORD = 'correct horse battery';
const TAG = `mb${Date.now().toString(36)}`;

let counter = 0;
const uniqueEmail = (): string => `user${Date.now()}-${counter++}${EMAIL_DOMAIN}`;
// ISBN-13 with a valid checksum, different per call so tests never collide.
const isbn13 = (n: number): string => {
  const first12 = `97800${String(n).padStart(7, '0')}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return `${first12}${(10 - (sum % 10)) % 10}`;
};
const ISBN_BASE = Math.floor(Math.random() * 9_000_000);

describe('Manual books (HTTP, real Postgres)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  const mailbox = new InMemoryEmailProvider();
  const storage = new InMemoryFileStorage();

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
    const signIn = await request(server)
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD });
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    return { cookie: cookieOf(signIn), id: user.id };
  };

  const get = (path: string, cookie: string) =>
    request(server).get(`/api/v1${path}`).set('Cookie', cookie);
  const post = (path: string, cookie: string, body: object) =>
    request(server).post(`/api/v1${path}`).set('Cookie', cookie).set('Origin', ORIGIN).send(body);

  const create = async (cookie: string, body: object) => {
    const res = await post('/books/manual', cookie, {
      title: `${TAG} Book`,
      authors: ['Ana'],
      ...body,
    });
    return res;
  };

  const cleanUsers = () => prisma.user.deleteMany({ where: { email: { endsWith: EMAIL_DOMAIN } } });

  const expectProblem = (res: request.Response, status: number, code: string) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(problemSchema.parse(res.body).code).toBe(code);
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
    const real = app.get<FileStorage>(FILE_STORAGE);
    real.createUploadUrl = (path, contentType) => storage.createUploadUrl(path, contentType);
    real.publicUrl = (path) => storage.publicUrl(path);
    await cleanUsers();
  });

  afterAll(async () => {
    await cleanUsers();
    await prisma.work.deleteMany({ where: { title: { startsWith: TAG } } });
    await prisma.author.deleteMany({ where: { name: { startsWith: TAG } } });
    await prisma.series.deleteMany({ where: { name: { startsWith: TAG } } });
    await app.close();
  });

  it('answers 401 without a session', async () => {
    for (const path of ['/books/manual', '/books/manual/cover-upload-url']) {
      const res = await request(server).post(`/api/v1${path}`).set('Origin', ORIGIN).send({});
      expect(res.status, path).toBe(401);
    }
  });

  it('creates a private pending work and edition owned by the caller', async () => {
    const { cookie, id } = await createSession();
    const res = await create(cookie, {
      title: `${TAG}  Spacey   Title `,
      authors: [`${TAG} Ana`, `${TAG} Luis`, `${TAG} ANA`, '  '.padEnd(3, ' ').trim() || 'x'],
      pageCount: 210,
      publisher: ' Small Press ',
      year: 2001,
      language: 'es',
      description: 'A synopsis.',
      genres: ['fantasy', 'mystery'],
    });
    expect(res.status).toBe(201);
    const { workRef, editionRef } = manualBookCreatedSchema.parse(res.body);

    const work = await prisma.work.findUniqueOrThrow({
      where: { id: workRef },
      include: {
        authors: { orderBy: { position: 'asc' }, include: { author: true } },
        genres: true,
        editions: true,
      },
    });
    expect(work).toMatchObject({
      title: `${TAG} Spacey Title`,
      source: 'MANUAL',
      catalogStatus: 'PRIVATE',
      reviewStatus: 'PENDING',
      createdById: id,
      firstPublishYear: 2001,
      description: 'A synopsis.',
    });
    expect(work.authors.map((a) => [a.position, a.author.name, a.author.olAuthorKey])).toEqual([
      [0, `${TAG} Ana`, null],
      [1, `${TAG} Luis`, null],
      [2, 'x', null],
    ]);
    expect(work.genres).toHaveLength(2);
    expect(work.editions).toHaveLength(1);
    expect(work.editions[0]).toMatchObject({
      id: editionRef,
      source: 'MANUAL',
      format: 'OTHER',
      createdById: id,
      pageCount: 210,
      publisher: 'Small Press',
      language: 'es',
      publishYear: 2001,
      coverUrl: null,
    });
  });

  it('stores a series name, its position, and none when absent', async () => {
    const { cookie } = await createSession();
    const withSeries = manualBookCreatedSchema.parse(
      (await create(cookie, { series: { name: `${TAG} Saga`, position: 2.5 } })).body,
    );
    const work = await prisma.work.findUniqueOrThrow({
      where: { id: withSeries.workRef },
      include: { series: true },
    });
    expect(work.series).toMatchObject({ name: `${TAG} Saga`, olSeriesKey: null });
    expect(Number(work.seriesPosition)).toBe(2.5);

    const without = manualBookCreatedSchema.parse((await create(cookie, {})).body);
    const plain = await prisma.work.findUniqueOrThrow({ where: { id: without.workRef } });
    expect(plain.seriesId).toBeNull();
    expect(plain.seriesPosition).toBeNull();
  });

  it('validates the body', async () => {
    const { cookie } = await createSession();
    expectProblem(
      await post('/books/manual', cookie, { authors: ['Ana'] }),
      400,
      'VALIDATION_ERROR',
    );
    expectProblem(
      await post('/books/manual', cookie, { title: 'T', authors: [] }),
      400,
      'VALIDATION_ERROR',
    );
    expectProblem(await create(cookie, { genres: ['made-up'] }), 400, 'VALIDATION_ERROR');
    expectProblem(await create(cookie, { pageCount: 0 }), 400, 'VALIDATION_ERROR');
    expectProblem(
      await create(cookie, { year: new Date().getUTCFullYear() + 2 }),
      400,
      'VALIDATION_ERROR',
    );
  });

  it('rejects an invalid ISBN and a taken ISBN without creating anything', async () => {
    const { cookie } = await createSession();
    expectProblem(await create(cookie, { isbn: '9780306406158' }), 400, 'INVALID_ISBN');

    const isbn = isbn13(ISBN_BASE);
    expect((await create(cookie, { isbn })).status).toBe(201);

    const before = await prisma.work.count({ where: { title: { startsWith: TAG } } });
    const authorsBefore = await prisma.author.count({ where: { name: { startsWith: TAG } } });
    const seriesBefore = await prisma.series.count({ where: { name: { startsWith: TAG } } });
    const taken = await create(cookie, {
      isbn,
      authors: [`${TAG} Nobody`],
      series: { name: `${TAG} Orphan` },
    });
    expectProblem(taken, 409, 'MANUAL_ISBN_TAKEN');
    expect(await prisma.work.count({ where: { title: { startsWith: TAG } } })).toBe(before);
    expect(await prisma.author.count({ where: { name: { startsWith: TAG } } })).toBe(authorsBefore);
    expect(await prisma.series.count({ where: { name: { startsWith: TAG } } })).toBe(seriesBefore);
  });

  it('issues a signed cover upload URL under the caller folder', async () => {
    const { cookie, id } = await createSession();
    const res = await post('/books/manual/cover-upload-url', cookie, {
      contentType: 'image/png',
      size: 1000,
    });
    expect(res.status).toBe(200);
    const signed = signedUploadSchema.parse(res.body);
    expect(signed.path).toMatch(new RegExp(`^covers/${id}/[A-Za-z0-9-]+\\.png$`));
  });

  it('validates the cover upload request and answers 503 when storage fails', async () => {
    const { cookie } = await createSession();
    expectProblem(
      await post('/books/manual/cover-upload-url', cookie, { contentType: 'image/gif', size: 10 }),
      400,
      'VALIDATION_ERROR',
    );
    expectProblem(
      await post('/books/manual/cover-upload-url', cookie, {
        contentType: 'image/png',
        size: 2 * 1024 * 1024 + 1,
      }),
      400,
      'VALIDATION_ERROR',
    );
    storage.failWith = new Error('down');
    try {
      expectProblem(
        await post('/books/manual/cover-upload-url', cookie, {
          contentType: 'image/png',
          size: 10,
        }),
        503,
        'STORAGE_UNAVAILABLE',
      );
    } finally {
      storage.failWith = null;
    }
  });

  it('stores the public URL of the caller cover and refuses foreign paths', async () => {
    const a = await createSession();
    const b = await createSession();
    const upload = signedUploadSchema.parse(
      (
        await post('/books/manual/cover-upload-url', a.cookie, {
          contentType: 'image/webp',
          size: 10,
        })
      ).body,
    );
    const ok = manualBookCreatedSchema.parse(
      (await create(a.cookie, { coverPath: upload.path })).body,
    );
    const edition = await prisma.edition.findUniqueOrThrow({ where: { id: ok.editionRef } });
    expect(edition.coverUrl).toBe(storage.publicUrl(upload.path));

    expectProblem(await create(b.cookie, { coverPath: upload.path }), 403, 'FORBIDDEN');
    expectProblem(
      await create(a.cookie, { coverPath: `covers/${a.id}/../${b.id}/x.png` }),
      403,
      'FORBIDDEN',
    );
    expectProblem(
      await create(a.cookie, { coverPath: `avatars/${a.id}/x.webp` }),
      403,
      'FORBIDDEN',
    );
  });

  it('keeps the work private to its creator', async () => {
    const owner = await createSession();
    const other = await createSession();
    const title = `${TAG} Secret ${Date.now()}`;
    const { workRef } = manualBookCreatedSchema.parse(
      (await create(owner.cookie, { title, series: { name: `${TAG} Hidden saga` } })).body,
    );
    const work = await prisma.work.findUniqueOrThrow({ where: { id: workRef } });

    expect((await get(`/works/${workRef}`, owner.cookie)).status).toBe(200);
    expectProblem(await get(`/works/${workRef}`, other.cookie), 404, 'CATALOG_NOT_FOUND');
    expectProblem(await get(`/works/${workRef}/editions`, other.cookie), 404, 'CATALOG_NOT_FOUND');

    for (const cookie of [owner.cookie, other.cookie]) {
      const search = await get(`/search/books?q=${encodeURIComponent(title)}`, cookie);
      expect(search.status).toBe(200);
      expect(JSON.stringify(search.body)).not.toContain(workRef);
    }

    const seriesRes = await get(`/series/${work.seriesId}`, other.cookie);
    expect(JSON.stringify(seriesRes.body)).not.toContain(title);

    const authorId = (await prisma.workAuthor.findFirstOrThrow({ where: { workId: workRef } }))
      .authorId;
    const authorRes = await get(`/authors/${authorId}`, other.cookie);
    expect(JSON.stringify(authorRes.body)).not.toContain(title);
  });

  it('lets only the creator add it to the library', async () => {
    const owner = await createSession();
    const other = await createSession();
    const { workRef, editionRef } = manualBookCreatedSchema.parse(
      (await create(owner.cookie, { pageCount: 100 })).body,
    );

    expectProblem(
      await post('/library', other.cookie, { workRef, status: 'WANT_TO_READ' }),
      404,
      'CATALOG_NOT_FOUND',
    );
    const added = await post('/library', owner.cookie, { workRef, status: 'WANT_TO_READ' });
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({ workRef, editionRef, status: 'WANT_TO_READ' });

    const mine = await get('/library', owner.cookie);
    expect(JSON.stringify(mine.body)).toContain(workRef);
    const theirs = await get('/library', other.cookie);
    expect(JSON.stringify(theirs.body)).not.toContain(workRef);
  });
});
