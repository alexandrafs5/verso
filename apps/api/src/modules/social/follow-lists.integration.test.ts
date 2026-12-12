import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  followListResponseSchema,
  followRequestsResponseSchema,
  problemSchema,
  profileHeaderSchema,
} from '@verso/shared';
import { EventEmitter2 } from '@nestjs/event-emitter';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { EMAIL_PROVIDER, type EmailProvider } from '../../infra/email/email.provider.js';
import { InMemoryEmailProvider } from '../../infra/email/in-memory-email.provider.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { setupApp } from '../../setup-app.js';
import {
  FOLLOW_ACCEPTED,
  FOLLOW_REMOVED,
  FOLLOW_REQUEST_DECLINED,
  type FollowRequestDeclined,
  type FollowAccepted,
  type FollowRemoved,
} from '../../common/events/follow-events.js';

process.env['BETTER_AUTH_SECRET'] ??= 'test-secret-test-secret-test-secret';
process.env['BETTER_AUTH_URL'] ??= 'http://localhost:3000';
process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';
process.env['AUTH_RATE_LIMIT_ENABLED'] = 'false';

const ORIGIN = 'http://localhost:3000';
const EMAIL_DOMAIN = '@follow-lists-test.local';
const PASSWORD = 'correct horse battery';
const TAG = `fl${Date.now().toString(36)}`;

let counter = 0;
const unique = (): string => `${TAG}_${counter++}`;

describe('follow lists, requests and remove follower (HTTP, real Postgres)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  const mailbox = new InMemoryEmailProvider();
  const accepted: FollowAccepted[] = [];
  const removed: FollowRemoved[] = [];
  const declined: FollowRequestDeclined[] = [];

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
    const events = app.get(EventEmitter2);
    events.on(FOLLOW_ACCEPTED, (payload: FollowAccepted) => accepted.push(payload));
    events.on(FOLLOW_REMOVED, (payload: FollowRemoved) => removed.push(payload));
    events.on(FOLLOW_REQUEST_DECLINED, (payload: FollowRequestDeclined) => declined.push(payload));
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

  const followedBy = async (follower: Reader, target: Reader, at: string) =>
    prisma.follow.create({
      data: { followerId: follower.id, followingId: target.id, createdAt: new Date(at) },
    });

  describe('GET followers and following', () => {
    it('401s without a session and 404s for unknown or unfinished accounts', async () => {
      const owner = await reader();
      const unfinished = await reader({ onboardingCompletedAt: null });
      const me = await reader();
      for (const kind of ['followers', 'following']) {
        expectProblem(
          await get(`v1/users/${owner.username}/${kind}`, null),
          401,
          'UNAUTHENTICATED',
        );
        expectProblem(await get(`v1/users/${TAG}_nobody/${kind}`, me), 404, 'NOT_FOUND');
        expectProblem(await get(`v1/users/${unfinished.username}/${kind}`, me), 404, 'NOT_FOUND');
      }
    });

    it('lists newest first, pages without repeats and shows the same rows as the count', async () => {
      const owner = await reader();
      const fans = [await reader(), await reader(), await reader()];
      await followedBy(fans[0]!, owner, '2026-01-01T10:00:00Z');
      await followedBy(fans[1]!, owner, '2026-01-02T10:00:00Z');
      await followedBy(fans[2]!, owner, '2026-01-03T10:00:00Z');
      const viewer = await reader();

      const first = await get(`v1/users/${owner.username}/followers?limit=2`, viewer).expect(200);
      const page = followListResponseSchema.parse(first.body);
      expect(page.items.map((i) => i.id)).toEqual([fans[2]!.id, fans[1]!.id]);
      expect(page.nextCursor).not.toBeNull();

      const second = await get(
        `v1/users/${owner.username}/followers?limit=2&cursor=${page.nextCursor}`,
        viewer,
      ).expect(200);
      const rest = followListResponseSchema.parse(second.body);
      expect(rest.items.map((i) => i.id)).toEqual([fans[0]!.id]);
      expect(rest.nextCursor).toBeNull();

      const header = profileHeaderSchema.parse(
        (await get(`v1/users/${owner.username}`, viewer).expect(200)).body,
      );
      expect(header.followerCount).toBe(3);
    });

    it('lists whom a profile follows', async () => {
      const owner = await reader();
      const a = await reader();
      const b = await reader();
      await followedBy(owner, a, '2026-02-01T10:00:00Z');
      await followedBy(owner, b, '2026-02-02T10:00:00Z');
      const res = await get(`v1/users/${owner.username}/following`, owner).expect(200);
      const list = followListResponseSchema.parse(res.body);
      expect(list.items.map((i) => i.username)).toEqual([b.username, a.username]);
      expect(list.items[0]).toEqual(
        expect.objectContaining({ id: b.id, name: 'Test Reader', image: null }),
      );
    });

    it('does not list an account that has not finished onboarding', async () => {
      const owner = await reader();
      const ghost = await reader({ onboardingCompletedAt: null });
      const fan = await reader();
      await followedBy(ghost, owner, '2026-03-01T10:00:00Z');
      await followedBy(fan, owner, '2026-03-02T10:00:00Z');
      const res = await get(`v1/users/${owner.username}/followers`, fan).expect(200);
      expect(followListResponseSchema.parse(res.body).items.map((i) => i.id)).toEqual([fan.id]);
      const header = profileHeaderSchema.parse(
        (await get(`v1/users/${owner.username}`, fan).expect(200)).body,
      );
      expect(header.followerCount).toBe(1);
    });

    it('403s on a private profile for a stranger and a requester, 200 for the owner and a follower', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const follower = await reader();
      const requester = await reader();
      const stranger = await reader();
      await followedBy(follower, owner, '2026-04-01T10:00:00Z');
      await prisma.followRequest.create({
        data: { id: `${TAG}_req`, requesterId: requester.id, targetId: owner.id },
      });
      for (const kind of ['followers', 'following']) {
        const path = `v1/users/${owner.username}/${kind}`;
        expectProblem(await get(path, stranger), 403, 'FORBIDDEN');
        expectProblem(await get(path, requester), 403, 'FORBIDDEN');
        await get(path, follower).expect(200);
        await get(path, owner).expect(200);
      }
    });

    it('400s on a malformed cursor and on a limit out of range', async () => {
      const owner = await reader();
      const path = `v1/users/${owner.username}/followers`;
      expectProblem(await get(`${path}?cursor=garbage`, owner), 400, 'INVALID_CURSOR');
      expectProblem(await get(`${path}?limit=0`, owner), 400, 'VALIDATION_ERROR');
      expectProblem(await get(`${path}?limit=61`, owner), 400, 'VALIDATION_ERROR');
    });
  });

  const send = (
    method: 'get' | 'post' | 'delete',
    path: string,
    viewer: { cookie: string } | null,
  ) => {
    const req = request(server)[method](`/api/${path}`).set('Origin', ORIGIN);
    return viewer ? req.set('Cookie', viewer.cookie) : req;
  };

  const ask = async (requester: Reader, target: Reader) =>
    (
      await prisma.followRequest.create({
        data: { id: unique(), requesterId: requester.id, targetId: target.id },
      })
    ).id;

  const relationshipOf = async (viewer: Reader, owner: Reader) =>
    profileHeaderSchema.parse((await get(`v1/users/${owner.username}`, viewer).expect(200)).body)
      .relationship;

  describe('follow requests', () => {
    it('401s without a session', async () => {
      expectProblem(await send('get', 'v1/me/follow-requests', null), 401, 'UNAUTHENTICATED');
      expectProblem(
        await send('post', 'v1/me/follow-requests/x/accept', null),
        401,
        'UNAUTHENTICATED',
      );
      expectProblem(
        await send('post', 'v1/me/follow-requests/x/decline', null),
        401,
        'UNAUTHENTICATED',
      );
      expectProblem(await send('delete', 'v1/me/followers/x', null), 401, 'UNAUTHENTICATED');
    });

    it('lists only the pending requests, newest first', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const other = await reader({ profileVisibility: 'PRIVATE' });
      const a = await reader();
      const b = await reader();
      const ids = [await ask(a, owner)];
      await new Promise((resolve) => setTimeout(resolve, 20));
      ids.push(await ask(b, owner));
      await ask(a, other);

      const res = await send('get', 'v1/me/follow-requests', owner).expect(200);
      const list = followRequestsResponseSchema.parse(res.body);
      expect(list.items.map((i) => i.requestId)).toEqual([ids[1], ids[0]]);
      expect(list.items.map((i) => i.id)).toEqual([b.id, a.id]);
    });

    it('accepts: creates the follow, deletes the request, emits once', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const fan = await reader();
      const id = await ask(fan, owner);
      expect(await relationshipOf(fan, owner)).toBe('REQUESTED');

      await send('post', `v1/me/follow-requests/${id}/accept`, owner).expect(204);

      expect(await relationshipOf(fan, owner)).toBe('FOLLOWING');
      expect(await prisma.followRequest.count({ where: { id } })).toBe(0);
      expect(accepted.filter((e) => e.followerId === fan.id)).toEqual([
        { followerId: fan.id, followingId: owner.id },
      ]);
      expectProblem(
        await send('post', `v1/me/follow-requests/${id}/accept`, owner),
        404,
        'NOT_FOUND',
      );
      expect(accepted.filter((e) => e.followerId === fan.id)).toHaveLength(1);
    });

    it('accepts without a second row when the follow already exists, and still emits once', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const fan = await reader();
      await followedBy(fan, owner, '2026-05-01T10:00:00Z');
      const id = await ask(fan, owner);
      await send('post', `v1/me/follow-requests/${id}/accept`, owner).expect(204);
      expect(accepted.filter((e) => e.followerId === fan.id)).toHaveLength(1);
      expect(
        await prisma.follow.count({ where: { followerId: fan.id, followingId: owner.id } }),
      ).toBe(1);
      expect(await prisma.followRequest.count({ where: { id } })).toBe(0);
    });

    it('turns two parallel accepts into one follow and one event', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const fan = await reader();
      const id = await ask(fan, owner);
      const results = await Promise.all([
        send('post', `v1/me/follow-requests/${id}/accept`, owner),
        send('post', `v1/me/follow-requests/${id}/accept`, owner),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([204, 404]);
      expect(accepted.filter((e) => e.followerId === fan.id)).toHaveLength(1);
    });

    it('declines: deletes the request, no follow, one decline event, a repeat is 404', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const fan = await reader();
      const id = await ask(fan, owner);
      await send('post', `v1/me/follow-requests/${id}/decline`, owner).expect(204);
      expect(await relationshipOf(fan, owner)).toBe('NONE');
      expect(accepted.filter((e) => e.followerId === fan.id)).toHaveLength(0);
      expectProblem(
        await send('post', `v1/me/follow-requests/${id}/decline`, owner),
        404,
        'NOT_FOUND',
      );
      expect(declined.filter((e) => e.requesterId === fan.id)).toEqual([
        { requesterId: fan.id, targetId: owner.id },
      ]);
    });

    it('404s on a request of another owner and leaves it untouched', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const intruder = await reader();
      const fan = await reader();
      const id = await ask(fan, owner);
      for (const verb of ['accept', 'decline']) {
        expectProblem(
          await send('post', `v1/me/follow-requests/${id}/${verb}`, intruder),
          404,
          'NOT_FOUND',
        );
      }
      expect(await prisma.followRequest.count({ where: { id } })).toBe(1);
      expect(await prisma.follow.count({ where: { followerId: fan.id } })).toBe(0);
    });
  });

  describe('rate limit and leftovers', () => {
    it('counts accept, decline and remove follower in the writes bucket', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const a = await reader();
      const b = await reader();
      const acceptRes = await send(
        'post',
        `v1/me/follow-requests/${await ask(a, owner)}/accept`,
        owner,
      ).expect(204);
      const declineRes = await send(
        'post',
        `v1/me/follow-requests/${await ask(b, owner)}/decline`,
        owner,
      ).expect(204);
      const removeRes = await send('delete', `v1/me/followers/${a.id}`, owner).expect(204);
      for (const res of [acceptRes, declineRes, removeRes]) {
        expect(res.headers['x-ratelimit-limit-writes']).toBeDefined();
      }
    });

    it('leaves out a requester who has not finished onboarding, and still lets the owner answer', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const ghost = await reader({ onboardingCompletedAt: null });
      const id = await ask(ghost, owner);
      const list = followRequestsResponseSchema.parse(
        (await send('get', 'v1/me/follow-requests', owner).expect(200)).body,
      );
      expect(list.items).toEqual([]);
      await send('post', `v1/me/follow-requests/${id}/decline`, owner).expect(204);
    });

    it('lets the owner accept a request that is still pending on a public profile', async () => {
      // What is left if the switch listener failed after the settings write committed.
      const owner = await reader();
      const fan = await reader();
      const id = await ask(fan, owner);
      const list = followRequestsResponseSchema.parse(
        (await send('get', 'v1/me/follow-requests', owner).expect(200)).body,
      );
      expect(list.items.map((i) => i.requestId)).toEqual([id]);
      await send('post', `v1/me/follow-requests/${id}/accept`, owner).expect(204);
      expect(await relationshipOf(fan, owner)).toBe('FOLLOWING');
    });
  });

  describe('remove follower', () => {
    it('removes the follower, emits, and lets them follow again', async () => {
      const owner = await reader();
      const fan = await reader();
      await followedBy(fan, owner, '2026-06-01T10:00:00Z');

      await send('delete', `v1/me/followers/${fan.id}`, owner).expect(204);
      expect(await relationshipOf(fan, owner)).toBe('NONE');
      expect(removed.filter((e) => e.followerId === fan.id)).toEqual([
        { followerId: fan.id, followingId: owner.id },
      ]);
      const header = profileHeaderSchema.parse(
        (await get(`v1/users/${owner.username}`, owner).expect(200)).body,
      );
      expect(header.followerCount).toBe(0);

      await send('post', `v1/users/${owner.username}/follow`, fan).expect(200);
      expect(await relationshipOf(fan, owner)).toBe('FOLLOWING');
    });

    it('is the same 204 with nothing to remove, and emits nothing', async () => {
      const owner = await reader();
      const stranger = await reader();
      await send('delete', `v1/me/followers/${stranger.id}`, owner).expect(204);
      expect(removed.filter((e) => e.followerId === stranger.id)).toHaveLength(0);
    });

    it('does not remove a follow the caller does not own', async () => {
      const owner = await reader();
      const fan = await reader();
      const intruder = await reader();
      await followedBy(fan, owner, '2026-06-02T10:00:00Z');
      await send('delete', `v1/me/followers/${fan.id}`, intruder).expect(204);
      expect(
        await prisma.follow.count({ where: { followerId: fan.id, followingId: owner.id } }),
      ).toBe(1);
    });

    it('400s when removing yourself', async () => {
      const me = await reader();
      expectProblem(
        await send('delete', `v1/me/followers/${me.id}`, me),
        400,
        'CANNOT_FOLLOW_SELF',
      );
    });
  });

  describe('switch to public', () => {
    const patch = (viewer: Reader, profileVisibility: 'PUBLIC' | 'PRIVATE') =>
      request(server)
        .patch('/api/v1/me/settings')
        .set('Origin', ORIGIN)
        .set('Cookie', viewer.cookie)
        .send({ profileVisibility });

    it('accepts every pending request and emits one event each', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const a = await reader();
      const b = await reader();
      await ask(a, owner);
      await ask(b, owner);

      await patch(owner, 'PUBLIC').expect(200);

      expect(await prisma.followRequest.count({ where: { targetId: owner.id } })).toBe(0);
      expect(await relationshipOf(a, owner)).toBe('FOLLOWING');
      expect(await relationshipOf(b, owner)).toBe('FOLLOWING');
      const mine = accepted.filter((e) => e.followingId === owner.id);
      expect(mine.map((e) => e.followerId).sort()).toEqual([a.id, b.id].sort());
    });

    it('keeps an existing follow, does not duplicate it, and still emits for the request', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const fan = await reader();
      await followedBy(fan, owner, '2026-07-01T10:00:00Z');
      await ask(fan, owner);
      await patch(owner, 'PUBLIC').expect(200);
      expect(accepted.filter((e) => e.followerId === fan.id)).toHaveLength(1);
      expect(await prisma.follow.count({ where: { followingId: owner.id } })).toBe(1);
    });

    it('accepts nothing when the value does not change', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const fan = await reader();
      await ask(fan, owner);
      await patch(owner, 'PRIVATE').expect(200);
      expect(await prisma.followRequest.count({ where: { targetId: owner.id } })).toBe(1);
    });

    it('removes no follow and no request when going from public to private', async () => {
      const owner = await reader();
      const fan = await reader();
      await followedBy(fan, owner, '2026-07-02T10:00:00Z');
      await patch(owner, 'PRIVATE').expect(200);
      expect(await prisma.follow.count({ where: { followingId: owner.id } })).toBe(1);
    });

    it('a second switch finds nothing left to accept', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const fan = await reader();
      await ask(fan, owner);
      await patch(owner, 'PUBLIC').expect(200);
      const before = accepted.filter((e) => e.followingId === owner.id).length;
      await patch(owner, 'PRIVATE').expect(200);
      await patch(owner, 'PUBLIC').expect(200);
      expect(accepted.filter((e) => e.followingId === owner.id)).toHaveLength(before);
    });
  });
});
