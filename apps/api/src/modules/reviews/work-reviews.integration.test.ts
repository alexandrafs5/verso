import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { problemSchema, workReviewsResponseSchema } from '@verso/shared';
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
const EMAIL_DOMAIN = '@work-reviews-test.local';
const PASSWORD = 'correct horse battery';
const TAG = `wr${Date.now().toString(36)}`;

let counter = 0;
const unique = (): string => `${TAG}_${counter++}`;

describe('GET /v1/works/{ref}/reviews (HTTP, real Postgres)', () => {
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

  const newWork = async () => {
    const workId = uuidv7();
    const editionId = uuidv7();
    await prisma.work.create({ data: { id: workId, title: `${TAG} ${unique()}` } });
    await prisma.edition.create({ data: { id: editionId, workId, title: 'Edition' } });
    return { workId, editionId };
  };

  /** A book in the author's library with a review, written straight to the database. */
  const review = async (
    author: Reader,
    work: { workId: string; editionId: string },
    options: {
      visibility?: 'PUBLIC' | 'PRIVATE';
      spoilers?: boolean | null;
      rating?: number | null;
      hidden?: boolean;
      archived?: boolean;
      createdAt?: Date;
      body?: string;
    } = {},
  ) => {
    const userBook = await prisma.userBook.create({
      data: {
        id: uuidv7(),
        userId: author.id,
        workId: work.workId,
        editionId: work.editionId,
        status: 'READ',
        rating: options.rating === undefined ? 80 : options.rating,
        hiddenFromProfile: options.hidden ?? false,
        archivedAt: options.archived ? new Date() : null,
      },
    });
    return prisma.review.create({
      data: {
        id: uuidv7(),
        userBookId: userBook.id,
        userId: author.id,
        workId: work.workId,
        body: options.body ?? `Review ${unique()}`,
        visibility: options.visibility ?? 'PUBLIC',
        containsSpoilers: options.spoilers === undefined ? false : options.spoilers,
        ...(options.createdAt ? { createdAt: options.createdAt } : {}),
      },
    });
  };

  const list = (ref: string, viewer?: Reader, query = '') => {
    const req = request(server).get(`/api/v1/works/${encodeURIComponent(ref)}/reviews${query}`);
    return viewer ? req.set('Cookie', viewer.cookie) : req;
  };

  const ids = async (ref: string, viewer: Reader): Promise<string[]> => {
    const res = await list(ref, viewer).expect(200);
    return workReviewsResponseSchema.parse(res.body).items.map((item) => item.id);
  };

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

  it('refuses a request without a session', async () => {
    const work = await newWork();
    expectProblem(await list(work.workId), 401, 'UNAUTHENTICATED');
  });

  it('serves the author, the rating and the text of a public review', async () => {
    const viewer = await reader();
    const author = await reader({ name: 'Ada Reader', image: 'https://img.test/a.png' });
    const work = await newWork();
    const created = await review(author, work, { rating: 70, body: 'Loved it', spoilers: false });

    const res = await list(work.workId, viewer).expect(200);
    expect(workReviewsResponseSchema.parse(res.body)).toEqual({
      items: [
        {
          id: created.id,
          author: {
            username: author.username,
            name: 'Ada Reader',
            image: 'https://img.test/a.png',
          },
          rating: 70,
          body: 'Loved it',
          containsSpoilers: false,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      ],
      nextCursor: null,
    });
    expect(JSON.stringify(res.body)).not.toContain(author.id);
  });

  it('keeps a review without a rating', async () => {
    const viewer = await reader();
    const author = await reader();
    const work = await newWork();
    await review(author, work, { rating: null });

    const res = await list(work.workId, viewer).expect(200);
    expect(workReviewsResponseSchema.parse(res.body).items[0]?.rating).toBeNull();
  });

  it('leaves out private reviews, hidden and archived books and private profiles', async () => {
    const viewer = await reader();
    const work = await newWork();
    const shown = await review(await reader(), work);
    await review(await reader(), work, { visibility: 'PRIVATE' });
    await review(await reader(), work, { hidden: true });
    await review(await reader(), work, { archived: true });
    await review(await reader({ profileVisibility: 'PRIVATE' }), work);

    expect(await ids(work.workId, viewer)).toEqual([shown.id]);
  });

  it('hides a private profile even from its approved follower', async () => {
    const viewer = await reader();
    const author = await reader({ profileVisibility: 'PRIVATE' });
    await prisma.follow.create({ data: { followerId: viewer.id, followingId: author.id } });
    const work = await newWork();
    await review(author, work);

    expect(await ids(work.workId, viewer)).toEqual([]);
  });

  it('shows the viewer their own public review, and not their private one', async () => {
    const viewer = await reader();
    const work = await newWork();
    const own = await review(viewer, work);
    expect(await ids(work.workId, viewer)).toEqual([own.id]);

    const other = await newWork();
    await review(viewer, other, { visibility: 'PRIVATE' });
    expect(await ids(other.workId, viewer)).toEqual([]);
  });

  it('follows a change at once: a private profile, a hidden book and an archived book drop out', async () => {
    const viewer = await reader();
    const work = await newWork();
    const a = await reader();
    const b = await reader();
    const c = await reader();
    const ra = await review(a, work, { createdAt: new Date('2026-01-03T00:00:00Z') });
    const rb = await review(b, work, { createdAt: new Date('2026-01-02T00:00:00Z') });
    const rc = await review(c, work, { createdAt: new Date('2026-01-01T00:00:00Z') });
    expect(await ids(work.workId, viewer)).toEqual([ra.id, rb.id, rc.id]);

    await prisma.user.update({ where: { id: a.id }, data: { profileVisibility: 'PRIVATE' } });
    await prisma.userBook.update({
      where: { id: rb.userBookId },
      data: { hiddenFromProfile: true },
    });
    expect(await ids(work.workId, viewer)).toEqual([rc.id]);
    await prisma.userBook.update({
      where: { id: rc.userBookId },
      data: { archivedAt: new Date() },
    });
    expect(await ids(work.workId, viewer)).toEqual([]);
  });

  it('pages newest first without repeats or gaps', async () => {
    const viewer = await reader();
    const work = await newWork();
    const created = [];
    for (let day = 1; day <= 5; day++) {
      created.push(
        await review(await reader(), work, { createdAt: new Date(`2026-02-0${day}T00:00:00Z`) }),
      );
    }
    const newestFirst = created.map((item) => item.id).reverse();

    const first = workReviewsResponseSchema.parse(
      (await list(work.workId, viewer, '?limit=2').expect(200)).body,
    );
    expect(first.items.map((item) => item.id)).toEqual(newestFirst.slice(0, 2));
    expect(first.nextCursor).not.toBeNull();

    const second = workReviewsResponseSchema.parse(
      (await list(work.workId, viewer, `?limit=2&cursor=${first.nextCursor}`).expect(200)).body,
    );
    expect(second.items.map((item) => item.id)).toEqual(newestFirst.slice(2, 4));

    const third = workReviewsResponseSchema.parse(
      (await list(work.workId, viewer, `?limit=2&cursor=${second.nextCursor}`).expect(200)).body,
    );
    expect(third.items.map((item) => item.id)).toEqual(newestFirst.slice(4));
    expect(third.nextCursor).toBeNull();
  });

  it('defaults to 10 per page', async () => {
    const viewer = await reader();
    const work = await newWork();
    const authors = await Promise.all(Array.from({ length: 11 }, () => reader()));
    for (const author of authors) await review(author, work);

    const res = workReviewsResponseSchema.parse((await list(work.workId, viewer).expect(200)).body);
    expect(res.items).toHaveLength(10);
    expect(res.nextCursor).not.toBeNull();
  });

  it('answers an empty page for an Open Library work that is not saved, and saves nothing', async () => {
    const viewer = await reader();
    const key = `OL${Date.now()}W`;
    const res = await list(`ol:${key}`, viewer).expect(200);
    expect(workReviewsResponseSchema.parse(res.body)).toEqual({ items: [], nextCursor: null });
    expect(await prisma.work.count({ where: { olWorkKey: key } })).toBe(0);
  });

  it('answers an empty page for a saved work without reviews', async () => {
    const viewer = await reader();
    const work = await newWork();
    const res = await list(work.workId, viewer).expect(200);
    expect(workReviewsResponseSchema.parse(res.body).items).toEqual([]);
  });

  it('rejects an invalid ref, an unknown local work and a malformed cursor or limit', async () => {
    const viewer = await reader();
    expectProblem(await list('not-a-ref', viewer), 400, 'INVALID_REF');
    expectProblem(await list(uuidv7(), viewer), 404, 'CATALOG_NOT_FOUND');
    const work = await newWork();
    expectProblem(await list(work.workId, viewer, '?cursor=garbage'), 400, 'INVALID_CURSOR');
    expectProblem(await list(work.workId, viewer, '?limit=31'), 400, 'VALIDATION_ERROR');
    expectProblem(await list(work.workId, viewer, '?limit=0'), 400, 'VALIDATION_ERROR');
  });

  it('does not show a work only its creator may see to another reader', async () => {
    const viewer = await reader();
    const creator = await reader();
    const work = await newWork();
    await prisma.work.update({
      where: { id: work.workId },
      data: { catalogStatus: 'PRIVATE', createdById: creator.id },
    });
    await review(creator, work);

    expectProblem(await list(work.workId, viewer), 404, 'CATALOG_NOT_FOUND');
  });
});
