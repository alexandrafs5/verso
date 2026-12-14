import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  problemSchema,
  profileHeaderSchema,
  profileHighlightsResponseSchema,
  profileLibraryResponseSchema,
  profileReviewsResponseSchema,
} from '@verso/shared';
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
const EMAIL_DOMAIN = '@profiles-test.local';
const PASSWORD = 'correct horse battery';
const TAG = `pf${Date.now().toString(36)}`;

let counter = 0;
const unique = (): string => `${TAG}_${counter++}`;

describe('profiles (HTTP, real Postgres)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  const mailbox = new InMemoryEmailProvider();

  const cookieOf = (res: request.Response): string =>
    ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
      .map((c) => c.split(';')[0])
      .join('; ');

  type Reader = { cookie: string; id: string; username: string };

  /** A signed-in, onboarded user. */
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

  const get = (path: string, viewer?: { cookie: string }) => {
    const req = request(server).get(`/api/v1/users/${path}`);
    return viewer ? req.set('Cookie', viewer.cookie) : req;
  };

  const follow = (follower: Reader, following: Reader) =>
    prisma.follow.create({ data: { followerId: follower.id, followingId: following.id } });

  const ask = (requester: Reader, target: Reader) =>
    prisma.followRequest.create({
      data: { id: uuidv7(), requesterId: requester.id, targetId: target.id },
    });

  /** A book in the owner's library, written straight to the database. */
  const book = async (
    owner: Reader,
    data: Partial<Omit<Prisma.UserBookUncheckedCreateInput, 'userId' | 'workId'>> = {},
    finishedOn?: string,
  ) => {
    const workId = uuidv7();
    const editionId = uuidv7();
    await prisma.work.create({ data: { id: workId, title: `${unique()} work` } });
    await prisma.edition.create({ data: { id: editionId, workId, title: 'Edition' } });
    const userBook = await prisma.userBook.create({
      data: {
        id: uuidv7(),
        userId: owner.id,
        workId,
        editionId,
        status: finishedOn ? 'READ' : 'WANT_TO_READ',
        ...data,
      },
    });
    if (finishedOn) {
      await prisma.reading.create({
        data: {
          id: uuidv7(),
          userBookId: userBook.id,
          number: 1,
          state: 'FINISHED',
          finishedOn: new Date(finishedOn),
          percentBp: 10000,
        },
      });
    }
    return { id: userBook.id, workId };
  };

  const expectProblem = (res: request.Response, status: number, code: string) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(problemSchema.parse(res.body).code).toBe(code);
  };

  const header = async (owner: Reader, viewer?: Reader) => {
    const res = await get(owner.username, viewer).expect(200);
    return profileHeaderSchema.parse(res.body);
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

  describe('header', () => {
    it('404s for an unknown username and for an account still onboarding', async () => {
      expectProblem(await get(`${TAG}_nobody`), 404, 'NOT_FOUND');
      const unfinished = await reader({ onboardingCompletedAt: null });
      expectProblem(await get(unfinished.username), 404, 'NOT_FOUND');
    });

    it('serves a public profile to a visitor, matching the username without case', async () => {
      const owner = await reader({ bio: 'Reads at night' });
      const res = await get(owner.username.toUpperCase()).expect(200);

      expect(profileHeaderSchema.parse(res.body)).toMatchObject({
        username: owner.username,
        bio: 'Reads at night',
        relationship: 'NONE',
        canViewContent: true,
      });
      expect(res.body).not.toHaveProperty('email');
      expect(res.body).not.toHaveProperty('id');
    });

    it('treats an invalid session cookie as a visitor', async () => {
      const owner = await reader();
      const res = await get(owner.username, { cookie: 'better-auth.session_token=nope' });
      expect(res.status).toBe(200);
    });

    it('closes a private profile to outsiders and hides its bio', async () => {
      const owner = await reader({ bio: 'Secret', profileVisibility: 'PRIVATE' });
      const stranger = await reader();
      const requester = await reader();
      await ask(requester, owner);

      for (const viewer of [undefined, stranger, requester]) {
        expect(await header(owner, viewer)).toMatchObject({ canViewContent: false, bio: null });
      }
      expect((await header(owner, requester)).relationship).toBe('REQUESTED');
    });

    it('opens a private profile to its owner and to an approved follower', async () => {
      const owner = await reader({ bio: 'Secret', profileVisibility: 'PRIVATE' });
      const friend = await reader();
      await follow(friend, owner);

      expect(await header(owner, owner)).toMatchObject({ relationship: 'SELF', bio: 'Secret' });
      expect(await header(owner, friend)).toMatchObject({
        relationship: 'FOLLOWING',
        canViewContent: true,
        bio: 'Secret',
      });
    });

    it('counts follows and the books finished this year, also for outsiders', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const friend = await reader();
      const waiting = await reader();
      await follow(friend, owner);
      await follow(owner, friend);
      await ask(waiting, owner);
      const year = new Date().getUTCFullYear();
      await book(owner, {}, `${year}-01-01`);
      await book(owner, { hiddenFromProfile: true }, `${year}-01-01`);
      await book(owner, { archivedAt: new Date() }, `${year}-01-01`);
      await book(owner, {}, `${year - 1}-12-31`);

      expect(await header(owner)).toMatchObject({
        followerCount: 1,
        followingCount: 1,
        booksReadThisYear: 3,
      });
    });
  });

  describe('favorites', () => {
    const pin = (owner: Reader, workIds: string[]) =>
      prisma.profileFavorite.createMany({
        data: workIds.map((workId, index) => ({ userId: owner.id, workId, position: index + 1 })),
      });

    it('returns the pinned books in position order, to a visitor too', async () => {
      const owner = await reader();
      const first = await book(owner);
      const second = await book(owner);
      const third = await book(owner);
      await pin(owner, [third.workId, first.workId, second.workId]);

      for (const viewer of [undefined, owner]) {
        const { favorites } = await header(owner, viewer);
        expect(favorites.map((favorite) => favorite.workRef)).toEqual([
          third.workId,
          first.workId,
          second.workId,
        ]);
        expect(favorites[0]).toMatchObject({ authors: [], coverUrl: null });
      }
    });

    it('is empty for a user without favorites', async () => {
      expect((await header(await reader())).favorites).toEqual([]);
    });

    it('leaves out a favorite whose book is hidden or archived, and brings it back with the book', async () => {
      const owner = await reader();
      const shown = await book(owner);
      const hidden = await book(owner);
      const archived = await book(owner);
      await pin(owner, [shown.workId, hidden.workId, archived.workId]);
      await prisma.userBook.update({ where: { id: hidden.id }, data: { hiddenFromProfile: true } });
      await prisma.userBook.update({
        where: { id: archived.id },
        data: { archivedAt: new Date() },
      });

      expect((await header(owner)).favorites.map((favorite) => favorite.workRef)).toEqual([
        shown.workId,
      ]);

      await prisma.userBook.update({
        where: { id: hidden.id },
        data: { hiddenFromProfile: false },
      });
      expect((await header(owner)).favorites.map((favorite) => favorite.workRef)).toEqual([
        shown.workId,
        hidden.workId,
      ]);
    });

    it('gives no favorites on a private profile to someone without access', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const friend = await reader();
      const stranger = await reader();
      await follow(friend, owner);
      const saved = await book(owner);
      await pin(owner, [saved.workId]);

      expect((await header(owner, stranger)).favorites).toEqual([]);
      expect((await header(owner)).favorites).toEqual([]);
      expect((await header(owner, friend)).favorites).toHaveLength(1);
      expect((await header(owner, owner)).favorites).toHaveLength(1);
    });
  });

  describe('reviews tab', () => {
    const list = async (owner: Reader, viewer?: Reader, query = '') => {
      const res = await get(`${owner.username}/reviews${query}`, viewer).expect(200);
      return profileReviewsResponseSchema.parse(res.body);
    };

    const review = (
      owner: Reader,
      saved: { id: string; workId: string },
      data: { visibility?: 'PUBLIC' | 'PRIVATE'; createdAt?: Date } = {},
    ) =>
      prisma.review.create({
        data: {
          id: uuidv7(),
          userId: owner.id,
          userBookId: saved.id,
          workId: saved.workId,
          body: 'Loved it',
          visibility: 'PUBLIC',
          containsSpoilers: false,
          ...data,
        },
      });

    it('shows only public reviews of shown books, also to the owner', async () => {
      const owner = await reader();
      const shown = await review(owner, await book(owner, { rating: 90 }));
      await review(owner, await book(owner), { visibility: 'PRIVATE' });
      await review(owner, await book(owner, { hiddenFromProfile: true }));
      await review(owner, await book(owner, { archivedAt: new Date() }));

      for (const viewer of [undefined, owner]) {
        const { items } = await list(owner, viewer);
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({ id: shown.id, rating: 90, containsSpoilers: false });
      }
    });

    it('is closed on a private profile except to approved followers', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const friend = await reader();
      const stranger = await reader();
      await follow(friend, owner);
      const requester = await reader();
      await ask(requester, owner);
      await review(owner, await book(owner));

      expectProblem(await get(`${owner.username}/reviews`), 403, 'FORBIDDEN');
      expectProblem(await get(`${owner.username}/reviews`, stranger), 403, 'FORBIDDEN');
      expectProblem(await get(`${owner.username}/reviews`, requester), 403, 'FORBIDDEN');
      expect((await list(owner, friend)).items).toHaveLength(1);
      expect((await list(owner, owner)).items).toHaveLength(1);
    });

    it('pages newest first, without repeats between reviews of the same instant', async () => {
      const owner = await reader();
      const createdAt = new Date('2026-02-01T00:00:00Z');
      const ids = [];
      for (let i = 0; i < 3; i++) {
        ids.push((await review(owner, await book(owner), { createdAt })).id);
      }

      const first = await list(owner, undefined, '?limit=2');
      const rest = await list(owner, undefined, `?limit=2&cursor=${first.nextCursor}`);

      expect([...first.items, ...rest.items].map((item) => item.id).sort()).toEqual(ids.sort());
      expect(rest.nextCursor).toBeNull();
    });
  });

  describe('highlights tab', () => {
    type Level = 'INHERIT' | 'PUBLIC' | 'PRIVATE';

    const list = async (owner: Reader, viewer?: Reader, query = '') => {
      const res = await get(`${owner.username}/highlights${query}`, viewer).expect(200);
      return profileHighlightsResponseSchema.parse(res.body);
    };

    const annotate = (
      owner: Reader,
      saved: { id: string },
      data: Partial<Prisma.AnnotationUncheckedCreateInput> = {},
    ) =>
      prisma.annotation.create({
        data: {
          id: uuidv7(),
          userId: owner.id,
          userBookId: saved.id,
          type: 'HIGHLIGHT',
          page: 12,
          text: unique(),
          visibility: 'PUBLIC',
          ...data,
        },
      });

    const note = (owner: Reader, annotationId: string, visibility: Level, createdAt?: Date) =>
      prisma.note.create({
        data: {
          id: uuidv7(),
          userId: owner.id,
          annotationId,
          body: visibility,
          visibility,
          ...(createdAt ? { createdAt } : {}),
        },
      });

    it.each([
      // item, book, user default, shown
      ['PUBLIC', 'PRIVATE', 'PRIVATE', true],
      ['PRIVATE', 'PUBLIC', 'PUBLIC', false],
      ['INHERIT', 'PUBLIC', 'PRIVATE', true],
      ['INHERIT', 'PRIVATE', 'PUBLIC', false],
      ['INHERIT', 'INHERIT', 'PUBLIC', true],
      ['INHERIT', 'INHERIT', 'PRIVATE', false],
    ] as const)(
      'resolves item %s, book %s, user %s to shown=%s',
      async (item, bookLevel, userDefault, shown) => {
        const owner = await reader({ defaultAnnotationVisibility: userDefault });
        const saved = await book(owner, { annotationVisibility: bookLevel });
        await annotate(owner, saved, { visibility: item });

        expect((await list(owner)).items).toHaveLength(shown ? 1 : 0);
        expect((await list(owner, owner)).items).toHaveLength(shown ? 1 : 0);
      },
    );

    it('leaves out bookmarks and the highlights of hidden and archived books', async () => {
      const owner = await reader();
      await annotate(owner, await book(owner), { type: 'BOOKMARK', text: null });
      await annotate(owner, await book(owner, { hiddenFromProfile: true }));
      await annotate(owner, await book(owner, { archivedAt: new Date() }));

      expect((await list(owner)).items).toEqual([]);
      expect((await list(owner, owner)).items).toEqual([]);
    });

    it('shows only public notes, oldest first, and none of a private highlight', async () => {
      const owner = await reader();
      const saved = await book(owner);
      const shown = await annotate(owner, saved);
      const hidden = await annotate(owner, saved, { visibility: 'PRIVATE' });
      await note(owner, shown.id, 'INHERIT', new Date('2026-01-02T00:00:00Z'));
      await note(owner, shown.id, 'PUBLIC', new Date('2026-01-01T00:00:00Z'));
      await note(owner, shown.id, 'PRIVATE');
      const orphan = await note(owner, hidden.id, 'PUBLIC');

      const { items } = await list(owner);

      expect(items.map((item) => item.id)).toEqual([shown.id]);
      expect(items[0]?.notes.map((n) => n.body)).toEqual(['PUBLIC', 'INHERIT']);
      expect(JSON.stringify(items)).not.toContain(orphan.id);
    });

    it('is closed on a private profile except to approved followers', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const friend = await reader();
      const requester = await reader();
      const stranger = await reader();
      await follow(friend, owner);
      await ask(requester, owner);
      await annotate(owner, await book(owner));

      expectProblem(await get(`${owner.username}/highlights`), 403, 'FORBIDDEN');
      expectProblem(await get(`${owner.username}/highlights`, requester), 403, 'FORBIDDEN');
      expectProblem(await get(`${owner.username}/highlights`, stranger), 403, 'FORBIDDEN');
      expect((await list(owner, friend)).items).toHaveLength(1);
      expect((await list(owner, owner)).items).toHaveLength(1);
    });

    it('pages newest first without repeats or gaps', async () => {
      const owner = await reader();
      const saved = await book(owner);
      const ids = [];
      for (const day of [1, 2, 3]) {
        const createdAt = new Date(`2026-01-0${day}T00:00:00Z`);
        ids.push((await annotate(owner, saved, { createdAt })).id);
      }

      const first = await list(owner, undefined, '?limit=2');
      const rest = await list(owner, undefined, `?limit=2&cursor=${first.nextCursor}`);

      expect([...first.items, ...rest.items].map((item) => item.id)).toEqual(ids.reverse());
      expect(rest.nextCursor).toBeNull();
    });
  });

  describe('library tab', () => {
    const list = async (owner: Reader, viewer?: Reader, query = '') => {
      const res = await get(`${owner.username}/library${query}`, viewer).expect(200);
      return profileLibraryResponseSchema.parse(res.body);
    };

    it('is closed on a private profile except to the owner and approved followers', async () => {
      const owner = await reader({ profileVisibility: 'PRIVATE' });
      const stranger = await reader();
      const requester = await reader();
      const friend = await reader();
      await ask(requester, owner);
      await follow(friend, owner);
      await book(owner);

      for (const viewer of [undefined, stranger, requester]) {
        expectProblem(await get(`${owner.username}/library`, viewer), 403, 'FORBIDDEN');
      }
      expect((await list(owner, owner)).items).toHaveLength(1);
      expect((await list(owner, friend)).items).toHaveLength(1);
    });

    it('404s for an unknown username', async () => {
      for (const tab of ['library', 'reviews', 'highlights']) {
        expectProblem(await get(`${TAG}_nobody/${tab}`), 404, 'NOT_FOUND');
      }
    });

    it('leaves hidden and archived books out, also for the owner', async () => {
      const owner = await reader();
      await book(owner, { status: 'READ', rating: 80 }, '2025-05-01');
      await book(owner, { hiddenFromProfile: true });
      await book(owner, { archivedAt: new Date() });

      for (const viewer of [undefined, owner]) {
        const body = await list(owner, viewer);
        expect(body.items).toHaveLength(1);
        expect(body.items[0]).toMatchObject({ status: 'READ', rating: 80, readCount: 1 });
        expect(body.items[0]).not.toHaveProperty('tags');
        expect(body.counts).toMatchObject({ ALL: 1, READ: 1, WANT_TO_READ: 0 });
      }
    });

    it('filters by status without changing the counts and pages newest first', async () => {
      const owner = await reader();
      const books = [];
      for (const day of [1, 2, 3]) {
        books.push(await book(owner, { addedAt: new Date(`2026-01-0${day}T00:00:00Z`) }));
      }
      await book(owner, { status: 'READING', addedAt: new Date('2025-01-01T00:00:00Z') });

      const first = await list(owner, undefined, '?status=WANT_TO_READ&limit=2');
      const rest = await list(
        owner,
        undefined,
        `?status=WANT_TO_READ&limit=2&cursor=${first.nextCursor}`,
      );

      expect([...first.items, ...rest.items].map((item) => item.workRef)).toEqual(
        books.map((b) => b.workId).reverse(),
      );
      expect(rest.nextCursor).toBeNull();
      expect(first.counts).toMatchObject({ ALL: 4, WANT_TO_READ: 3, READING: 1 });
    });

    it('rejects a bad cursor and a bad query', async () => {
      const owner = await reader();
      expectProblem(await get(`${owner.username}/library?cursor=nope`), 400, 'INVALID_CURSOR');
      expectProblem(await get(`${owner.username}/library?limit=61`), 400, 'VALIDATION_ERROR');
    });
  });
});
