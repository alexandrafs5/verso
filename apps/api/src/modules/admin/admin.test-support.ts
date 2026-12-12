import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import { expect, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { EMAIL_PROVIDER, type EmailProvider } from '../../infra/email/email.provider.js';
import { InMemoryEmailProvider } from '../../infra/email/in-memory-email.provider.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { setupApp } from '../../setup-app.js';

process.env['BETTER_AUTH_SECRET'] ??= 'test-secret-test-secret-test-secret';
process.env['BETTER_AUTH_URL'] ??= 'http://localhost:3000';
process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';
process.env['AUTH_RATE_LIMIT_ENABLED'] = 'false';

export const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'correct horse battery';

export interface AdminTestApp {
  app: INestApplication;
  prisma: PrismaService;
  server: Parameters<typeof request>[0];
  /** Signs up and signs in a verified user; `admin` sets the role in the database first. */
  createSession(options?: { admin?: boolean }): Promise<{ cookie: string; id: string }>;
  get(path: string, cookie?: string): request.Test;
  post(path: string, cookie: string | undefined, body?: object): request.Test;
  cleanUsers(): Promise<void>;
}

/** Boots the whole app on the real database for the admin integration tests (SPEC 51). */
export async function bootAdminApp(emailDomain: string): Promise<AdminTestApp> {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    logger: false,
    bodyParser: false,
  });
  setupApp(app);
  await app.init();
  const server = app.getHttpServer() as Parameters<typeof request>[0];
  const prisma = app.get(PrismaService);
  const mailbox = new InMemoryEmailProvider();
  app.get<EmailProvider>(EMAIL_PROVIDER).send = (message) => mailbox.send(message);

  let counter = 0;
  const cookieOf = (res: request.Response): string =>
    ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
      .map((c) => c.split(';')[0])
      .join('; ');

  const cleanUsers = async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: emailDomain } } });
  };

  const createSession: AdminTestApp['createSession'] = async (options = {}) => {
    const email = `user${Date.now()}-${counter++}${emailDomain}`;
    await request(server)
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD, name: 'Test User' });
    await vi.waitFor(() => expect(mailbox.lastTo(email)).toBeDefined());
    const link = new URL(
      /https?:\/\/\S+/.exec(mailbox.lastTo(email)?.text as string)?.[0] as string,
    );
    await request(server).get(link.pathname + link.search);
    if (options.admin) await prisma.user.update({ where: { email }, data: { role: 'ADMIN' } });
    const signIn = await request(server)
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD });
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    return { cookie: cookieOf(signIn), id: user.id };
  };

  const get: AdminTestApp['get'] = (path, cookie) => {
    const req = request(server).get(`/api/v1${path}`);
    return cookie ? req.set('Cookie', cookie) : req;
  };
  const post: AdminTestApp['post'] = (path, cookie, body = {}) => {
    const req = request(server).post(`/api/v1${path}`).set('Origin', ORIGIN);
    return (cookie ? req.set('Cookie', cookie) : req).send(body);
  };

  await cleanUsers();
  return { app, prisma, server, createSession, get, post, cleanUsers };
}
