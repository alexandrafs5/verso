import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { favoritesResponseSchema, problemSchema } from '@verso/shared';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { EMAIL_PROVIDER, type EmailProvider } from '../../infra/email/email.provider.js';
import { InMemoryEmailProvider } from '../../infra/email/in-memory-email.provider.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { setupApp } from '../../setup-app.js';

process.env['BETTER_AUTH_SECRET'] ??= 'test-secret-test-secret-test-secret';
process.env['BETTER_AUTH_URL'] ??= 'http://localhost:3000';
process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';
process.env['AUTH_RATE_LIMIT_ENABLED'] = 'false';

const ORIGIN = 'http://localhost:3000';
const EMAIL_DOMAIN = '@favorites-test.local';
const PASSWORD = 'correct horse battery';
const TAG = `fv${Date.now().toString(36)}`;

let counter = 0;
const unique = (): string => `${TAG}_${counter++}`;

describe('favorites (HTTP, real Postgres)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  const mailbox = new InMemoryEmailProvider();

  const cookieOf = (res: request.Response): string =>
    ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
      .map((c) => c.split(';')[0])
      .join('; ');

  type Reader = { cookie: string; id: string };

  const reader = async (): Promise<Reader> => {
    const username = unique();
    const email = `${username}${EMAIL_DOMAIN}`;
    await request(server)
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD, name: 'Test Reader' });
    await vi.waitFor(() => expect(mailbox.lastTo(email)).toBeDefined());
    const link = new URL(
      /https?:\/\/\S+/.exec(mailbox.lastTo(email)?.text as string)?.[0] as string,
    );
    await request(server).get(link.pathname + link.search);
    const user = await prisma.user.update({
      where: { email },
      data: { username, onboardingCompletedAt: new Date() },
    });
    const signIn = await request(server)
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD });
    return { cookie: cookieOf(signIn), id: user.id };
  };

  /** A book in the owner's library, written straight to the database. */
  const book = async (
    owner: Reader,
    data: Partial<Omit<Prisma.UserBookUncheckedCreateInput, 'userId' | 'workId'>> = {},
  ): Promise<string> => {
    const workId = uuidv7();
    const editionId = uuidv7();
    await prisma.work.create({ data: { id: workId, title: `${unique()} work` } });
    await prisma.edition.create({ data: { id: editionId, workId, title: 'Edition' } });
    await prisma.userBook.create({
      data: {
        id: uuidv7(),
        userId: owner.id,
        workId,
        editionId,
        status: 'WANT_TO_READ',
        ...data,
      },
    });
    return workId;
  };

  const put = (viewer: Reader | null, body: unknown) => {
    const req = request(server).put('/api/v1/me/favorites').set('Origin', ORIGIN);
    return (viewer ? req.set('Cookie', viewer.cookie) : req).send(body as object);
  };

  const stored = async (owner: Reader): Promise<string[]> =>
    (
      await prisma.profileFavorite.findMany({
        where: { userId: owner.id },
        orderBy: { position: 'asc' },
      })
    ).map((row) => row.workId);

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
    await clean();
  });

  afterAll(async () => {
    await clean();
    await app.close();
  });

  it('401s without a session', async () => {
    expectProblem(await put(null, { workRefs: [] }), 401, 'UNAUTHENTICATED');
  });

  it('stores up to four works in the given order', async () => {
    const me = await reader();
    const works = [await book(me), await book(me), await book(me), await book(me)];
    const order = [works[2]!, works[0]!, works[3]!, works[1]!];

    const res = await put(me, { workRefs: order }).expect(200);

    expect(favoritesResponseSchema.parse(res.body).favorites.map((b) => b.workRef)).toEqual(order);
    expect(await stored(me)).toEqual(order);
  });

  it('replaces the previous list and clears it with an empty one', async () => {
    const me = await reader();
    const [a, b, c] = [await book(me), await book(me), await book(me)] as [string, string, string];
    await put(me, { workRefs: [a, b] }).expect(200);

    await put(me, { workRefs: [c, a] }).expect(200);
    expect(await stored(me)).toEqual([c, a]);

    const res = await put(me, { workRefs: [] }).expect(200);
    expect(res.body).toEqual({ favorites: [] });
    expect(await stored(me)).toEqual([]);
  });

  it('refuses a work that is not in the library and changes nothing', async () => {
    const me = await reader();
    const other = await reader();
    const mine = await book(me);
    await put(me, { workRefs: [mine] }).expect(200);
    const foreign = await book(other);
    const unknown = uuidv7();

    for (const workRefs of [[foreign], [mine, foreign], [unknown]]) {
      expectProblem(await put(me, { workRefs }), 422, 'FAVORITE_NOT_IN_LIBRARY');
    }
    expect(await stored(me)).toEqual([mine]);
  });

  it('refuses an archived book and a book hidden from the profile', async () => {
    const me = await reader();
    const archived = await book(me, { archivedAt: new Date() });
    const hidden = await book(me, { hiddenFromProfile: true });

    expectProblem(await put(me, { workRefs: [archived] }), 422, 'FAVORITE_NOT_IN_LIBRARY');
    expectProblem(await put(me, { workRefs: [hidden] }), 422, 'FAVORITE_NOT_IN_LIBRARY');
    expect(await stored(me)).toEqual([]);
  });

  it('400s for a repeated work, five works, a catalog ref and a missing body', async () => {
    const me = await reader();
    const a = await book(me);
    const five = await Promise.all([1, 2, 3, 4, 5].map(() => book(me)));

    expectProblem(await put(me, { workRefs: [a, a] }), 400, 'VALIDATION_ERROR');
    expectProblem(await put(me, { workRefs: five }), 400, 'VALIDATION_ERROR');
    expectProblem(await put(me, { workRefs: ['ol:OL1W'] }), 400, 'VALIDATION_ERROR');
    expectProblem(await put(me, {}), 400, 'VALIDATION_ERROR');
  });

  it('two parallel writes leave one valid list', async () => {
    const me = await reader();
    const [a, b, c] = [await book(me), await book(me), await book(me)] as [string, string, string];

    const results = await Promise.all([
      put(me, { workRefs: [a, b] }),
      put(me, { workRefs: [c, b, a] }),
    ]);

    expect(results.map((res) => res.status)).toEqual([200, 200]);
    const list = await stored(me);
    expect([
      [a, b],
      [c, b, a],
    ]).toContainEqual(list);
  });
});
