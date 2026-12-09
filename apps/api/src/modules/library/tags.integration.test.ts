import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { problemSchema, tagListResponseSchema, tagSchema } from '@verso/shared';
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
const EMAIL_DOMAIN = '@tags-test.local';
const PASSWORD = 'correct horse battery';
const PREFIX = `tg${Date.now().toString(36)}`;

let counter = 0;
const uniqueEmail = (): string => `user${Date.now()}-${counter++}${EMAIL_DOMAIN}`;

describe('tags (HTTP, real Postgres)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  const mailbox = new InMemoryEmailProvider();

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

  const send = (method: 'post' | 'patch' | 'put' | 'delete', path: string, cookie: string) =>
    request(server)[method](`/api/v1${path}`).set('Cookie', cookie).set('Origin', ORIGIN);

  const createTag = (cookie: string, body: object) => send('post', '/tags', cookie).send(body);

  const makeTag = async (cookie: string, name: string, color = 'WINE') => {
    const res = await createTag(cookie, { name, color });
    expect(res.status).toBe(201);
    return tagSchema.parse(res.body);
  };

  const listTags = async (cookie: string) => {
    const res = await request(server).get('/api/v1/tags').set('Cookie', cookie);
    expect(res.status).toBe(200);
    return tagListResponseSchema.parse(res.body).items;
  };

  /** One library book of the user, straight to the database. */
  const seedBook = async (userId: string, options: { archived?: boolean } = {}) => {
    const workId = uuidv7();
    const editionId = uuidv7();
    const title = `${PREFIX} book ${counter++}`;
    await prisma.work.create({ data: { id: workId, title } });
    await prisma.edition.create({ data: { id: editionId, workId, title } });
    const id = uuidv7();
    await prisma.userBook.create({
      data: {
        id,
        userId,
        workId,
        editionId,
        status: 'WANT_TO_READ',
        archivedAt: options.archived ? new Date() : null,
      },
    });
    return id;
  };

  const link = (userBookId: string, tagId: string) =>
    prisma.userBookTag.create({ data: { userBookId, tagId } });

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
  });

  afterAll(async () => {
    // Users first: their cascade removes the library rows that block deleting works.
    await prisma.user.deleteMany({ where: { email: { endsWith: EMAIL_DOMAIN } } });
    await prisma.work.deleteMany({ where: { title: { startsWith: PREFIX } } });
    await app.close();
  });

  describe('GET /v1/tags', () => {
    it('answers 401 without a session', async () => {
      expectProblem(await request(server).get('/api/v1/tags'), 401, 'UNAUTHENTICATED');
    });

    it("returns the session user's tags by name, with the books that carry each", async () => {
      const mine = await createSession();
      const other = await createSession();
      const zeta = await makeTag(mine.cookie, 'zeta', 'NAVY');
      const alpha = await makeTag(mine.cookie, 'Alpha', 'SAND');
      await makeTag(other.cookie, 'Theirs');
      await link(await seedBook(mine.id), zeta.id);
      await link(await seedBook(mine.id, { archived: true }), zeta.id);

      expect(await listTags(mine.cookie)).toEqual([alpha, { ...zeta, bookCount: 2 }]);
    });
  });

  describe('POST /v1/tags', () => {
    it('answers 401 without a session and 403 without the origin', async () => {
      const { cookie } = await createSession();
      const body = { name: 'Favorites', color: 'WINE' };
      expectProblem(await createTag('', body), 401, 'UNAUTHENTICATED');
      expectProblem(
        await request(server).post('/api/v1/tags').set('Cookie', cookie).send(body),
        403,
        'ORIGIN_NOT_ALLOWED',
      );
      expect(await listTags(cookie)).toEqual([]);
    });

    it('stores a cleaned name and counts as a write', async () => {
      const { cookie } = await createSession();
      const res = await createTag(cookie, { name: '  Latin   America ', color: 'FOREST' });
      expect(res.status).toBe(201);
      expect(res.headers['x-ratelimit-limit-writes']).toBe('120');
      expect(tagSchema.parse(res.body)).toMatchObject({
        name: 'Latin America',
        color: 'FOREST',
        bookCount: 0,
      });
    });

    it.each([
      { name: ' ', color: 'WINE' },
      { name: 'a'.repeat(31), color: 'WINE' },
      { name: 'Favorites', color: 'PINK' },
    ])('answers 400 for %j', async (body) => {
      const { cookie } = await createSession();
      expectProblem(await createTag(cookie, body), 400, 'VALIDATION_ERROR');
    });

    it('rejects a name the user has, ignoring case, but not one of another user', async () => {
      const mine = await createSession();
      const other = await createSession();
      await makeTag(mine.cookie, 'Favorites');
      expectProblem(
        await createTag(mine.cookie, { name: 'favorites', color: 'NAVY' }),
        409,
        'TAG_NAME_TAKEN',
      );
      await makeTag(other.cookie, 'Favorites');
    });

    it('stops at 50 tags, also when two creates run at once', async () => {
      const { cookie, id } = await createSession();
      await prisma.tag.createMany({
        data: Array.from({ length: 49 }, (_, index) => ({
          id: uuidv7(),
          userId: id,
          name: `tag ${index}`,
          color: 'WINE' as const,
        })),
      });

      const both = await Promise.all([
        createTag(cookie, { name: 'one', color: 'WINE' }),
        createTag(cookie, { name: 'two', color: 'WINE' }),
      ]);

      expect(both.map((res) => res.status).sort()).toEqual([201, 409]);
      expectProblem(
        both.find((res) => res.status === 409)!,
        409,
        'TAG_LIMIT_REACHED',
      );
      expect(await listTags(cookie)).toHaveLength(50);
    });
  });
});
