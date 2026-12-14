import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { TAGS_PER_USER_MAX } from '@verso/shared';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { CATALOG_PROVIDER, type CatalogProvider } from '../../infra/catalog/catalog-provider.js';
import { InMemoryCatalogProvider } from '../../infra/catalog/in-memory-catalog.provider.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { AuthUser } from '../auth/index.js';
import { ReviewsService } from '../reviews/reviews.service.js';
import { LibraryImportService } from './library-import.service.js';

process.env['BETTER_AUTH_SECRET'] ??= 'test-secret-test-secret-test-secret';
process.env['BETTER_AUTH_URL'] ??= 'http://localhost:3000';
process.env['WEB_ORIGIN'] ??= 'http://localhost:3000';

const TAG = `li${Date.now().toString(36)}`;
const slate = (...names: string[]) => names.map((name) => ({ name, color: 'SLATE' as const }));
const SEED = `${Date.now()}7`;
let counter = 0;
const uniqueKey = (suffix: 'W' | 'M') => `OL${SEED}${counter++}${suffix}`;

describe('LibraryImportService (real Postgres, fake provider)', () => {
  let service: LibraryImportService;
  let reviews: ReviewsService;
  let prisma: PrismaService;
  let close: () => Promise<void>;
  const fake = new InMemoryCatalogProvider();

  const newUser = async (): Promise<AuthUser> => {
    const row = await prisma.user.create({
      data: { id: uuidv7(), email: `${TAG}-${uuidv7()}@example.com`, name: `${TAG} user` },
    });
    return { id: row.id, locale: 'en', timeZone: 'UTC' } as AuthUser;
  };

  const olWork = (title = `${TAG} work`) => {
    const key = uniqueKey('W');
    fake
      .addWork({
        olWorkKey: key,
        title,
        subtitle: null,
        description: null,
        firstPublishYear: 1955,
        coverUrl: null,
        authorKeys: [],
        subjects: [],
      })
      .addEdition({
        olEditionKey: uniqueKey('M'),
        olWorkKey: key,
        title,
        isbn10: null,
        isbn13: null,
        publisher: null,
        publishYear: 1955,
        language: 'en',
        pageCount: 100,
        format: 'PAPERBACK',
        coverUrl: null,
        translatedFrom: null,
      });
    return `ol:${key}`;
  };

  const book = (
    workRef: string,
    overrides: Partial<Parameters<LibraryImportService['addImportedBook']>[1]> = {},
  ) => ({
    workRef,
    status: 'READ' as const,
    readings: [{ finishedOn: '2024-03-01' }],
    rating: null,
    review: null,
    tags: [],
    ...overrides,
  });

  const clean = async () => {
    await prisma.user.deleteMany({ where: { name: { startsWith: TAG } } });
    await prisma.work.deleteMany({ where: { title: { startsWith: TAG } } });
  };

  beforeAll(async () => {
    const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
    service = app.get(LibraryImportService);
    prisma = app.get(PrismaService);
    reviews = app.get(ReviewsService);
    const provider = app.get<CatalogProvider>(CATALOG_PROVIDER);
    provider.searchWorks = (q, page) => fake.searchWorks(q, page);
    provider.getWork = (key) => fake.getWork(key);
    provider.listEditions = (key, opts) => fake.listEditions(key, opts);
    provider.getEditionByIsbn = (isbn) => fake.getEditionByIsbn(isbn);
    provider.getAuthor = (key) => fake.getAuthor(key);
    close = () => app.close();
    await clean();
  });

  afterEach(clean);

  afterAll(async () => {
    await close();
  });

  it('adds a read book with 3 readings, only the last dated, a rating and a private review', async () => {
    const user = await newUser();
    const result = await service.addImportedBook(
      user,
      book(olWork(), {
        readings: [{ finishedOn: null }, { finishedOn: null }, { finishedOn: '2024-03-01' }],
        rating: 80,
        review: 'Loved it',
      }),
    );
    expect(result.outcome).toBe('ADDED');
    const stored = await prisma.userBook.findFirstOrThrow({
      where: { userId: user.id },
      include: { readings: { orderBy: { number: 'asc' } }, review: true },
    });
    expect(stored).toMatchObject({ status: 'READ', rating: 80 });
    expect(
      stored.readings.map((r) => [
        r.number,
        r.state,
        r.finishedOn?.toISOString().slice(0, 10) ?? null,
        r.percentBp,
      ]),
    ).toEqual([
      [1, 'FINISHED', null, 10000],
      [2, 'FINISHED', null, 10000],
      [3, 'FINISHED', '2024-03-01', 10000],
    ]);
    expect(stored.review).toMatchObject({
      body: 'Loved it',
      visibility: 'PRIVATE',
      containsSpoilers: null,
      userId: user.id,
    });
  });

  it('adds want-to-read, reading and abandoned books like a normal add', async () => {
    const user = await newUser();
    for (const status of ['WANT_TO_READ', 'READING', 'ABANDONED'] as const) {
      await service.addImportedBook(user, book(olWork(), { status, readings: [] }));
    }
    const books = await prisma.userBook.findMany({
      where: { userId: user.id },
      include: { readings: true },
    });
    const by = (status: string) => books.find((b) => b.status === status);
    expect(by('WANT_TO_READ')?.readings).toHaveLength(0);
    expect(by('READING')?.readings.map((r) => r.state)).toEqual(['IN_PROGRESS']);
    expect(by('ABANDONED')?.readings.map((r) => r.state)).toEqual(['ABANDONED']);
  });

  it('creates tags in SLATE, reuses one with another case, and links them', async () => {
    const user = await newUser();
    await prisma.tag.create({
      data: { id: uuidv7(), userId: user.id, name: 'Favorites', color: 'WINE' },
    });
    const result = await service.addImportedBook(
      user,
      book(olWork(), { tags: slate('favorites', 'sci-fi') }),
    );
    expect(result).toMatchObject({ outcome: 'ADDED', tagsTruncated: false });
    const tags = await prisma.tag.findMany({
      where: { userId: user.id },
      orderBy: { name: 'asc' },
    });
    expect(tags.map((t) => [t.name, t.color])).toEqual([
      ['Favorites', 'WINE'],
      ['sci-fi', 'SLATE'],
    ]);
    expect(await prisma.userBookTag.count({ where: { userBook: { userId: user.id } } })).toBe(2);
  });

  it('creates a new tag with the color chosen for its shelf', async () => {
    const user = await newUser();
    await service.addImportedBook(
      user,
      book(olWork(), { tags: [{ name: 'cozy', color: 'BRASS' }] }),
    );
    const tag = await prisma.tag.findFirst({ where: { userId: user.id } });
    expect(tag).toMatchObject({ name: 'cozy', color: 'BRASS' });
  });

  it('imports the book but leaves out the new tags at the tag limit', async () => {
    const user = await newUser();
    await prisma.tag.createMany({
      data: Array.from({ length: TAGS_PER_USER_MAX }, (_, i) => ({
        id: uuidv7(),
        userId: user.id,
        name: `t${i}`,
        color: 'SLATE' as const,
      })),
    });
    const result = await service.addImportedBook(
      user,
      book(olWork(), { tags: slate('t0', 'brand-new') }),
    );
    expect(result).toMatchObject({ outcome: 'ADDED', tagsTruncated: true });
    expect(await prisma.tag.count({ where: { userId: user.id } })).toBe(TAGS_PER_USER_MAX);
    expect(await prisma.userBookTag.count({ where: { userBook: { userId: user.id } } })).toBe(1);
  });

  it('leaves a book already in the library alone, active or archived', async () => {
    const user = await newUser();
    const ref = olWork();
    const first = await service.addImportedBook(user, book(ref, { rating: 40 }));
    expect(first.outcome).toBe('ADDED');
    const second = await service.addImportedBook(
      user,
      book(ref, { rating: 100, tags: slate('x') }),
    );
    expect(second).toEqual({ outcome: 'EXISTS' });
    await prisma.userBook.updateMany({
      where: { userId: user.id },
      data: { archivedAt: new Date() },
    });
    expect(await service.addImportedBook(user, book(ref))).toEqual({ outcome: 'EXISTS' });
    const books = await prisma.userBook.findMany({ where: { userId: user.id } });
    expect(books).toHaveLength(1);
    expect(books[0]?.rating).toBe(40);
    expect(await prisma.tag.count({ where: { userId: user.id } })).toBe(0);
  });

  it('writes no library row when the transaction fails', async () => {
    const user = await newUser();
    const spy = vi.spyOn(reviews, 'put').mockRejectedValueOnce(new Error('boom'));
    await expect(
      service.addImportedBook(user, book(olWork(), { review: 'x', tags: slate('a'), rating: 60 })),
    ).rejects.toThrow('boom');
    spy.mockRestore();
    expect(await prisma.userBook.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.tag.count({ where: { userId: user.id } })).toBe(0);
  });
});
