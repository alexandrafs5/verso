import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  bookTagsResponseSchema,
  problemSchema,
  tagListResponseSchema,
  tagSchema,
} from '@verso/shared';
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

  describe('PATCH and DELETE /v1/tags/{id}', () => {
    const patch = (cookie: string, id: string, body: object) =>
      send('patch', `/tags/${id}`, cookie).send(body);
    const remove = (cookie: string, id: string) => send('delete', `/tags/${id}`, cookie);

    it('answers 401 without a session and 403 without the origin', async () => {
      const { cookie } = await createSession();
      const tag = await makeTag(cookie, 'Favorites');
      expectProblem(await patch('', tag.id, { name: 'x' }), 401, 'UNAUTHENTICATED');
      expectProblem(await remove('', tag.id), 401, 'UNAUTHENTICATED');
      const path = `/api/v1/tags/${tag.id}`;
      expectProblem(
        await request(server).patch(path).set('Cookie', cookie).send({ name: 'x' }),
        403,
        'ORIGIN_NOT_ALLOWED',
      );
      expectProblem(
        await request(server).delete(path).set('Cookie', cookie),
        403,
        'ORIGIN_NOT_ALLOWED',
      );
      expect(await listTags(cookie)).toEqual([tag]);
    });

    it('renames and recolors, also a change of case alone', async () => {
      const { cookie } = await createSession();
      const tag = await makeTag(cookie, 'favorites');

      const renamed = await patch(cookie, tag.id, { name: ' Favorites ' });
      expect(renamed.status).toBe(200);
      expect(renamed.headers['x-ratelimit-limit-writes']).toBe('120');
      expect(tagSchema.parse(renamed.body)).toEqual({ ...tag, name: 'Favorites' });

      const recolored = await patch(cookie, tag.id, { color: 'SLATE' });
      expect(tagSchema.parse(recolored.body)).toEqual({
        ...tag,
        name: 'Favorites',
        color: 'SLATE',
      });
    });

    it('rejects a taken name, an empty change and a malformed id', async () => {
      const { cookie } = await createSession();
      await makeTag(cookie, 'Favorites');
      const tag = await makeTag(cookie, 'Poetry');
      expectProblem(await patch(cookie, tag.id, { name: 'FAVORITES' }), 409, 'TAG_NAME_TAKEN');
      expectProblem(await patch(cookie, tag.id, {}), 400, 'VALIDATION_ERROR');
      expectProblem(await patch(cookie, 'nope', { name: 'x' }), 400, 'VALIDATION_ERROR');
      expectProblem(await remove(cookie, 'nope'), 400, 'VALIDATION_ERROR');
    });

    it("answers 404 for another user's tag or an unknown id and changes nothing", async () => {
      const mine = await createSession();
      const other = await createSession();
      const theirs = await makeTag(other.cookie, 'Theirs');
      for (const id of [theirs.id, uuidv7()]) {
        expectProblem(await patch(mine.cookie, id, { name: 'Mine' }), 404, 'NOT_FOUND');
        expectProblem(await remove(mine.cookie, id), 404, 'NOT_FOUND');
      }
      expect(await listTags(other.cookie)).toEqual([theirs]);
    });

    it('deletes the tag and its links and keeps the books', async () => {
      const { cookie, id } = await createSession();
      const tag = await makeTag(cookie, 'Favorites');
      const book = await seedBook(id);
      await link(book, tag.id);

      const res = await remove(cookie, tag.id);

      expect(res.status).toBe(204);
      expect(res.headers['x-ratelimit-limit-writes']).toBe('120');
      expect(await listTags(cookie)).toEqual([]);
      expect(await prisma.userBookTag.count({ where: { userBookId: book } })).toBe(0);
      expect(await prisma.userBook.count({ where: { id: book } })).toBe(1);
    });
  });

  describe('PUT /v1/library/{id}/tags', () => {
    const put = (cookie: string, userBookId: string, tagIds: unknown) =>
      send('put', `/library/${userBookId}/tags`, cookie).send({ tagIds });

    const linksOf = async (userBookId: string) =>
      (await prisma.userBookTag.findMany({ where: { userBookId } })).map((row) => row.tagId).sort();

    /** A user with one book and two tags. */
    const setup = async () => {
      const session = await createSession();
      const book = await seedBook(session.id);
      const poetry = await makeTag(session.cookie, 'poetry', 'NAVY');
      const classics = await makeTag(session.cookie, 'Classics', 'SAND');
      return { ...session, book, poetry, classics };
    };

    const chip = ({ id, name, color }: { id: string; name: string; color: string }) => ({
      id,
      name,
      color,
    });

    it('answers 401 without a session and 403 without the origin', async () => {
      const { cookie, book, poetry } = await setup();
      expectProblem(await put('', book, [poetry.id]), 401, 'UNAUTHENTICATED');
      expectProblem(
        await request(server)
          .put(`/api/v1/library/${book}/tags`)
          .set('Cookie', cookie)
          .send({ tagIds: [poetry.id] }),
        403,
        'ORIGIN_NOT_ALLOWED',
      );
      expect(await linksOf(book)).toEqual([]);
    });

    it('makes the book carry exactly the sent set, and returns it by name', async () => {
      const { cookie, book, poetry, classics } = await setup();

      const both = await put(cookie, book, [poetry.id, classics.id, poetry.id]);
      expect(both.status).toBe(200);
      expect(both.headers['x-ratelimit-limit-writes']).toBe('120');
      expect(bookTagsResponseSchema.parse(both.body)).toEqual({
        userBookId: book,
        tags: [chip(classics), chip(poetry)],
      });

      const again = await put(cookie, book, [classics.id, poetry.id]);
      expect(again.body).toEqual(both.body);

      await put(cookie, book, [poetry.id]);
      expect(await linksOf(book)).toEqual([poetry.id]);

      const none = await put(cookie, book, []);
      expect(none.status).toBe(200);
      expect(await linksOf(book)).toEqual([]);
    });

    it("answers 422 for another user's tag or an unknown one and writes nothing", async () => {
      const { cookie, book, poetry } = await setup();
      const other = await createSession();
      const theirs = await makeTag(other.cookie, 'Theirs');
      await put(cookie, book, [poetry.id]);
      for (const id of [theirs.id, uuidv7()]) {
        expectProblem(await put(cookie, book, [id]), 422, 'TAG_NOT_FOUND');
      }
      expect(await linksOf(book)).toEqual([poetry.id]);
    });

    it("answers 404 for another user's, an archived or an unknown book", async () => {
      const { cookie, id, poetry } = await setup();
      const other = await createSession();
      const theirs = await seedBook(other.id);
      const archived = await seedBook(id, { archived: true });
      for (const book of [theirs, archived, uuidv7()]) {
        expectProblem(await put(cookie, book, [poetry.id]), 404, 'NOT_FOUND');
        expect(await linksOf(book)).toEqual([]);
      }
    });

    it('answers 400 for a malformed id, a bad body or more than 50 ids', async () => {
      const { cookie, book, poetry } = await setup();
      expectProblem(await put(cookie, 'nope', []), 400, 'VALIDATION_ERROR');
      expectProblem(await put(cookie, book, 'nope'), 400, 'VALIDATION_ERROR');
      expectProblem(
        await put(
          cookie,
          book,
          Array.from({ length: 51 }, () => poetry.id),
        ),
        400,
        'VALIDATION_ERROR',
      );
    });

    it('keeps one of the two sets when two requests overlap', async () => {
      const { cookie, book, poetry, classics } = await setup();

      const both = await Promise.all([
        put(cookie, book, [poetry.id]),
        put(cookie, book, [classics.id]),
      ]);

      expect(both.map((res) => res.status)).toEqual([200, 200]);
      const links = await linksOf(book);
      expect(links).toHaveLength(1);
      expect([poetry.id, classics.id]).toContain(links[0]);
    });

    it('never fails with a server error while a tag is being deleted', async () => {
      const { cookie, book, poetry } = await setup();

      const [saved, deleted] = await Promise.all([
        put(cookie, book, [poetry.id]),
        send('delete', `/tags/${poetry.id}`, cookie),
      ]);

      expect([200, 422]).toContain(saved.status);
      expect(deleted.status).toBe(204);
      expect(await linksOf(book)).toEqual([]);
    });
  });
});
