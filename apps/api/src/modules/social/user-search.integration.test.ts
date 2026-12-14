import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { problemSchema, userSearchResponseSchema } from '@verso/shared';
import request from 'supertest';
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
const EMAIL_DOMAIN = '@user-search-test.local';
const PASSWORD = 'correct horse battery';
const TAG = `us${Date.now().toString(36)}`;

let counter = 0;
const unique = (): string => `${TAG}_${counter++}`;

describe('GET /v1/search/users (HTTP, real Postgres)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  const mailbox = new InMemoryEmailProvider();

  const cookieOf = (res: request.Response): string =>
    ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
      .map((c) => c.split(';')[0])
      .join('; ');

  type Reader = { cookie: string; id: string; username: string };

  const reader = async (data: Prisma.UserUpdateInput = {}): Promise<Reader> => {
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
      data: { username, onboardingCompletedAt: new Date(), ...data },
    });
    const signIn = await request(server)
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD });
    return { cookie: cookieOf(signIn), id: user.id, username };
  };

  const expectProblem = (res: request.Response, status: number, code: string) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(problemSchema.parse(res.body).code).toBe(code);
  };

  const clean = async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: EMAIL_DOMAIN } } });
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

  const get = (path: string, viewer: { cookie: string } | null) => {
    const req = request(server).get(`/api/${path}`).set('Origin', ORIGIN);
    return viewer ? req.set('Cookie', viewer.cookie) : req;
  };

  const search = async (q: string, viewer: Reader, extra = '') => {
    const res = await get(`v1/search/users?q=${encodeURIComponent(q)}${extra}`, viewer);
    expect(res.status).toBe(200);
    return userSearchResponseSchema.parse(res.body);
  };

  const names = (res: { items: { username: string }[] }) => res.items.map((i) => i.username);

  it('401s without a session', async () => {
    expectProblem(await get('v1/search/users?q=abc', null), 401, 'UNAUTHENTICATED');
  });

  it('matches the username and the name by prefix, and a later word of the name, ignoring case', async () => {
    const me = await reader();
    const byUser = await reader({ name: 'Plain Name' });
    const byName = await reader({ name: `${TAG}Zeta Quill` });
    const byWord = await reader({ name: `Anna ${TAG}Zeta` });
    const unrelated = await reader({ name: `In${TAG}Zeta middle` });

    const user = await search(byUser.username.toUpperCase(), me);
    expect(names(user)).toEqual([byUser.username]);

    const found = await search(`${TAG}zeta`, me);
    expect(new Set(names(found))).toEqual(new Set([byName.username, byWord.username]));
    expect(names(found)).not.toContain(unrelated.username);
    expect(found.total).toBe(2);
  });

  it('ignores a leading @ and takes % and _ as plain characters', async () => {
    const me = await reader();
    const target = await reader();
    expect(names(await search(`@${target.username}`, me))).toEqual([target.username]);
    const wild = await search('%%', me);
    expect(wild.items).toEqual([]);
    expect((await search(`${TAG}_`, me)).total).toBeGreaterThanOrEqual(1);
    // "_" is a literal: the prefix below would match anything if it were a wildcard.
    expect((await search(`${TAG.slice(0, -1)}_`, me)).items).toEqual([]);
  });

  it('leaves out the caller, accounts without a username and accounts still onboarding', async () => {
    const tagName = `${TAG}Hidden`;
    const me = await reader({ name: `${tagName} me` });
    const visible = await reader({ name: `${tagName} visible` });
    await reader({ name: `${tagName} onboarding`, onboardingCompletedAt: null });
    const noUsername = await reader({ name: `${tagName} nameless` });
    await prisma.user.update({ where: { id: noUsername.id }, data: { username: null } });
    const res = await search(tagName, me);
    expect(names(res)).toEqual([visible.username]);
    expect(res.total).toBe(1);
  });

  it('shows a private profile with the flag and nothing else of it', async () => {
    const me = await reader();
    const priv = await reader({ profileVisibility: 'PRIVATE', bio: 'secret bio' });
    const res = await get(`v1/search/users?q=${priv.username}`, me);
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(Object.keys(res.body.items[0]).sort()).toEqual([
      'id',
      'image',
      'name',
      'profileVisibility',
      'username',
    ]);
    expect(res.body.items[0].profileVisibility).toBe('PRIVATE');
  });

  it('ranks exact username, then username prefix, then name match', async () => {
    const me = await reader();
    const q = `${TAG}rk`;
    const nameMatch = await reader({ name: `${q} person` });
    const prefix = await prisma.user.update({
      where: { id: (await reader()).id },
      data: { username: `${q}_longer` },
    });
    const exact = await prisma.user.update({
      where: { id: (await reader()).id },
      data: { username: q },
    });
    expect(names(await search(q, me))).toEqual([
      exact.username,
      prefix.username,
      nameMatch.username,
    ]);
  });

  it('pages without repeats and reports the total on every page', async () => {
    const me = await reader();
    const q = `${TAG}pg`;
    for (let n = 0; n < 5; n++) {
      await prisma.user.update({
        where: { id: (await reader()).id },
        data: { username: `${q}${n}` },
      });
    }
    const first = await search(q, me, '&limit=2');
    expect(first.items).toHaveLength(2);
    expect(first.total).toBe(5);
    expect(first.nextCursor).not.toBeNull();
    const second = await search(q, me, `&limit=2&cursor=${first.nextCursor}`);
    const third = await search(q, me, `&limit=2&cursor=${second.nextCursor}`);
    expect(third.nextCursor).toBeNull();
    expect(third.total).toBe(5);
    const all = [...names(first), ...names(second), ...names(third)];
    expect(all).toEqual([0, 1, 2, 3, 4].map((n) => `${q}${n}`));
  });

  it('400s for a short query, a bad limit and a malformed cursor', async () => {
    const me = await reader();
    for (const path of ['v1/search/users', 'v1/search/users?q=a', 'v1/search/users?q=%40a']) {
      expectProblem(await get(path, me), 400, 'VALIDATION_ERROR');
    }
    expectProblem(await get('v1/search/users?q=abc&limit=0', me), 400, 'VALIDATION_ERROR');
    expectProblem(await get('v1/search/users?q=abc&cursor=garbage', me), 400, 'INVALID_CURSOR');
  });

  it('counts against the search rate limit bucket', async () => {
    const me = await reader();
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) {
      statuses.push((await get('v1/search/users?q=zzzzzz', me)).status);
    }
    expect(statuses.slice(0, 60).every((s) => s === 200)).toBe(true);
    expectProblem(await get('v1/search/users?q=zzzzzz', me), 429, 'RATE_LIMITED');
  });
});
