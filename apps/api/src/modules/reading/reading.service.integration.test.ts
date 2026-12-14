import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { BookStatus } from '@verso/shared';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { PrismaModule } from '../../infra/prisma/prisma.module.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { ReadingModule } from './reading.module.js';
import { ReadingService, type StatusCommand } from './reading.service.js';

const TAG = `rs${Date.now().toString(36)}`;
const TODAY = '2026-03-01';

@Module({ imports: [PrismaModule, ReadingModule] })
class TestModule {}

describe('ReadingService (real Postgres)', () => {
  let prisma: PrismaService;
  let readings: ReadingService;
  let close: () => Promise<void>;

  const userBook = async (status: BookStatus = 'WANT_TO_READ') => {
    const user = await prisma.user.create({
      data: { id: uuidv7(), email: `${TAG}-${uuidv7()}@example.com`, name: `${TAG} user` },
    });
    const work = await prisma.work.create({ data: { id: uuidv7(), title: `${TAG} work` } });
    const edition = await prisma.edition.create({
      data: { id: uuidv7(), workId: work.id, title: `${TAG} ed` },
    });
    return prisma.userBook.create({
      data: { id: uuidv7(), userId: user.id, workId: work.id, editionId: edition.id, status },
    });
  };
  const stored = async (userBookId: string) =>
    (await prisma.reading.findMany({ where: { userBookId }, orderBy: { number: 'asc' } })).map(
      (r) => ({
        number: r.number,
        state: r.state,
        startedOn: r.startedOn?.toISOString().slice(0, 10) ?? null,
        finishedOn: r.finishedOn?.toISOString().slice(0, 10) ?? null,
        percentBp: r.percentBp,
      }),
    );
  const add = async (status: BookStatus, dates?: { startedOn?: string; finishedOn?: string }) => {
    const book = await userBook(status);
    await prisma.$transaction((tx) =>
      readings.addForBook(tx, { userBookId: book.id, status, today: TODAY, dates }),
    );
    return book.id;
  };

  beforeAll(async () => {
    const ctx = await NestFactory.createApplicationContext(TestModule, { logger: false });
    prisma = ctx.get(PrismaService);
    readings = ctx.get(ReadingService);
    close = () => ctx.close();
  });

  // Users first: their cascade removes the library rows that block deleting works.
  afterEach(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: TAG } } });
    await prisma.work.deleteMany({ where: { title: { startsWith: TAG } } });
  });

  afterAll(async () => {
    await close();
  });

  describe('addForBook', () => {
    it('creates no reading for Want to read', async () => {
      expect(await stored(await add('WANT_TO_READ'))).toEqual([]);
    });

    it('opens a reading that starts today for Reading', async () => {
      expect(await stored(await add('READING'))).toEqual([
        { number: 1, state: 'IN_PROGRESS', startedOn: TODAY, finishedOn: null, percentBp: 0 },
      ]);
    });

    it('stores a finished reading with its dates for Read', async () => {
      const id = await add('READ', { startedOn: '2025-01-02', finishedOn: '2025-02-10' });
      expect(await stored(id)).toEqual([
        {
          number: 1,
          state: 'FINISHED',
          startedOn: '2025-01-02',
          finishedOn: '2025-02-10',
          percentBp: 10_000,
        },
      ]);
    });

    it('leaves unknown dates null for Read', async () => {
      expect(await stored(await add('READ'))).toMatchObject([
        { state: 'FINISHED', startedOn: null, finishedOn: null },
      ]);
    });

    it('keeps a very old date', async () => {
      const id = await add('READ', { finishedOn: '0001-01-01' });
      expect(await stored(id)).toMatchObject([{ finishedOn: '0001-01-01' }]);
    });

    it('records an abandoned reading without dates for Abandoned', async () => {
      expect(await stored(await add('ABANDONED'))).toEqual([
        { number: 1, state: 'ABANDONED', startedOn: null, finishedOn: null, percentBp: 0 },
      ]);
    });

    it('rolls back with the transaction', async () => {
      const book = await userBook('READING');
      await expect(
        prisma.$transaction(async (tx) => {
          await readings.addForBook(tx, { userBookId: book.id, status: 'READING', today: TODAY });
          throw new Error('abort');
        }),
      ).rejects.toThrow('abort');
      expect(await stored(book.id)).toEqual([]);
    });
  });

  describe('transition', () => {
    const LATER = '2026-04-05';
    const run = (userBookId: string, status: BookStatus, command: StatusCommand) =>
      prisma.$transaction((tx) =>
        readings.transition(tx, { userBookId, status, command, today: LATER }),
      );

    it('updates the open reading on finish', async () => {
      const id = await add('READING');
      expect(await run(id, 'READING', { type: 'finish' })).toBe('READ');
      expect(await stored(id)).toEqual([
        { number: 1, state: 'FINISHED', startedOn: TODAY, finishedOn: LATER, percentBp: 10_000 },
      ]);
    });

    it('creates a reading on reread and keeps the old one', async () => {
      const id = await add('READ', { finishedOn: '2025-02-10' });
      expect(await run(id, 'READ', { type: 'reread' })).toBe('READING');
      expect(await stored(id)).toMatchObject([
        { number: 1, state: 'FINISHED', finishedOn: '2025-02-10' },
        { number: 2, state: 'IN_PROGRESS', startedOn: LATER, finishedOn: null },
      ]);
    });

    it('deletes an empty open reading on the way to Want to read', async () => {
      const id = await add('READING');
      const target = 'WANT_TO_READ';
      expect(await run(id, 'READING', { type: 'change', target })).toBe(target);
      expect(await stored(id)).toEqual([]);
    });

    it('returns null and writes nothing for the current status', async () => {
      const id = await add('READ');
      const before = await prisma.reading.findMany({ where: { userBookId: id } });
      expect(await run(id, 'READ', { type: 'change', target: 'READ' })).toBeNull();
      expect(await prisma.reading.findMany({ where: { userBookId: id } })).toEqual(before);
    });

    it('rejects an action from a wrong status', async () => {
      const id = await add('READ');
      await expect(run(id, 'READ', { type: 'finish' })).rejects.toMatchObject({
        code: 'INVALID_TRANSITION',
      });
    });

    it('fails on an inconsistent stored state', async () => {
      // A READING book without a reading in progress.
      const book = await userBook('READING');
      await expect(run(book.id, 'READING', { type: 'finish' })).rejects.toMatchObject({
        code: 'INCONSISTENT_STATE',
      });
    });
  });

  describe('countFinished', () => {
    it('counts only finished readings, per book', async () => {
      const read = await add('READ');
      await prisma.reading.createMany({
        data: [
          { id: uuidv7(), userBookId: read, number: 2, state: 'FINISHED' },
          { id: uuidv7(), userBookId: read, number: 3, state: 'ABANDONED' },
          { id: uuidv7(), userBookId: read, number: 4, state: 'IN_PROGRESS' },
        ],
      });
      const reading = await add('READING');

      const counts = await readings.countFinished([read, reading]);

      expect(counts.get(read)).toBe(2);
      expect(counts.has(reading)).toBe(false);
    });

    it('returns an empty map for no books', async () => {
      expect(await readings.countFinished([])).toEqual(new Map());
    });
  });

  describe('range totals (SPEC 29)', () => {
    const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
    const makeReading = (
      userBookId: string,
      number: number,
      state: 'IN_PROGRESS' | 'FINISHED',
      finishedOn: string | null,
    ) =>
      prisma.reading.create({
        data: {
          id: uuidv7(),
          userBookId,
          number,
          state,
          finishedOn: finishedOn ? day(finishedOn) : null,
        },
      });
    const makeSession = (
      readingId: string,
      userId: string,
      localDate: string,
      pagesRead: number | null,
    ) =>
      prisma.readingSession.create({
        data: {
          id: uuidv7(),
          readingId,
          userId,
          localDate: day(localDate),
          toPercentBp: 0,
          fromPercentBp: 0,
          pagesRead,
        },
      });

    const noPageCounts = () => Promise.resolve(new Map<string, number | null>());

    it('sums the pages of the range, both ends included, and ignores null pages', async () => {
      const book = await userBook('READING');
      const reading = await makeReading(book.id, 1, 'IN_PROGRESS', null);
      await makeSession(reading.id, book.userId, '2026-11-30', 99);
      await makeSession(reading.id, book.userId, '2026-12-01', 10);
      await makeSession(reading.id, book.userId, '2026-12-09', 5);
      await makeSession(reading.id, book.userId, '2026-12-09', null);
      await makeSession(reading.id, book.userId, '2026-12-10', 77);

      expect(
        await readings.pagesReadBetween(book.userId, '2026-12-01', '2026-12-09', noPageCounts),
      ).toBe(15);
    });

    it('is 0 for a user with no sessions and never counts another user', async () => {
      const mine = await userBook('READING');
      const other = await userBook('READING');
      const reading = await makeReading(other.id, 1, 'IN_PROGRESS', null);
      await makeSession(reading.id, other.userId, '2026-12-02', 40);

      expect(
        await readings.pagesReadBetween(mine.userId, '2026-12-01', '2026-12-31', noPageCounts),
      ).toBe(0);
    });

    it('counts finished readings in the range, rereads twice, undated and open ones never', async () => {
      const book = await userBook('READ');
      await makeReading(book.id, 1, 'FINISHED', '2026-02-10');
      await makeReading(book.id, 2, 'FINISHED', '2026-12-31');
      await makeReading(book.id, 3, 'FINISHED', '2025-12-31');
      await makeReading(book.id, 4, 'FINISHED', null);
      await makeReading(book.id, 5, 'IN_PROGRESS', null);

      expect(await readings.finishedBetween(book.userId, '2026-01-01', '2026-12-31')).toBe(2);
      expect(await readings.finishedBetween(book.userId, '2026-12-01', '2026-12-31')).toBe(1);
    });

    it('never counts the finished readings of another user', async () => {
      const mine = await userBook('READ');
      const other = await userBook('READ');
      await makeReading(other.id, 1, 'FINISHED', '2026-12-05');

      expect(await readings.finishedBetween(mine.userId, '2026-12-01', '2026-12-31')).toBe(0);
    });

    it('counts the readings of archived books', async () => {
      const book = await userBook('READ');
      await prisma.userBook.update({ where: { id: book.id }, data: { archivedAt: new Date() } });
      await makeReading(book.id, 1, 'FINISHED', '2026-12-05');

      expect(await readings.finishedBetween(book.userId, '2026-12-01', '2026-12-31')).toBe(1);
    });
  });

  describe('assertNotInFuture', () => {
    it('accepts today, the past and missing dates', () => {
      expect(() => readings.assertNotInFuture({}, TODAY)).not.toThrow();
      expect(() =>
        readings.assertNotInFuture({ startedOn: '2020-01-01', finishedOn: TODAY }, TODAY),
      ).not.toThrow();
    });

    it.each([{ startedOn: '2026-03-02' }, { finishedOn: '2027-01-01' }])('rejects %o', (dates) => {
      expect(() => readings.assertNotInFuture(dates, TODAY)).toThrowError(
        expect.objectContaining({ code: 'READING_DATE_IN_FUTURE' }),
      );
    });
  });
});
