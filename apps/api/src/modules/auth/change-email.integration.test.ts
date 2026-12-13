import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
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
const EMAIL_DOMAIN = '@change-email-test.local';
const PASSWORD = 'correct horse battery';

describe('Email change (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  const mailbox = new InMemoryEmailProvider();

  const openLinkTo = async (email: string) => {
    await vi.waitFor(() => expect(mailbox.lastTo(email)).toBeDefined());
    const link = new URL(
      /https?:\/\/\S+/.exec(mailbox.lastTo(email)?.text as string)?.[0] as string,
    );
    const res = await request(server).get(link.pathname + link.search);
    expect(res.status).toBeLessThan(400);
  };

  const signedIn = async () => {
    const email = `u${randomUUID()}${EMAIL_DOMAIN}`;
    await request(server)
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD, name: 'Changer' })
      .expect(200);
    await openLinkTo(email);
    const signIn = await request(server)
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD })
      .expect(200);
    const cookie = (signIn.headers['set-cookie'] as unknown as string[])
      .map((c) => c.split(';')[0])
      .join('; ');
    mailbox.clear();
    return { email, cookie };
  };

  const changeTo = (newEmail: string, cookie?: string) => {
    const req = request(server).post('/api/auth/change-email').set('Origin', ORIGIN);
    return (cookie ? req.set('Cookie', cookie) : req).send({ newEmail });
  };
  const emailExists = async (email: string) =>
    (await prisma.user.count({ where: { email } })) === 1;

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
    await prisma.user.deleteMany({ where: { email: { endsWith: EMAIL_DOMAIN } } });
    await app.close();
  });

  it('refuses a visitor', async () => {
    await changeTo(`x${EMAIL_DOMAIN}`).expect(401);
  });

  it('changes the email only after both links', async () => {
    const user = await signedIn();
    const next = `n${randomUUID()}${EMAIL_DOMAIN}`;
    await changeTo(next, user.cookie).expect(200);
    await vi.waitFor(() => expect(mailbox.lastTo(user.email)).toBeDefined());
    expect(mailbox.lastTo(user.email)?.subject).toBe('Approve your email change');
    expect(mailbox.lastTo(next)).toBeUndefined();

    await openLinkTo(user.email);
    await vi.waitFor(() => expect(mailbox.lastTo(next)).toBeDefined());
    expect(mailbox.lastTo(next)?.subject).toBe('Confirm your new email address');
    expect(await emailExists(user.email)).toBe(true);

    await openLinkTo(next);
    expect(await emailExists(next)).toBe(true);
    expect(await emailExists(user.email)).toBe(false);
  });

  it('answers the same for a taken address and sends nothing', async () => {
    const user = await signedIn();
    const other = await signedIn();
    await changeTo(other.email, user.cookie).expect(200);
    expect(mailbox.lastTo(user.email)).toBeUndefined();
    expect(mailbox.lastTo(other.email)).toBeUndefined();
    expect(await emailExists(user.email)).toBe(true);
  });
});
