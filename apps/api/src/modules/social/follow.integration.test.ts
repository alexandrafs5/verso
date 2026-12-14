import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { followResponseSchema, problemSchema, profileHeaderSchema } from '@verso/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { EMAIL_PROVIDER, type EmailProvider } from '../../infra/email/email.provider.js';
import { InMemoryEmailProvider } from '../../infra/email/in-memory-email.provider.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { setupApp } from '../../setup-app.js';
import {
  FOLLOW_CREATED,
  FOLLOW_REQUESTED,
  FOLLOW_REQUEST_CANCELLED,
  type FollowRequestCancelled,
  type FollowCreated,
  type FollowRequested,
} from '../../common/events/follow-events.js';

process.env['BETTER_AUTH_SECRET'] ??= 'test-secret-test-secret-test-secret';
process.env['BETTER_AUTH_URL'] ??= 'http://localhost:3000';
process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';
process.env['AUTH_RATE_LIMIT_ENABLED'] = 'false';

const ORIGIN = 'http://localhost:3000';
const EMAIL_DOMAIN = '@follow-routes-test.local';
const PASSWORD = 'correct horse battery';
const TAG = `fr${Date.now().toString(36)}`;

let counter = 0;
const unique = (): string => `${TAG}_${counter++}`;

describe('follow routes (HTTP, real Postgres)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  const mailbox = new InMemoryEmailProvider();
  const created: FollowCreated[] = [];
  const requested: FollowRequested[] = [];
  const cancelled: FollowRequestCancelled[] = [];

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

  const call = (method: 'post' | 'delete', username: string, viewer: { cookie: string } | null) => {
    const req = request(server)[method](`/api/v1/users/${username}/follow`).set('Origin', ORIGIN);
    return viewer ? req.set('Cookie', viewer.cookie) : req;
  };

  const rows = async (a: Reader, b: Reader) => ({
    follows: await prisma.follow.count({ where: { followerId: a.id, followingId: b.id } }),
    requests: await prisma.followRequest.count({ where: { requesterId: a.id, targetId: b.id } }),
  });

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
    const events = app.get(EventEmitter2);
    events.on(FOLLOW_CREATED, (payload: FollowCreated) => created.push(payload));
    events.on(FOLLOW_REQUESTED, (payload: FollowRequested) => requested.push(payload));
    events.on(FOLLOW_REQUEST_CANCELLED, (payload: FollowRequestCancelled) =>
      cancelled.push(payload),
    );
    await clean();
  });

  afterAll(async () => {
    await clean();
    await app.close();
  });

  it('401s without a session, for both verbs', async () => {
    const owner = await reader();
    expectProblem(await call('post', owner.username, null), 401, 'UNAUTHENTICATED');
    expectProblem(await call('delete', owner.username, null), 401, 'UNAUTHENTICATED');
  });

  it('404s for an unknown username and for an account still onboarding', async () => {
    const me = await reader();
    const unfinished = await reader({ onboardingCompletedAt: null });
    for (const username of [`${TAG}_nobody`, unfinished.username]) {
      expectProblem(await call('post', username, me), 404, 'NOT_FOUND');
      expectProblem(await call('delete', username, me), 404, 'NOT_FOUND');
    }
  });

  it('400s when following yourself, for both verbs', async () => {
    const me = await reader();
    expectProblem(await call('post', me.username, me), 400, 'CANNOT_FOLLOW_SELF');
    expectProblem(await call('delete', me.username, me), 400, 'CANNOT_FOLLOW_SELF');
  });

  it('follows a public profile and shows the new relationship and count', async () => {
    const me = await reader();
    const owner = await reader();

    const res = await call('post', owner.username, me).expect(200);

    expect(followResponseSchema.parse(res.body)).toEqual({ relationship: 'FOLLOWING' });
    expect(await rows(me, owner)).toEqual({ follows: 1, requests: 0 });
    const header = await request(server)
      .get(`/api/v1/users/${owner.username}`)
      .set('Cookie', me.cookie)
      .expect(200);
    expect(profileHeaderSchema.parse(header.body)).toMatchObject({
      relationship: 'FOLLOWING',
      followerCount: 1,
    });
  });

  it('asks to follow a private profile and gives no access yet', async () => {
    const me = await reader();
    const owner = await reader({ profileVisibility: 'PRIVATE' });

    const res = await call('post', owner.username, me).expect(200);

    expect(res.body).toEqual({ relationship: 'REQUESTED' });
    expect(await rows(me, owner)).toEqual({ follows: 0, requests: 1 });
    await request(server)
      .get(`/api/v1/users/${owner.username}/library`)
      .set('Cookie', me.cookie)
      .expect(403);
  });

  it('answers a repeated follow with the current state and emits no second event', async () => {
    const me = await reader();
    const open = await reader();
    const closed = await reader({ profileVisibility: 'PRIVATE' });
    await call('post', open.username, me).expect(200);
    await call('post', closed.username, me).expect(200);
    const before = { created: created.length, requested: requested.length };

    expect((await call('post', open.username, me).expect(200)).body).toEqual({
      relationship: 'FOLLOWING',
    });
    expect((await call('post', closed.username, me).expect(200)).body).toEqual({
      relationship: 'REQUESTED',
    });

    expect(await rows(me, open)).toEqual({ follows: 1, requests: 0 });
    expect(await rows(me, closed)).toEqual({ follows: 0, requests: 1 });
    expect({ created: created.length, requested: requested.length }).toEqual(before);
  });

  it('emits follow.created and follow.requested once, with the ids', async () => {
    const me = await reader();
    const open = await reader();
    const closed = await reader({ profileVisibility: 'PRIVATE' });

    await call('post', open.username, me).expect(200);
    await call('post', closed.username, me).expect(200);

    expect(created.filter((e) => e.followerId === me.id)).toEqual([
      { followerId: me.id, followingId: open.id },
    ]);
    const asked = await prisma.followRequest.findFirstOrThrow({
      where: { requesterId: me.id, targetId: closed.id },
    });
    expect(requested.filter((e) => e.requesterId === me.id)).toEqual([
      { requesterId: me.id, targetId: closed.id, requestId: asked.id },
    ]);
  });

  it('emits follow.request-cancelled only when a pending request went', async () => {
    const me = await reader();
    const open = await reader();
    const closed = await reader({ profileVisibility: 'PRIVATE' });
    await call('post', open.username, me);
    await call('post', closed.username, me);

    await call('delete', open.username, me).expect(200);
    await call('delete', closed.username, me).expect(200);
    await call('delete', closed.username, me).expect(200);

    expect(cancelled.filter((e) => e.requesterId === me.id)).toEqual([
      { requesterId: me.id, targetId: closed.id },
    ]);
  });

  it('unfollows and cancels a request, and the same call again is still 200', async () => {
    const me = await reader();
    const open = await reader();
    const closed = await reader({ profileVisibility: 'PRIVATE' });
    await call('post', open.username, me);
    await call('post', closed.username, me);

    for (const owner of [open, closed]) {
      expect((await call('delete', owner.username, me).expect(200)).body).toEqual({
        relationship: 'NONE',
      });
      expect(await rows(me, owner)).toEqual({ follows: 0, requests: 0 });
      await call('delete', owner.username, me).expect(200);
    }
  });

  it('touches only the caller own rows', async () => {
    const me = await reader();
    const other = await reader();
    const owner = await reader();
    await call('post', owner.username, other);

    await call('delete', owner.username, me).expect(200);

    expect(await rows(other, owner)).toEqual({ follows: 1, requests: 0 });
  });

  it('turns two parallel follows into one row and one event', async () => {
    const me = await reader();
    const open = await reader();
    const closed = await reader({ profileVisibility: 'PRIVATE' });

    const results = await Promise.all([
      call('post', open.username, me),
      call('post', open.username, me),
      call('post', closed.username, me),
      call('post', closed.username, me),
    ]);

    expect(results.map((res) => res.status)).toEqual([200, 200, 200, 200]);
    expect(await rows(me, open)).toEqual({ follows: 1, requests: 0 });
    expect(await rows(me, closed)).toEqual({ follows: 0, requests: 1 });
    expect(created.filter((e) => e.followerId === me.id)).toHaveLength(1);
    expect(requested.filter((e) => e.requesterId === me.id)).toHaveLength(1);
  });

  it('does not accept a user id from the client', async () => {
    const me = await reader();
    const owner = await reader();
    const res = await request(server)
      .post(`/api/v1/users/${owner.id}/follow`)
      .set('Origin', ORIGIN)
      .set('Cookie', me.cookie);
    expect(res.status).toBe(404);
  });
});
