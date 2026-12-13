import 'reflect-metadata';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { NestFactory } from '@nestjs/core';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { CatalogUnavailableError } from '../../infra/catalog/catalog-errors.js';
import {
  CATALOG_PROVIDER,
  type CatalogProvider,
  type WorkSearchResult,
} from '../../infra/catalog/catalog-provider.js';
import { InMemoryCatalogProvider } from '../../infra/catalog/in-memory-catalog.provider.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { LibraryImportService } from '../library/library-import.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { UsersService } from '../users/users.service.js';
import { searchQuery } from './domain/book-matcher.js';
import type { GoodreadsRow } from './domain/goodreads-csv-parser.js';
import type { ShelfMapping } from './domain/shelf-mapper.js';
import { ImportRunner, STALE_AFTER_MS } from './import-runner.js';
import { ImportsRepository } from './imports.repository.js';

process.env['BETTER_AUTH_SECRET'] ??= 'test-secret-test-secret-test-secret';
process.env['BETTER_AUTH_URL'] ??= 'http://localhost:3000';
process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';

const TAG = `ir${Date.now().toString(36)}`;
const SEED = `${Date.now()}9`;
let counter = 0;
const uniqueKey = (suffix: 'W' | 'M') => `OL${SEED}${counter++}${suffix}`;
const isbn = () => `97${String(Date.now()).slice(-6)}${String(counter++).padStart(5, '0')}`;

const MAPPING: ShelfMapping = {
  read: { kind: 'STATUS', status: 'READ' },
  'to-read': { kind: 'STATUS', status: 'WANT_TO_READ' },
  'currently-reading': { kind: 'STATUS', status: 'READING' },
  favorites: { kind: 'TAG' },
};

describe('ImportRunner (real Postgres, fake provider)', () => {
  let prisma: PrismaService;
  let runner: ImportRunner;
  let repo: ImportsRepository;
  let library: LibraryImportService;
  let notifications: NotificationsService;
  let provider: CatalogProvider;
  let close: () => Promise<void>;
  const fake = new InMemoryCatalogProvider();
  const sleep = vi.fn<(ms: number) => Promise<void>>(() => Promise.resolve());

  const book = (title: string, author = 'Test Author') => {
    const workKey = uniqueKey('W');
    const editionKey = uniqueKey('M');
    const code = isbn();
    fake
      .addWork({
        olWorkKey: workKey,
        title,
        subtitle: null,
        description: null,
        firstPublishYear: 2000,
        coverUrl: null,
        authorKeys: [],
        subjects: [],
      })
      .addEdition({
        olEditionKey: editionKey,
        olWorkKey: workKey,
        title,
        isbn10: null,
        isbn13: code,
        publisher: null,
        publishYear: 2000,
        language: 'en',
        pageCount: 100,
        format: 'PAPERBACK',
        coverUrl: null,
        translatedFrom: null,
      });
    return { workKey, isbn: code, title, author };
  };

  const searchable = (
    found: { workKey: string; title: string },
    authors: string[],
  ): WorkSearchResult => ({
    olWorkKey: found.workKey,
    title: found.title,
    authors: authors.map((name, i) => ({ olAuthorKey: `OLA${i}A`, name })),
    firstPublishYear: 2000,
    coverUrl: null,
    editionCount: 1,
    languages: ['en'],
  });

  const row = (line: number, overrides: Partial<GoodreadsRow> = {}): GoodreadsRow => ({
    line,
    title: `${TAG} row ${line}`,
    author: 'Test Author',
    isbn10: null,
    isbn13: null,
    rating: 0,
    exclusiveShelf: 'read',
    shelves: [],
    dateRead: '2024-03-01',
    dateAdded: null,
    readCount: 1,
    review: null,
    pageCount: null,
    ...overrides,
  });

  const newUser = () =>
    prisma.user.create({
      data: { id: uuidv7(), email: `${TAG}-${uuidv7()}@example.com`, name: `${TAG} user` },
    });

  /** A job in `QUEUED` with one `PENDING` item per row. */
  const queueJob = async (
    userId: string,
    rows: GoodreadsRow[],
    mapping: ShelfMapping | null = MAPPING,
  ) => {
    const id = uuidv7();
    await prisma.importJob.create({
      data: {
        id,
        userId,
        source: 'GOODREADS',
        status: 'QUEUED',
        detectedShelves: [],
        shelfMapping: mapping === null ? undefined : mapping,
        totalRows: rows.length,
      },
    });
    await prisma.importItem.createMany({
      data: rows.map((r) => ({
        id: uuidv7(),
        importJobId: id,
        rowIndex: r.line,
        raw: r as unknown as object,
      })),
    });
    return id;
  };

  const items = (importJobId: string) =>
    prisma.importItem.findMany({ where: { importJobId }, orderBy: { rowIndex: 'asc' } });
  const job = (id: string) => prisma.importJob.findUniqueOrThrow({ where: { id } });
  const finished = (userId: string) =>
    prisma.notification.findMany({ where: { userId, type: 'IMPORT_FINISHED' } });

  const clean = async () => {
    await prisma.user.deleteMany({ where: { name: { startsWith: TAG } } });
    await prisma.work.deleteMany({ where: { title: { startsWith: TAG } } });
  };

  beforeAll(async () => {
    const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
    prisma = app.get(PrismaService);
    repo = app.get(ImportsRepository);
    library = app.get(LibraryImportService);
    notifications = app.get(NotificationsService);
    provider = app.get<CatalogProvider>(CATALOG_PROVIDER);
    provider.searchWorks = (q, page) => fake.searchWorks(q, page);
    provider.getWork = (key) => fake.getWork(key);
    provider.listEditions = (key, opts) => fake.listEditions(key, opts);
    provider.getEditionByIsbn = (code) => fake.getEditionByIsbn(code);
    provider.getAuthor = (key) => fake.getAuthor(key);
    runner = new ImportRunner(
      repo,
      library,
      app.get(UsersService),
      provider,
      app.get(EventEmitter2),
      0,
      sleep,
    );
    close = () => app.close();
    await clean();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    sleep.mockClear();
    sleep.mockImplementation(() => Promise.resolve());
    await clean();
  });

  afterAll(async () => {
    await close();
  });

  it('imports by ISBN and by strict search, sends the rest to review, then completes and notifies', async () => {
    const user = await newUser();
    const byIsbn = book(`${TAG} By Isbn`);
    const bySearch = book(`${TAG} By Search`, 'Ana Searcher');
    const wrongAuthor = book(`${TAG} Wrong Author`, 'Real Author');
    const nothing = `${TAG} Nothing Found`;
    const searchRow = row(2, { title: bySearch.title, author: 'Ana Searcher' });
    const wrongRow = row(3, { title: wrongAuthor.title, author: 'Someone Else' });
    fake.addQueryResults(searchQuery(searchRow), [searchable(bySearch, ['Ana Searcher'])]);
    fake.addQueryResults(searchQuery(wrongRow), [searchable(wrongAuthor, ['Real Author'])]);
    const searchSpy = vi.spyOn(provider, 'searchWorks');
    const importId = await queueJob(user.id, [
      row(1, { title: byIsbn.title, isbn13: byIsbn.isbn, rating: 4, review: 'Great' }),
      searchRow,
      wrongRow,
      row(4, { title: nothing }),
    ]);

    await runner.run(importId);

    const stored = await items(importId);
    expect(stored.map((i) => [i.rowIndex, i.status, i.message])).toEqual([
      [1, 'IMPORTED', null],
      [2, 'IMPORTED', null],
      [3, 'NEEDS_REVIEW', 'NO_MATCH'],
      [4, 'NEEDS_REVIEW', 'NO_MATCH'],
    ]);
    // The ISBN row needed no title search.
    expect(searchSpy).toHaveBeenCalledTimes(3);
    expect(stored.filter((i) => i.userBookId !== null).map((i) => i.rowIndex)).toEqual([1, 2]);
    expect(await job(importId)).toMatchObject({
      status: 'COMPLETED',
      processedRows: 4,
      importedCount: 2,
      needsReviewCount: 2,
      error: null,
    });
    expect((await job(importId)).finishedAt).not.toBeNull();
    expect((await job(importId)).heartbeatAt).not.toBeNull();
    const books = await prisma.userBook.findMany({
      where: { userId: user.id },
      include: { review: true, work: true },
    });
    expect(books).toHaveLength(2);
    expect(books.find((b) => b.rating === 80)?.review?.visibility).toBe('PRIVATE');
    // Works of rows that need review are never saved.
    expect(await prisma.work.count({ where: { olWorkKey: wrongAuthor.workKey } })).toBe(0);
    const notes = await finished(user.id);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ actorId: null, data: { importId } });
  });

  it('skips a book already in the library and drops the rating of a book not read', async () => {
    const user = await newUser();
    const owned = book(`${TAG} Owned`);
    const wanted = book(`${TAG} Wanted`);
    const first = await queueJob(user.id, [
      row(1, { title: owned.title, isbn13: owned.isbn, rating: 2 }),
    ]);
    await runner.run(first);
    const second = await queueJob(user.id, [
      row(1, { title: owned.title, isbn13: owned.isbn, rating: 5 }),
      row(2, {
        title: wanted.title,
        isbn13: wanted.isbn,
        exclusiveShelf: 'to-read',
        rating: 5,
        dateRead: null,
      }),
    ]);
    await runner.run(second);

    expect((await items(second)).map((i) => [i.status, i.message])).toEqual([
      ['SKIPPED', 'ALREADY_IN_LIBRARY'],
      ['IMPORTED', 'RATING_IGNORED'],
    ]);
    expect(await job(second)).toMatchObject({
      processedRows: 2,
      importedCount: 1,
      needsReviewCount: 0,
    });
    const ownedBook = await prisma.userBook.findFirstOrThrow({
      where: { userId: user.id, work: { title: owned.title } },
    });
    expect(ownedBook.rating).toBe(40);
  });

  it('sends a row to review after three failed provider tries and goes on with the others', async () => {
    const user = await newUser();
    const down = book(`${TAG} Down`);
    const up = book(`${TAG} Up`);
    const original = provider.getEditionByIsbn.bind(provider);
    provider.getEditionByIsbn = (code) =>
      code === down.isbn ? Promise.reject(new CatalogUnavailableError()) : original(code);
    try {
      const importId = await queueJob(user.id, [
        row(1, { title: down.title, isbn13: down.isbn }),
        row(2, { title: up.title, isbn13: up.isbn }),
      ]);
      await runner.run(importId);

      expect((await items(importId)).map((i) => [i.status, i.message])).toEqual([
        ['NEEDS_REVIEW', 'PROVIDER_UNAVAILABLE'],
        ['IMPORTED', null],
      ]);
      expect(sleep.mock.calls.filter(([ms]) => ms === 5000)).toHaveLength(2);
      expect((await job(importId)).status).toBe('COMPLETED');
    } finally {
      provider.getEditionByIsbn = original;
    }
  });

  it('sends a row that throws to review and still completes the job', async () => {
    const user = await newUser();
    const bad = book(`${TAG} Bad`);
    const good = book(`${TAG} Good`);
    const original = library.addImportedBook.bind(library);
    vi.spyOn(library, 'addImportedBook').mockImplementation((u, b) =>
      b.workRef.endsWith(bad.workKey) ? Promise.reject(new Error('boom')) : original(u, b),
    );
    const importId = await queueJob(user.id, [
      row(1, { title: bad.title, isbn13: bad.isbn }),
      row(2, { title: good.title, isbn13: good.isbn }),
    ]);
    await runner.run(importId);

    expect((await items(importId)).map((i) => [i.status, i.message])).toEqual([
      ['NEEDS_REVIEW', 'IMPORT_ERROR'],
      ['IMPORTED', null],
    ]);
    expect((await job(importId)).status).toBe('COMPLETED');
  });

  it('fails a job with no mapping and sends no notification', async () => {
    const user = await newUser();
    const importId = await queueJob(user.id, [row(1)], null);
    await runner.run(importId);
    expect(await job(importId)).toMatchObject({ status: 'FAILED', error: 'MAPPING_MISSING' });
    expect((await items(importId))[0]?.status).toBe('PENDING');
    expect(await finished(user.id)).toHaveLength(0);
  });

  it('continues from the first pending row after a stop, with no duplicates', async () => {
    const user = await newUser();
    const books = Array.from({ length: 6 }, (_, i) => book(`${TAG} Resume ${i}`));
    const importId = await queueJob(
      user.id,
      books.map((b, i) => row(i + 1, { title: b.title, isbn13: b.isbn })),
    );
    // The row pause is 0 in this runner, so stop through a runner that pauses and throws.
    let calls = 0;
    const stopping = new ImportRunner(
      repo,
      library,
      (runner as unknown as { users: UsersService }).users,
      provider,
      (runner as unknown as { events: EventEmitter2 }).events,
      1,
      () => (++calls === 4 ? Promise.reject(new Error('API went to sleep')) : Promise.resolve()),
    );
    await expect(stopping.run(importId)).rejects.toThrow('API went to sleep');
    expect(await job(importId)).toMatchObject({ status: 'RUNNING', processedRows: 4 });
    expect(await finished(user.id)).toHaveLength(0);

    // Fresh heartbeat: nobody else may take it yet.
    await runner.run(importId);
    expect((await job(importId)).processedRows).toBe(4);

    await prisma.importJob.update({
      where: { id: importId },
      data: { heartbeatAt: new Date(Date.now() - STALE_AFTER_MS - 1000) },
    });
    await runner.run(importId);

    expect(await job(importId)).toMatchObject({
      status: 'COMPLETED',
      processedRows: 6,
      importedCount: 6,
    });
    expect(await prisma.userBook.count({ where: { userId: user.id } })).toBe(6);
    expect(await finished(user.id)).toHaveLength(1);
  });

  it('ends quietly when the account is deleted while it runs', async () => {
    const user = await newUser();
    const books = Array.from({ length: 3 }, (_, i) => book(`${TAG} Gone ${i}`));
    const importId = await queueJob(
      user.id,
      books.map((b, i) => row(i + 1, { title: b.title, isbn13: b.isbn })),
    );
    const deleting = new ImportRunner(
      repo,
      library,
      (runner as unknown as { users: UsersService }).users,
      provider,
      (runner as unknown as { events: EventEmitter2 }).events,
      1,
      async () => {
        await prisma.user.deleteMany({ where: { id: user.id } });
      },
    );

    await expect(deleting.run(importId)).resolves.toBeUndefined();
    expect(await prisma.importJob.findUnique({ where: { id: importId } })).toBeNull();
    expect(await finished(user.id)).toHaveLength(0);
  });

  it('lets one of two parallel workers process the job, and notifies once', async () => {
    const user = await newUser();
    const books = Array.from({ length: 5 }, (_, i) => book(`${TAG} Parallel ${i}`));
    const importId = await queueJob(
      user.id,
      books.map((b, i) => row(i + 1, { title: b.title, isbn13: b.isbn })),
    );
    await Promise.all([runner.run(importId), runner.run(importId)]);
    expect(await job(importId)).toMatchObject({
      status: 'COMPLETED',
      processedRows: 5,
      importedCount: 5,
    });
    expect(await prisma.userBook.count({ where: { userId: user.id } })).toBe(5);
    expect(await finished(user.id)).toHaveLength(1);
  });

  it('keeps the job COMPLETED when the notification cannot be written', async () => {
    const user = await newUser();
    vi.spyOn(notifications, 'notify').mockRejectedValue(new Error('notification down'));
    const importId = await queueJob(user.id, [row(1)]);
    await runner.run(importId);
    expect((await job(importId)).status).toBe('COMPLETED');
    expect(await finished(user.id)).toHaveLength(0);
  });

  it('does nothing for a job that is completed, failed or awaiting mapping', async () => {
    const user = await newUser();
    const importId = await queueJob(user.id, [row(1)]);
    for (const status of ['COMPLETED', 'FAILED', 'AWAITING_MAPPING'] as const) {
      await prisma.importJob.update({ where: { id: importId }, data: { status } });
      await runner.run(importId);
      expect((await job(importId)).status).toBe(status);
      expect((await items(importId))[0]?.status).toBe('PENDING');
    }
    expect(await finished(user.id)).toHaveLength(0);
  });

  it('never touches another user', async () => {
    const owner = await newUser();
    const other = await newUser();
    const one = book(`${TAG} Mine`);
    const importId = await queueJob(owner.id, [
      row(1, { title: one.title, isbn13: one.isbn, shelves: ['favorites'] }),
    ]);
    await runner.run(importId);
    expect(await prisma.userBook.count({ where: { userId: other.id } })).toBe(0);
    expect(await prisma.tag.count({ where: { userId: other.id } })).toBe(0);
    expect(await finished(other.id)).toHaveLength(0);
  });
});
