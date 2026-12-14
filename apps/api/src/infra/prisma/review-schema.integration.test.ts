import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaModule } from './prisma.module.js';
import { PrismaService } from './prisma.service.js';

const TAG = `rv${Date.now().toString(36)}`;

describe('Review schema (real Postgres)', () => {
  let prisma: PrismaService;
  let close: () => Promise<void>;

  const userBook = async () => {
    const user = await prisma.user.create({
      data: { id: uuidv7(), email: `${TAG}-${uuidv7()}@example.com`, name: `${TAG} user` },
    });
    const work = await prisma.work.create({ data: { id: uuidv7(), title: `${TAG} work` } });
    const edition = await prisma.edition.create({
      data: { id: uuidv7(), workId: work.id, title: `${TAG} ed` },
    });
    return prisma.userBook.create({
      data: {
        id: uuidv7(),
        userId: user.id,
        workId: work.id,
        editionId: edition.id,
        status: 'READ',
      },
    });
  };
  const review = (
    book: { id: string; userId: string; workId: string },
    extra: Partial<Prisma.ReviewUncheckedCreateInput> = {},
  ) =>
    prisma.review.create({
      data: {
        id: uuidv7(),
        userBookId: book.id,
        userId: book.userId,
        workId: book.workId,
        body: 'Loved it',
        ...extra,
      },
    });

  beforeAll(async () => {
    const app = await NestFactory.createApplicationContext(PrismaModule, { logger: false });
    prisma = app.get(PrismaService);
    close = () => app.close();
  });

  afterEach(async () => {
    const mine = { title: { startsWith: TAG } };
    // Deleting the users cascades to their books and reviews.
    await prisma.user.deleteMany({ where: { name: { startsWith: TAG } } });
    await prisma.edition.deleteMany({ where: mine });
    await prisma.work.deleteMany({ where: mine });
  });

  afterAll(async () => {
    await close();
  });

  it('starts private without a spoiler answer', async () => {
    expect(await review(await userBook())).toMatchObject({
      visibility: 'PRIVATE',
      containsSpoilers: null,
    });
  });

  it('keeps one review per book', async () => {
    const book = await userBook();
    await review(book);
    await expect(review(book)).rejects.toThrow();
  });

  it('refuses a blank body', async () => {
    await expect(review(await userBook(), { body: ' \n ' })).rejects.toThrow();
  });

  it('refuses a public review without a spoiler answer', async () => {
    const book = await userBook();
    await expect(review(book, { visibility: 'PUBLIC' })).rejects.toThrow();
    await expect(
      review(book, { visibility: 'PUBLIC', containsSpoilers: false }),
    ).resolves.toBeDefined();
  });

  it('goes with its book', async () => {
    const book = await userBook();
    await review(book);
    await prisma.userBook.delete({ where: { id: book.id } });
    expect(await prisma.review.count({ where: { userBookId: book.id } })).toBe(0);
  });
});
