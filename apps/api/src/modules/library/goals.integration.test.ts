import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { goalStatusSchema, problemSchema } from '@verso/shared';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { CATALOG_PROVIDER, type CatalogProvider } from '../../infra/catalog/catalog-provider.js';
import { InMemoryCatalogProvider } from '../../infra/catalog/in-memory-catalog.provider.js';
import { EMAIL_PROVIDER, type EmailProvider } from '../../infra/email/email.provider.js';
import { InMemoryEmailProvider } from '../../infra/email/in-memory-email.provider.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { v7 as uuidv7 } from 'uuid';
import { localToday } from '../reading/domain/local-date.js';
import { setupApp } from '../../setup-app.js';

process.env['BETTER_AUTH_SECRET'] ??= 'test-secret-test-secret-test-secret';
process.env['BETTER_AUTH_URL'] ??= 'http://localhost:3000';
process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';
process.env['AUTH_RATE_LIMIT_ENABLED'] = 'false';

const ORIGIN = 'http://localhost:3000';
const EMAIL_DOMAIN = '@goals-test.local';
const PASSWORD = 'correct horse battery';
const TAG = `gl${Date.now().toString(36)}`;

let counter = 0;
const uniqueEmail = (): string => `user${Date.now()}-${counter++}${EMAIL_DOMAIN}`;

describe('GET /v1/me/goals/{year} (HTTP, real Postgres, fake provider)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  const mailbox = new InMemoryEmailProvider();
  const fake = new InMemoryCatalogProvider();

  const cookieOf = (res: request.Response): string =>
    ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
      .map((c) => c.split(';')[0])
      .join('; ');

  const createSession = async (timeZone = 'UTC'): Promise<{ cookie: string; id: string }> => {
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
    const user = await prisma.user.update({ where: { email }, data: { timeZone } });
    const signIn = await request(server)
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD });
    return { cookie: cookieOf(signIn), id: user.id };
  };

  const send = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    cookie: string,
  ) => {
    const req = request(server)[method](`/api${path}`).set('Origin', ORIGIN);
    return cookie ? req.set('Cookie', cookie) : req;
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
    const provider = app.get<CatalogProvider>(CATALOG_PROVIDER);
    provider.searchWorks = (q, page) => fake.searchWorks(q, page);
    provider.getWork = (key) => fake.getWork(key);
    provider.listEditions = (key, opts) => fake.listEditions(key, opts);
    provider.getEditionByIsbn = (isbn) => fake.getEditionByIsbn(isbn);
    provider.getAuthor = (key) => fake.getAuthor(key);
    await clean();
  });

  afterEach(() => {
    fake.unavailable = false;
  });

  afterAll(async () => {
    await clean();
    await app.close();
  });

  const goal = (cookie: string, year: number | string) =>
    send('get', `/v1/me/goals/${year}`, cookie);
  const thisYear = (tz = 'UTC') => Number(localToday(tz).slice(0, 4));
  const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

  /** A book with finished readings written straight to the database. */
  const finishedBook = async (userId: string, finishedOn: Array<string | null>) => {
    const work = await prisma.work.create({ data: { id: uuidv7(), title: `${TAG} direct` } });
    const edition = await prisma.edition.create({
      data: { id: uuidv7(), workId: work.id, title: `${TAG} direct ed`, pageCount: 200 },
    });
    const book = await prisma.userBook.create({
      data: {
        id: uuidv7(),
        userId,
        workId: work.id,
        editionId: edition.id,
        status: 'READ',
      },
    });
    for (const [i, date] of finishedOn.entries()) {
      await prisma.reading.create({
        data: {
          id: uuidv7(),
          userBookId: book.id,
          number: i + 1,
          state: 'FINISHED',
          finishedOn: date === null ? null : day(date),
        },
      });
    }
    return book;
  };

  describe('access and validation', () => {
    it('answers 401 without a session', async () => {
      const res = await goal('', thisYear());
      expect(res.status).toBe(401);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expect(problemSchema.parse(res.body).code).toBeDefined();
    });

    it('answers 400 GOAL_YEAR_INVALID for a year other than the current or next one', async () => {
      const session = await createSession();
      for (const year of [thisYear() - 1, thisYear() + 2]) {
        const res = await goal(session.cookie, year);
        expect(res.status).toBe(400);
        expect(problemSchema.parse(res.body).code).toBe('GOAL_YEAR_INVALID');
      }
    });

    it('answers 400 VALIDATION_ERROR for a malformed year', async () => {
      const session = await createSession();
      for (const bad of ['abc', '26', '20266']) {
        const res = await goal(session.cookie, bad);
        expect(res.status).toBe(400);
        expect(problemSchema.parse(res.body).code).toBe('VALIDATION_ERROR');
      }
    });
  });

  describe('the goal', () => {
    it('answers 200 with a null target when no goal is set', async () => {
      const session = await createSession();
      const res = await goal(session.cookie, thisYear()).expect(200);
      expect(goalStatusSchema.parse(res.body)).toEqual({
        year: thisYear(),
        targetBooks: null,
        finished: 0,
      });
    });

    it('returns the target after PUT, and the next year separately', async () => {
      const session = await createSession();
      await send('put', `/v1/me/goals/${thisYear()}`, session.cookie)
        .send({ targetBooks: 12 })
        .expect(200);

      const current = goalStatusSchema.parse((await goal(session.cookie, thisYear())).body);
      const next = goalStatusSchema.parse((await goal(session.cookie, thisYear() + 1)).body);

      expect(current.targetBooks).toBe(12);
      expect(next.targetBooks).toBeNull();
    });

    it('counts a reread twice and ignores a reading without a finish date', async () => {
      const session = await createSession();
      const year = thisYear();
      await finishedBook(session.id, [`${year}-02-01`, `${year}-03-01`, null]);
      await finishedBook(session.id, [`${year - 1}-12-31`]);

      const body = goalStatusSchema.parse((await goal(session.cookie, year)).body);

      expect(body.finished).toBe(2);
    });

    it('equals the finished count of Home', async () => {
      const session = await createSession();
      const year = thisYear();
      await finishedBook(session.id, [`${year}-01-05`, `${year}-01-06`]);

      const status = goalStatusSchema.parse((await goal(session.cookie, year)).body);
      const home = (await send('get', '/v1/home', session.cookie).expect(200)).body as {
        goal: { finished: number };
      };

      expect(status.finished).toBe(home.goal.finished);
    });

    it('follows the time zone of the user for the allowed years', async () => {
      const session = await createSession('Pacific/Auckland');
      const year = thisYear('Pacific/Auckland');
      expect((await goal(session.cookie, year)).status).toBe(200);
      expect((await goal(session.cookie, year - 1)).status).toBe(400);
    });

    it('never shows the goal or readings of another user', async () => {
      const other = await createSession();
      const me = await createSession();
      const year = thisYear();
      await send('put', `/v1/me/goals/${year}`, other.cookie).send({ targetBooks: 9 }).expect(200);
      await finishedBook(other.id, [`${year}-01-10`]);

      const body = goalStatusSchema.parse((await goal(me.cookie, year)).body);

      expect(body).toEqual({ year, targetBooks: null, finished: 0 });
    });
  });
});
