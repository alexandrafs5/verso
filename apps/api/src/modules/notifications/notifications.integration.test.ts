import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  notificationListResponseSchema,
  problemSchema,
  unreadCountResponseSchema,
} from '@verso/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { EMAIL_PROVIDER, type EmailProvider } from '../../infra/email/email.provider.js';
import { InMemoryEmailProvider } from '../../infra/email/in-memory-email.provider.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { setupApp } from '../../setup-app.js';
import { NotificationsService } from './notifications.service.js';

process.env['BETTER_AUTH_SECRET'] ??= 'test-secret-test-secret-test-secret';
process.env['BETTER_AUTH_URL'] ??= 'http://localhost:3000';
process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';
process.env['AUTH_RATE_LIMIT_ENABLED'] = 'false';

const ORIGIN = 'http://localhost:3000';
const EMAIL_DOMAIN = '@notifications-test.local';
const PASSWORD = 'correct horse battery';
const TAG = `nt${Date.now().toString(36)}`;

let counter = 0;
const unique = (): string => `${TAG}_${counter++}`;

describe('notifications (HTTP, real Postgres)', () => {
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

  const send = (
    method: 'get' | 'post' | 'delete' | 'patch',
    path: string,
    viewer: { cookie: string } | null,
  ) => {
    const req = request(server)[method](`/api/${path}`).set('Origin', ORIGIN);
    return viewer ? req.set('Cookie', viewer.cookie) : req;
  };

  const expectProblem = (res: request.Response, status: number, code: string) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(problemSchema.parse(res.body).code).toBe(code);
  };

  const follow = (who: Reader, owner: Reader) =>
    send('post', `v1/users/${owner.username}/follow`, who).expect(200);
  const unfollow = (who: Reader, owner: Reader) =>
    send('delete', `v1/users/${owner.username}/follow`, who).expect(200);
  const listOf = async (who: Reader, query = '') =>
    notificationListResponseSchema.parse(
      (await send('get', `v1/notifications${query}`, who).expect(200)).body,
    );
  const countOf = async (who: Reader) =>
    unreadCountResponseSchema.parse(
      (await send('get', 'v1/notifications/unread-count', who).expect(200)).body,
    ).count;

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

  describe('written from social events', () => {
    it('a request notifies the target with the actor and the request id', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const fan = await reader();
      await follow(fan, owner);
      const request = await prisma.followRequest.findFirstOrThrow({
        where: { requesterId: fan.id, targetId: owner.id },
      });

      const { items } = await listOf(owner);
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        type: 'FOLLOW_REQUEST',
        readAt: null,
        data: { requestId: request.id },
        actor: { id: fan.id, username: fan.username, name: 'Test Reader', image: null },
      });
      expect(await listOf(fan)).toEqual({ items: [], nextCursor: null });
    });

    it('a public follow notifies the followed user', async () => {
      const owner = await reader();
      const fan = await reader();
      await follow(fan, owner);
      const { items } = await listOf(owner);
      expect(items.map((i) => i.type)).toEqual(['NEW_FOLLOWER']);
      expect(items[0]?.actor?.id).toBe(fan.id);
    });

    it('accepting clears the request notification and tells the requester', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const fan = await reader();
      await follow(fan, owner);
      const { id } = await prisma.followRequest.findFirstOrThrow({
        where: { requesterId: fan.id, targetId: owner.id },
      });
      await send('post', `v1/me/follow-requests/${id}/accept`, owner).expect(204);

      expect((await listOf(owner)).items).toEqual([]);
      const { items } = await listOf(fan);
      expect(items.map((i) => i.type)).toEqual(['FOLLOW_ACCEPTED']);
      expect(items[0]?.actor?.id).toBe(owner.id);
    });

    it('a profile turning public does the same for every pending request', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const a = await reader();
      const b = await reader();
      await follow(a, owner);
      await follow(b, owner);
      await send('patch', 'v1/me/settings', owner)
        .send({ profileVisibility: 'PUBLIC' })
        .expect(200);

      expect((await listOf(owner)).items).toEqual([]);
      for (const fan of [a, b]) {
        expect((await listOf(fan)).items.map((i) => i.type)).toEqual(['FOLLOW_ACCEPTED']);
      }
    });

    it('declining and cancelling clear the request notification and tell nobody', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const declined = await reader();
      const cancelled = await reader();
      await follow(declined, owner);
      await follow(cancelled, owner);
      expect(await countOf(owner)).toBe(2);

      const { id } = await prisma.followRequest.findFirstOrThrow({
        where: { requesterId: declined.id, targetId: owner.id },
      });
      await send('post', `v1/me/follow-requests/${id}/decline`, owner).expect(204);
      await unfollow(cancelled, owner);

      expect((await listOf(owner)).items).toEqual([]);
      expect((await listOf(declined)).items).toEqual([]);
      expect((await listOf(cancelled)).items).toEqual([]);
    });

    it('follow, unfollow, follow again leaves one unread NEW_FOLLOWER', async () => {
      const owner = await reader();
      const fan = await reader();
      await follow(fan, owner);
      await unfollow(fan, owner);
      await follow(fan, owner);
      expect(await countOf(owner)).toBe(1);
    });

    it('a new request replaces a stale one, so its request id is the live one', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const fan = await reader();
      await follow(fan, owner);
      // The cancel event is lost: the row stays while the request goes.
      await prisma.followRequest.deleteMany({ where: { requesterId: fan.id } });
      await follow(fan, owner);
      const live = await prisma.followRequest.findFirstOrThrow({ where: { requesterId: fan.id } });
      const { items } = await listOf(owner);
      expect(items).toHaveLength(1);
      expect(items[0]?.data).toEqual({ requestId: live.id });
    });

    it('a read notification does not block a new one', async () => {
      const owner = await reader();
      const fan = await reader();
      await follow(fan, owner);
      await send('post', 'v1/notifications/read-all', owner).expect(204);
      await unfollow(fan, owner);
      await follow(fan, owner);
      expect((await listOf(owner)).items).toHaveLength(2);
      expect(await countOf(owner)).toBe(1);
    });

    it('a listener failure does not fail the follow call', async () => {
      const owner = await reader();
      const fan = await reader();
      const spy = vi
        .spyOn(app.get(NotificationsService), 'notify')
        .mockRejectedValueOnce(new Error('boom'));
      await follow(fan, owner);
      expect(spy).toHaveBeenCalledTimes(1);
      spy.mockRestore();
      expect(
        await prisma.follow.count({ where: { followerId: fan.id, followingId: owner.id } }),
      ).toBe(1);
    });

    it('deleting the actor deletes the notification', async () => {
      const owner = await reader();
      const fan = await reader();
      await follow(fan, owner);
      await prisma.user.delete({ where: { id: fan.id } });
      expect((await listOf(owner)).items).toEqual([]);
    });
  });

  describe('GET /v1/notifications', () => {
    const seed = async (owner: Reader, n: number) => {
      for (let i = 0; i < n; i++) {
        await prisma.notification.create({
          data: {
            id: `${TAG}_n${counter++}`,
            userId: owner.id,
            type: 'IMPORT_FINISHED',
            data: { importId: `i${i}` },
            createdAt: new Date(Date.UTC(2026, 0, 1, 10, i)),
          },
        });
      }
    };

    it('401s without a session', async () => {
      expectProblem(await send('get', 'v1/notifications', null), 401, 'UNAUTHENTICATED');
      expectProblem(
        await send('get', 'v1/notifications/unread-count', null),
        401,
        'UNAUTHENTICATED',
      );
      expectProblem(await send('post', 'v1/notifications/read-all', null), 401, 'UNAUTHENTICATED');
      expectProblem(await send('post', 'v1/notifications/x/read', null), 401, 'UNAUTHENTICATED');
    });

    it('pages newest first without repeats and ends with a null cursor', async () => {
      const owner = await reader();
      await seed(owner, 5);
      const first = await listOf(owner, '?limit=2');
      expect(first.items.map((i) => i.data['importId'])).toEqual(['i4', 'i3']);
      expect(first.nextCursor).not.toBeNull();
      const second = await listOf(owner, `?limit=2&cursor=${first.nextCursor}`);
      expect(second.items.map((i) => i.data['importId'])).toEqual(['i2', 'i1']);
      const third = await listOf(owner, `?limit=2&cursor=${second.nextCursor}`);
      expect(third.items.map((i) => i.data['importId'])).toEqual(['i0']);
      expect(third.nextCursor).toBeNull();
    });

    it('renders system rows with a null actor, read and unread together', async () => {
      const owner = await reader();
      await seed(owner, 2);
      const first = (await listOf(owner)).items[0];
      await send('post', `v1/notifications/${first?.id}/read`, owner).expect(204);
      const { items } = await listOf(owner);
      expect(items.map((i) => i.readAt !== null)).toEqual([true, false]);
      expect(items[0]?.actor).toBeNull();
    });

    it('400s on a malformed cursor and a limit out of range', async () => {
      const owner = await reader();
      expectProblem(
        await send('get', 'v1/notifications?cursor=garbage', owner),
        400,
        'INVALID_CURSOR',
      );
      expectProblem(await send('get', 'v1/notifications?limit=0', owner), 400, 'VALIDATION_ERROR');
      expectProblem(await send('get', 'v1/notifications?limit=51', owner), 400, 'VALIDATION_ERROR');
    });

    it('lists only the caller own rows', async () => {
      const a = await reader();
      const b = await reader();
      await seed(a, 2);
      expect((await listOf(b)).items).toEqual([]);
      expect(await countOf(b)).toBe(0);
    });
  });

  describe('unread count and read state', () => {
    it('counts only unread rows of the caller', async () => {
      const owner = await reader();
      await prisma.notification.createMany({
        data: [
          { id: `${TAG}_c1`, userId: owner.id, type: 'IMPORT_FINISHED' },
          { id: `${TAG}_c2`, userId: owner.id, type: 'IMPORT_FINISHED', readAt: new Date() },
        ],
      });
      expect(await countOf(owner)).toBe(1);
    });

    it('reads one: 204, repeat 204, count drops by one', async () => {
      const owner = await reader();
      await prisma.notification.createMany({
        data: [
          { id: `${TAG}_r1`, userId: owner.id, type: 'IMPORT_FINISHED' },
          { id: `${TAG}_r2`, userId: owner.id, type: 'IMPORT_FINISHED' },
        ],
      });
      await send('post', `v1/notifications/${TAG}_r1/read`, owner).expect(204);
      await send('post', `v1/notifications/${TAG}_r1/read`, owner).expect(204);
      expect(await countOf(owner)).toBe(1);
    });

    it('404s on a missing id and on another user id, and changes nothing', async () => {
      const owner = await reader();
      const intruder = await reader();
      await prisma.notification.create({
        data: { id: `${TAG}_x1`, userId: owner.id, type: 'IMPORT_FINISHED' },
      });
      expectProblem(
        await send('post', `v1/notifications/${TAG}_none/read`, owner),
        404,
        'NOT_FOUND',
      );
      expectProblem(
        await send('post', `v1/notifications/${TAG}_x1/read`, intruder),
        404,
        'NOT_FOUND',
      );
      expect(await countOf(owner)).toBe(1);
    });

    it('reads all of the caller and nothing of anyone else, also with none unread', async () => {
      const a = await reader();
      const b = await reader();
      await prisma.notification.createMany({
        data: [
          { id: `${TAG}_a1`, userId: a.id, type: 'IMPORT_FINISHED' },
          { id: `${TAG}_b1`, userId: b.id, type: 'IMPORT_FINISHED' },
        ],
      });
      await send('post', 'v1/notifications/read-all', a).expect(204);
      await send('post', 'v1/notifications/read-all', a).expect(204);
      expect(await countOf(a)).toBe(0);
      expect(await countOf(b)).toBe(1);
    });

    it('counts the two POST routes in the writes bucket', async () => {
      const owner = await reader();
      await prisma.notification.create({
        data: { id: `${TAG}_w1`, userId: owner.id, type: 'IMPORT_FINISHED' },
      });
      const one = await send('post', `v1/notifications/${TAG}_w1/read`, owner).expect(204);
      const all = await send('post', 'v1/notifications/read-all', owner).expect(204);
      for (const res of [one, all]) expect(res.headers['x-ratelimit-limit-writes']).toBeDefined();
    });
  });

  describe('deleteOlderThan (retention, SPEC 49)', () => {
    it('deletes rows created before the cutoff, read or unread, and keeps the rest', async () => {
      const a = await reader();
      const b = await reader();
      const cutoff = new Date('2026-01-15T00:00:00.000Z');
      const at = (ms: number) => new Date(cutoff.getTime() + ms);
      await prisma.notification.createMany({
        data: [
          { id: `${TAG}_o1`, userId: a.id, type: 'IMPORT_FINISHED', createdAt: at(-1000) },
          {
            id: `${TAG}_o2`,
            userId: b.id,
            type: 'IMPORT_FINISHED',
            createdAt: at(-1000),
            readAt: new Date(),
          },
          { id: `${TAG}_k1`, userId: a.id, type: 'IMPORT_FINISHED', createdAt: cutoff },
          { id: `${TAG}_k2`, userId: b.id, type: 'IMPORT_FINISHED', createdAt: at(1000) },
        ],
      });
      const removed = await app.get(NotificationsService).deleteOlderThan(cutoff);
      expect(removed).toBeGreaterThanOrEqual(2);
      const left = await prisma.notification.findMany({
        where: { id: { startsWith: `${TAG}_` } },
        select: { id: true },
      });
      const ids = left.map((row) => row.id);
      expect(ids).toEqual(expect.arrayContaining([`${TAG}_k1`, `${TAG}_k2`]));
      expect(ids).not.toContain(`${TAG}_o1`);
      expect(ids).not.toContain(`${TAG}_o2`);
    });
  });
});
