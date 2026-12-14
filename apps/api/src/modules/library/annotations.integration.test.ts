import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  addToLibraryResponseSchema,
  type Annotation,
  annotationListSchema,
  annotationSchema,
  type BookStatus,
  problemSchema,
} from '@verso/shared';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { CATALOG_PROVIDER, type CatalogProvider } from '../../infra/catalog/catalog-provider.js';
import { InMemoryCatalogProvider } from '../../infra/catalog/in-memory-catalog.provider.js';
import { EMAIL_PROVIDER, type EmailProvider } from '../../infra/email/email.provider.js';
import { InMemoryEmailProvider } from '../../infra/email/in-memory-email.provider.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { setupApp } from '../../setup-app.js';

process.env['BETTER_AUTH_SECRET'] ??= 'test-secret-test-secret-test-secret';
process.env['BETTER_AUTH_URL'] ??= 'http://localhost:3000';
process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';
process.env['AUTH_RATE_LIMIT_ENABLED'] = 'false';

const ORIGIN = 'http://localhost:3000';
const EMAIL_DOMAIN = '@annotations-test.local';
const PASSWORD = 'correct horse battery';
const TAG = `an${Date.now().toString(36)}`;
// Open Library keys no other test file uses, because the columns are unique across the database.
const SEED = `${Date.now()}8`;

let counter = 0;
const uniqueEmail = (): string => `user${Date.now()}-${counter++}${EMAIL_DOMAIN}`;
const uniqueKey = (suffix: 'W' | 'M') => `OL${SEED}${counter++}${suffix}`;

describe('annotations (HTTP, real Postgres, fake provider)', () => {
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

  const send = (method: 'get' | 'post' | 'patch' | 'delete', path: string, cookie: string) => {
    const req = request(server)[method](`/api${path}`).set('Origin', ORIGIN);
    return cookie ? req.set('Cookie', cookie) : req;
  };

  /** An Open Library work the fake knows, with one edition of `pageCount` pages. */
  const olWork = (pageCount: number | null = 300) => {
    const key = uniqueKey('W');
    const editionKey = uniqueKey('M');
    fake
      .addWork({
        olWorkKey: key,
        title: `${TAG} work`,
        subtitle: null,
        description: null,
        firstPublishYear: 1955,
        coverUrl: null,
        authorKeys: [],
        subjects: ['Fiction'],
      })
      .addEdition({
        olEditionKey: editionKey,
        olWorkKey: key,
        title: `${TAG} edition`,
        isbn10: null,
        isbn13: null,
        publisher: null,
        publishYear: 1955,
        language: 'es',
        pageCount,
        format: 'PAPERBACK',
        coverUrl: null,
        translatedFrom: null,
      });
    return { key, ref: `ol:${key}`, editionRef: `ol:${editionKey}` };
  };

  /** A signed-in user with one book in the library. */
  const saved = async (
    status: BookStatus = 'READING',
    pageCount: number | null = 300,
    tz = 'UTC',
  ) => {
    const session = await createSession(tz);
    const work = olWork(pageCount);
    const res = await send('post', '/v1/library', session.cookie)
      .send({ workRef: work.ref, editionRef: work.editionRef, status })
      .expect(201);
    const { userBookId } = addToLibraryResponseSchema.parse(res.body);
    return { ...session, userBookId, work };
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

  type Book = { cookie: string; id: string; userBookId: string };

  const add = async (book: Book, body: object): Promise<Annotation> => {
    const res = await send('post', `/v1/library/${book.userBookId}/annotations`, book.cookie)
      .send(body)
      .expect(201);
    return annotationSchema.parse(res.body);
  };

  const highlight = (book: Book, page: number, text = 'A line.') =>
    add(book, { type: 'HIGHLIGHT', text, page });

  const list = async (book: Book, query = '') => {
    const res = await send(
      'get',
      `/v1/library/${book.userBookId}/annotations${query}`,
      book.cookie,
    ).expect(200);
    return annotationListSchema.parse(res.body);
  };

  const count = (book: Book) => prisma.annotation.count({ where: { userBookId: book.userBookId } });

  describe('create and list', () => {
    it('stores both the page and the percent, ordered by position', async () => {
      const book = await saved();
      await highlight(book, 150, '  Middle.  ');
      await add(book, { type: 'BOOKMARK', percentBp: 1000 });

      const { items, nextCursor } = await list(book);

      expect(nextCursor).toBeNull();
      expect(items.map((item) => [item.type, item.page, item.percentBp, item.text])).toEqual([
        ['BOOKMARK', 30, 1000, null],
        ['HIGHLIGHT', 150, 5000, 'Middle.'],
      ]);
    });

    it('is percent only without a page count', async () => {
      const book = await saved('READING', null);
      const created = await add(book, { type: 'BOOKMARK', percentBp: 2500 });
      expect(created).toMatchObject({ page: null, percentBp: 2500 });

      const res = await send(
        'post',
        `/v1/library/${book.userBookId}/annotations`,
        book.cookie,
      ).send({ type: 'BOOKMARK', page: 3 });
      expectProblem(res, 422, 'PAGE_COUNT_UNKNOWN');
    });

    it('rejects a page past the end and an invalid body, writing nothing', async () => {
      const book = await saved();
      const post = (body: object) =>
        send('post', `/v1/library/${book.userBookId}/annotations`, book.cookie).send(body);

      expectProblem(await post({ type: 'BOOKMARK', page: 301 }), 422, 'PROGRESS_OUT_OF_RANGE');
      for (const body of [
        { type: 'HIGHLIGHT', page: 1 },
        { type: 'BOOKMARK', page: 1, text: 'x' },
        { type: 'HIGHLIGHT', page: 1, text: 'a'.repeat(5001) },
        { type: 'BOOKMARK' },
      ]) {
        expectProblem(await post(body), 400, 'VALIDATION_ERROR');
      }
      expect(await count(book)).toBe(0);
    });

    it('pages with the cursor without skipping ties', async () => {
      const book = await saved();
      const ids = [];
      for (const page of [10, 10, 10, 20, 5]) ids.push((await highlight(book, page)).id);

      const seen: string[] = [];
      let query = '?limit=2';
      for (;;) {
        const page = await list(book, query);
        seen.push(...page.items.map((item) => item.id));
        if (!page.nextCursor) break;
        query = `?limit=2&cursor=${page.nextCursor}`;
      }
      expect(seen).toEqual([ids[4], ids[0], ids[1], ids[2], ids[3]]);

      const bad = await send(
        'get',
        `/v1/library/${book.userBookId}/annotations?cursor=nope`,
        book.cookie,
      );
      expectProblem(bad, 400, 'INVALID_CURSOR');
    });
  });

  describe('a book never started', () => {
    it('is 422 ANNOTATION_NOT_ALLOWED for a new highlight or bookmark', async () => {
      const book = await saved('WANT_TO_READ');
      for (const body of [
        { type: 'HIGHLIGHT', text: 'A line', page: 3 },
        { type: 'BOOKMARK', page: 3 },
      ]) {
        const res = await send('post', `/v1/library/${book.userBookId}/annotations`, book.cookie)
          .send(body)
          .expect(422);
        expect(problemSchema.parse(res.body).code).toBe('ANNOTATION_NOT_ALLOWED');
      }
      expect(await prisma.annotation.count({ where: { userBookId: book.userBookId } })).toBe(0);
    });
  });

  describe('edit and delete', () => {
    it('edits the text, the position and the visibility', async () => {
      const book = await saved();
      const created = await highlight(book, 30);

      const res = await send('patch', `/v1/annotations/${created.id}`, book.cookie)
        .send({ text: 'Better.', percentBp: 9000, visibility: 'PUBLIC' })
        .expect(200);

      expect(annotationSchema.parse(res.body)).toMatchObject({
        text: 'Better.',
        page: 270,
        percentBp: 9000,
        visibility: 'PUBLIC',
        effective: { visibility: 'PUBLIC', source: 'ITEM' },
      });
    });

    it('refuses text on a bookmark', async () => {
      const book = await saved();
      const bookmark = await add(book, { type: 'BOOKMARK', page: 1 });
      const res = await send('patch', `/v1/annotations/${bookmark.id}`, book.cookie).send({
        text: 'x',
      });
      expectProblem(res, 422, 'ANNOTATION_TEXT_NOT_ALLOWED');
    });

    it('deletes it', async () => {
      const book = await saved();
      const created = await highlight(book, 30);
      await send('delete', `/v1/annotations/${created.id}`, book.cookie).expect(204);
      expect(await count(book)).toBe(0);
      const again = await send('delete', `/v1/annotations/${created.id}`, book.cookie);
      expectProblem(again, 404, 'NOT_FOUND');
    });
  });

  describe('notes', () => {
    const addNote = async (book: Book, annotationId: string, body: object) => {
      const res = await send('post', `/v1/annotations/${annotationId}/notes`, book.cookie)
        .send(body)
        .expect(201);
      return annotationSchema.parse(res.body);
    };

    it('adds several notes, edits one and deletes one', async () => {
      const book = await saved();
      const created = await highlight(book, 30);
      await addNote(book, created.id, { body: 'First.\n\nSecond line.' });
      const two = await addNote(book, created.id, { body: 'Other.' });
      expect(two.notes.map((note) => note.body)).toEqual(['First.\n\nSecond line.', 'Other.']);
      const [first, other] = two.notes;

      const edited = await send('patch', `/v1/notes/${first?.id}`, book.cookie)
        .send({ body: 'Changed.' })
        .expect(200);
      expect(annotationSchema.parse(edited.body).notes[0]?.body).toBe('Changed.');

      await send('delete', `/v1/notes/${other?.id}`, book.cookie).expect(204);
      expect((await list(book)).items[0]?.notes).toHaveLength(1);
    });

    it('inherits from its annotation and can override it', async () => {
      const book = await saved();
      const created = await highlight(book, 30);
      await send('patch', `/v1/annotations/${created.id}`, book.cookie)
        .send({ visibility: 'PUBLIC' })
        .expect(200);

      const withNote = await addNote(book, created.id, { body: 'x' });
      expect(withNote.notes[0]?.effective).toEqual({ visibility: 'PUBLIC', source: 'ANNOTATION' });

      const res = await send('patch', `/v1/notes/${withNote.notes[0]?.id}`, book.cookie)
        .send({ visibility: 'PRIVATE' })
        .expect(200);
      expect(annotationSchema.parse(res.body).notes[0]?.effective).toEqual({
        visibility: 'PRIVATE',
        source: 'ITEM',
      });
    });

    it('answers 400 to a blank or too long note', async () => {
      const book = await saved();
      const created = await highlight(book, 30);
      for (const body of ['   ', 'a'.repeat(20_001)]) {
        const res = await send('post', `/v1/annotations/${created.id}/notes`, book.cookie).send({
          body,
        });
        expectProblem(res, 400, 'VALIDATION_ERROR');
      }
    });

    it('takes a note of the longest length', async () => {
      const book = await saved();
      const created = await highlight(book, 30);
      const noted = await addNote(book, created.id, { body: '\u6f22'.repeat(20_000) });
      expect(noted.notes[0]?.body).toHaveLength(20_000);
    });

    it('answers 401 without a session and 404 to another user or for an archived book', async () => {
      const book = await saved();
      const created = await highlight(book, 30);
      const noted = await addNote(book, created.id, { body: 'x' });
      const noteId = noted.notes[0]?.id;
      const other = await createSession();
      const expectAll = async (cookie: string, status: number, code: string) => {
        for (const [method, path] of [
          ['post', `/v1/annotations/${created.id}/notes`],
          ['patch', `/v1/notes/${noteId}`],
          ['delete', `/v1/notes/${noteId}`],
        ] as const) {
          const req = send(method, path, cookie);
          expectProblem(await (method === 'delete' ? req : req.send({ body: 'y' })), status, code);
        }
      };

      await expectAll('', 401, 'UNAUTHENTICATED');
      await expectAll(other.cookie, 404, 'NOT_FOUND');
      expect((await list(book)).items).toEqual([noted]);

      await send('post', `/v1/library/${book.userBookId}/archive`, book.cookie).expect(200);
      await expectAll(book.cookie, 404, 'NOT_FOUND');
    });
  });

  describe('edition change', () => {
    it('keeps the percent and recomputes the page', async () => {
      const book = await saved('READING', 300);
      await highlight(book, 150);
      await add(book, { type: 'BOOKMARK', page: 30 });
      const change = async (pageCount: number | null) => {
        const editionKey = uniqueKey('M');
        fake.addEdition({
          olEditionKey: editionKey,
          olWorkKey: book.work.key,
          title: `${TAG} other`,
          isbn10: null,
          isbn13: null,
          publisher: null,
          publishYear: 1960,
          language: 'es',
          pageCount,
          format: 'PAPERBACK',
          coverUrl: null,
          translatedFrom: null,
        });
        // The edition list is cached: a new edition needs the cache gone.
        await prisma.externalCache.deleteMany({ where: { key: { contains: book.work.key } } });
        await send('patch', `/v1/library/${book.userBookId}`, book.cookie)
          .send({ editionRef: `ol:${editionKey}` })
          .expect(200);
        return (await list(book)).items.map((item) => [item.page, item.percentBp]);
      };

      expect(await change(500)).toEqual([
        [50, 1000],
        [250, 5000],
      ]);
      expect(await change(null)).toEqual([
        [null, 1000],
        [null, 5000],
      ]);
    });
  });

  describe('inherited visibility', () => {
    it('follows the book, then the account', async () => {
      const book = await saved();
      await prisma.user.update({
        where: { id: book.id },
        data: { defaultAnnotationVisibility: 'PRIVATE' },
      });
      const created = await highlight(book, 30);
      expect(created.effective).toEqual({ visibility: 'PRIVATE', source: 'USER' });

      await send('patch', `/v1/library/${book.userBookId}`, book.cookie)
        .send({ annotationVisibility: 'PUBLIC' })
        .expect(200);
      const [item] = (await list(book)).items;
      expect(item?.effective).toEqual({ visibility: 'PUBLIC', source: 'BOOK' });
      expect(item?.inherited).toEqual({ visibility: 'PUBLIC', source: 'BOOK' });
    });
  });

  describe('access', () => {
    const routes = (book: Book, id: string) =>
      [
        ['get', `/v1/library/${book.userBookId}/annotations`, undefined],
        ['post', `/v1/library/${book.userBookId}/annotations`, { type: 'BOOKMARK', page: 1 }],
        ['patch', `/v1/annotations/${id}`, { visibility: 'PUBLIC' }],
        ['delete', `/v1/annotations/${id}`, undefined],
      ] as const;

    const expectAll = async (
      book: Book,
      id: string,
      cookie: string,
      status: number,
      code: string,
    ) => {
      for (const [method, path, body] of routes(book, id)) {
        const req = send(method, path, cookie);
        expectProblem(await (body ? req.send(body) : req), status, code);
      }
    };

    it('answers 401 without a session and 404 to another user, writing nothing', async () => {
      const book = await saved();
      const created = await highlight(book, 30);
      const other = await createSession();

      await expectAll(book, created.id, '', 401, 'UNAUTHENTICATED');
      await expectAll(book, created.id, other.cookie, 404, 'NOT_FOUND');

      expect((await list(book)).items).toEqual([created]);
    });

    it('answers 404 for an archived book', async () => {
      const book = await saved();
      const created = await highlight(book, 30);
      await send('post', `/v1/library/${book.userBookId}/archive`, book.cookie).expect(200);

      await expectAll(book, created.id, book.cookie, 404, 'NOT_FOUND');
      expect(await count(book)).toBe(1);
    });
  });
});
