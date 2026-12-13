import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { problemSchema } from '@verso/shared';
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
const EMAIL_DOMAIN = '@account-deletion-test.local';
const PASSWORD = 'correct horse battery';

describe('DELETE /v1/me (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  const mailbox = new InMemoryEmailProvider();
  const storage = new InMemoryFileStorage();
  const workIds: string[] = [];

  const createUser = async () => {
    const email = `u${randomUUID()}${EMAIL_DOMAIN}`;
    const username = `d${randomUUID().replace(/-/g, '').slice(0, 15)}`;
    await request(server)
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD, name: 'Doomed' })
      .expect(200);
    await vi.waitFor(() => expect(mailbox.lastTo(email)).toBeDefined());
    const link = new URL(
      /https?:\/\/\S+/.exec(mailbox.lastTo(email)?.text as string)?.[0] as string,
    );
    await request(server).get(link.pathname + link.search);
    const signIn = await request(server)
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD })
      .expect(200);
    const cookie = (signIn.headers['set-cookie'] as unknown as string[])
      .map((c) => c.split(';')[0])
      .join('; ');
    const user = await prisma.user.update({ where: { email }, data: { username } });
    return { id: user.id, email, username, cookie };
  };

  const remove = (body: object, cookie?: string) => {
    const req = request(server).delete('/api/v1/me').set('Origin', ORIGIN);
    return (cookie ? req.set('Cookie', cookie) : req).send(body);
  };

  /** A manual work with one edition, author and series, in the owner's library. */
  const createWork = async (userId: string, status: 'PRIVATE' | 'PUBLIC') => {
    const id = randomUUID();
    const coverUrl = storage.publicUrl(`covers/${userId}/${id}.webp`);
    workIds.push(id);
    await prisma.series.create({ data: { id: `series-${id}`, name: 'S' } });
    await prisma.work.create({
      data: {
        id,
        title: 'Manual',
        source: 'MANUAL',
        catalogStatus: status,
        createdById: userId,
        seriesId: `series-${id}`,
        authors: { create: { position: 0, author: { create: { id: `author-${id}`, name: 'A' } } } },
        editions: {
          create: {
            id: `edition-${id}`,
            title: 'Manual',
            format: 'OTHER',
            source: 'MANUAL',
            coverUrl,
          },
        },
      },
    });
    await prisma.userBook.create({
      data: { id: randomUUID(), userId, workId: id, editionId: `edition-${id}`, status: 'READ' },
    });
    return { id, coverPath: `covers/${userId}/${id}.webp` };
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
    real.list = (prefix, limit) => storage.list(prefix, limit);
    real.delete = (path) => storage.delete(path);
    real.publicUrl = (path) => storage.publicUrl(path);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: EMAIL_DOMAIN } } });
    await prisma.work.deleteMany({ where: { id: { in: workIds } } });
    await prisma.author.deleteMany({ where: { id: { in: workIds.map((id) => `author-${id}`) } } });
    await prisma.series.deleteMany({ where: { id: { in: workIds.map((id) => `series-${id}`) } } });
    await app.close();
  });

  it('returns 401 without a session', async () => {
    const res = await remove({ username: 'x' });
    expect(res.status).toBe(401);
  });

  it('deletes nothing for a wrong username or a bad body', async () => {
    const user = await createUser();
    const other = await createUser();
    const wrong = await remove({ username: other.username }, user.cookie);
    expect(wrong.status).toBe(400);
    expect(problemSchema.parse(wrong.body).code).toBe('USERNAME_MISMATCH');
    const bad = await remove({}, user.cookie);
    expect(problemSchema.parse(bad.body).code).toBe('VALIDATION_ERROR');
    expect(await prisma.user.count({ where: { id: { in: [user.id, other.id] } } })).toBe(2);
  });

  it('still deletes the account when storage fails', async () => {
    const user = await createUser();
    storage.failWith = new Error('storage is down');
    try {
      await remove({ username: user.username }, user.cookie).expect(204);
    } finally {
      storage.failWith = null;
    }
    expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull();
  });

  it('removes the account and private works, and keeps public works and other users', async () => {
    const user = await createUser();
    const other = await createUser();
    const hidden = await createWork(user.id, 'PRIVATE');
    const shared = await createWork(user.id, 'PUBLIC');
    await prisma.follow.create({ data: { followerId: other.id, followingId: user.id } });
    await prisma.yearlyGoal.create({ data: { userId: user.id, year: 2026, targetBooks: 3 } });
    const avatar = `avatars/${user.id}/a.webp`;
    storage.listed = [avatar, hidden.coverPath, shared.coverPath, `avatars/${other.id}/b.webp`];

    await remove({ username: user.username.toUpperCase() }, user.cookie).expect(204);

    expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull();
    expect(await prisma.userBook.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.follow.count({ where: { followingId: user.id } })).toBe(0);
    expect(await prisma.work.findUnique({ where: { id: hidden.id } })).toBeNull();
    expect(await prisma.author.findUnique({ where: { id: `author-${hidden.id}` } })).toBeNull();
    expect(await prisma.series.findUnique({ where: { id: `series-${hidden.id}` } })).toBeNull();
    const kept = await prisma.work.findUnique({ where: { id: shared.id } });
    expect(kept?.createdById).toBeNull();
    expect(await prisma.user.findUnique({ where: { id: other.id } })).not.toBeNull();
    expect(storage.deleted).toEqual([avatar, hidden.coverPath]);
    await request(server).get('/api/v1/me').set('Cookie', user.cookie).expect(401);
    await request(server).get(`/api/v1/users/${user.username}`).expect(404);
  });
});
