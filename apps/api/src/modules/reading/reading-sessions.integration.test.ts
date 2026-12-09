import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { PrismaModule } from '../../infra/prisma/prisma.module.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { ReadingModule } from './reading.module.js';
import { ReadingService } from './reading.service.js';

const TAG = `rss${Date.now().toString(36)}`;
const TODAY = '2026-03-10';

@Module({ imports: [PrismaModule, ReadingModule] })
class TestModule {}

describe('ReadingService sessions (real Postgres)', () => {
  let prisma: PrismaService;
  let readings: ReadingService;
  let close: () => Promise<void>;

  const book = async (status: 'READING' | 'WANT_TO_READ' | 'READ' = 'READING') => {
    const user = await prisma.user.create({
      data: { id: uuidv7(), email: `${TAG}-${uuidv7()}@example.com`, name: `${TAG} user` },
    });
    const work = await prisma.work.create({ data: { id: uuidv7(), title: `${TAG} work` } });
    const edition = await prisma.edition.create({
      data: { id: uuidv7(), workId: work.id, title: `${TAG} ed`, pageCount: 300 },
    });
    const userBook = await prisma.userBook.create({
      data: { id: uuidv7(), userId: user.id, workId: work.id, editionId: edition.id, status },
    });
    if (status === 'READING') {
      await prisma.$transaction((tx) =>
        readings.addForBook(tx, { userBookId: userBook.id, status, today: '2026-03-01' }),
      );
    }
    return { userId: user.id, userBookId: userBook.id };
  };
  const log = (
    b: { userId: string; userBookId: string },
    body: { localDate?: string; page?: number; percentBp?: number },
    pageCount: number | null = 300,
  ) =>
    prisma.$transaction((tx) => readings.logSession(tx, { ...b, body, pageCount, today: TODAY }));
  const reading = (userBookId: string) =>
    prisma.reading.findFirstOrThrow({ where: { userBookId, state: 'IN_PROGRESS' } });

  beforeAll(async () => {
    const ctx = await NestFactory.createApplicationContext(TestModule, { logger: false });
    prisma = ctx.get(PrismaService);
    readings = ctx.get(ReadingService);
    close = () => ctx.close();
  });

  afterEach(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: TAG } } });
    await prisma.work.deleteMany({ where: { title: { startsWith: TAG } } });
  });

  afterAll(async () => {
    await close();
  });

  it('logs the new position and moves the reading', async () => {
    const b = await book();
    const first = await log(b, { page: 150 });
    expect(first.session).toMatchObject({
      fromPage: 0,
      toPage: 150,
      pagesRead: 150,
      localDate: TODAY,
    });
    expect(first.reading).toMatchObject({ percentBp: 5000, currentPage: 150, pageCount: 300 });
    expect(first.suggestFinish).toBe(false);

    const second = await log(b, { page: 182 });
    expect(second.session).toMatchObject({ fromPage: 150, pagesRead: 32 });
    expect(await reading(b.userBookId)).toMatchObject({ currentPage: 182 });
  });

  it('stores no page for a percent log on a book without a page count', async () => {
    const b = await book();
    const out = await log(b, { percentBp: 2500 }, null);
    expect(out.session).toMatchObject({ toPage: null, pagesRead: null, toPercentBp: 2500 });
    expect(out.reading).toMatchObject({ percentBp: 2500, currentPage: null });
  });

  it('derives the page of a percent log when the edition has pages', async () => {
    const out = await log(await book(), { percentBp: 5000 });
    expect(out.session).toMatchObject({ toPage: 150, pagesRead: 150 });
  });

  it('rejects a page without a page count and a page past the end', async () => {
    const b = await book();
    await expect(log(b, { page: 5 }, null)).rejects.toMatchObject({ code: 'PAGE_COUNT_UNKNOWN' });
    await expect(log(b, { page: 301 })).rejects.toMatchObject({ code: 'PROGRESS_OUT_OF_RANGE' });
    expect(await prisma.readingSession.count({ where: { userId: b.userId } })).toBe(0);
  });

  it('rejects a future date and a book without an open reading', async () => {
    const b = await book();
    await expect(log(b, { page: 5, localDate: '2026-03-11' })).rejects.toMatchObject({
      code: 'READING_DATE_IN_FUTURE',
    });
    const idle = await book('WANT_TO_READ');
    await expect(log(idle, { page: 5 })).rejects.toMatchObject({ code: 'NO_OPEN_READING' });
    expect(await prisma.readingSession.count({ where: { userId: idle.userId } })).toBe(0);
  });

  it('suggests finishing at the end of the book and does not finish it', async () => {
    const b = await book();
    expect((await log(b, { page: 300 })).suggestFinish).toBe(true);
    expect(await reading(b.userBookId)).toMatchObject({ state: 'IN_PROGRESS', percentBp: 10000 });
  });

  it('keeps the position of the latest date when a session is backdated', async () => {
    const b = await book();
    await log(b, { page: 200, localDate: '2026-03-08' });
    const backdated = await log(b, { page: 40, localDate: '2026-03-02' });
    expect(backdated.reading).toMatchObject({ currentPage: 200 });
    expect(backdated.session).toMatchObject({ fromPage: 0, pagesRead: 40 });
    const { items } = await readings.listSessions(b.userBookId, { limit: 10 });
    expect(items.map((item) => [item.localDate, item.fromPage, item.pagesRead])).toEqual([
      ['2026-03-08', 40, 160],
      ['2026-03-02', 0, 40],
    ]);
  });

  it('recomputes the next session when one is edited and when one is deleted', async () => {
    const b = await book();
    const first = await log(b, { page: 100, localDate: '2026-03-01' });
    const second = await log(b, { page: 150, localDate: '2026-03-02' });

    const edited = await prisma.$transaction((tx) =>
      readings.updateSession(tx, {
        userId: b.userId,
        sessionId: first.session.id,
        body: { page: 120 },
        pageCount: 300,
        today: TODAY,
      }),
    );
    expect(edited.session).toMatchObject({ toPage: 120, pagesRead: 120 });
    const afterEdit = await readings.listSessions(b.userBookId, { limit: 10 });
    expect(afterEdit.items.find((item) => item.id === second.session.id)).toMatchObject({
      fromPage: 120,
      pagesRead: 30,
    });

    await prisma.$transaction((tx) =>
      readings.deleteSession(tx, {
        userId: b.userId,
        sessionId: second.session.id,
        pageCount: 300,
      }),
    );
    expect(await reading(b.userBookId)).toMatchObject({ currentPage: 120, percentBp: 4000 });

    await prisma.$transaction((tx) =>
      readings.deleteSession(tx, { userId: b.userId, sessionId: first.session.id, pageCount: 300 }),
    );
    expect(await reading(b.userBookId)).toMatchObject({ currentPage: null, percentBp: 0 });
  });

  it('can move a session to another date and reorder the ledger', async () => {
    const b = await book();
    const first = await log(b, { page: 100, localDate: '2026-03-05' });
    await log(b, { page: 150, localDate: '2026-03-06' });
    await prisma.$transaction((tx) =>
      readings.updateSession(tx, {
        userId: b.userId,
        sessionId: first.session.id,
        body: { localDate: '2026-03-07' },
        pageCount: 300,
        today: TODAY,
      }),
    );
    // The 100-page session is now the latest one.
    expect(await reading(b.userBookId)).toMatchObject({ currentPage: 100 });
  });

  it('does not change a finished reading when its session is edited', async () => {
    const b = await book();
    const out = await log(b, { page: 100 });
    await prisma.reading.update({
      where: { id: (await reading(b.userBookId)).id },
      data: { state: 'FINISHED', percentBp: 10000, currentPage: null },
    });
    await prisma.$transaction((tx) =>
      readings.updateSession(tx, {
        userId: b.userId,
        sessionId: out.session.id,
        body: { page: 50 },
        pageCount: 300,
        today: TODAY,
      }),
    );
    expect(
      await prisma.reading.findFirstOrThrow({ where: { userBookId: b.userBookId } }),
    ).toMatchObject({ percentBp: 10000, currentPage: null });
  });

  it('404s on a foreign or missing session', async () => {
    const a = await book();
    const other = await book();
    const out = await log(a, { page: 10 });
    await expect(
      prisma.$transaction((tx) =>
        readings.updateSession(tx, {
          userId: other.userId,
          sessionId: out.session.id,
          body: { page: 20 },
          pageCount: 300,
          today: TODAY,
        }),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(readings.bookOfSession(other.userId, out.session.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(await readings.bookOfSession(a.userId, out.session.id)).toBe(a.userBookId);
  });

  it('lists newest first across readings and pages with a cursor', async () => {
    const b = await book();
    for (const day of ['01', '02', '03']) {
      await log(b, { page: Number(day) * 10, localDate: `2026-03-${day}` });
    }
    const first = await readings.listSessions(b.userBookId, { limit: 2 });
    expect(first.items.map((item) => item.localDate)).toEqual(['2026-03-03', '2026-03-02']);
    expect(first.nextCursor).not.toBeNull();
    const second = await readings.listSessions(b.userBookId, {
      limit: 2,
      cursor: first.nextCursor ?? '',
    });
    expect(second.items.map((item) => item.localDate)).toEqual(['2026-03-01']);
    expect(second.nextCursor).toBeNull();
    await expect(
      readings.listSessions(b.userBookId, { limit: 2, cursor: 'x' }),
    ).rejects.toMatchObject({ code: 'INVALID_CURSOR' });
  });

  it('computes the streak from every session of the user', async () => {
    const b = await book();
    await log(b, { page: 10, localDate: '2026-03-09' });
    await log(b, { page: 20, localDate: '2026-03-10' });
    expect((await readings.streak(b.userId, TODAY)).current).toBe(2);
  });

  it('counts a reading with sessions as having sessions in a status change', async () => {
    const b = await book();
    await log(b, { page: 10 });
    const next = await prisma.$transaction((tx) =>
      readings.transition(tx, {
        userBookId: b.userBookId,
        status: 'READING',
        command: { type: 'change', target: 'WANT_TO_READ' },
        today: TODAY,
      }),
    );
    expect(next).toBe('WANT_TO_READ');
    // Not discarded: it becomes abandoned and keeps its session.
    expect(
      (await prisma.reading.findMany({ where: { userBookId: b.userBookId } })).map((r) => r.state),
    ).toEqual(['ABANDONED']);
    expect(await prisma.readingSession.count({ where: { userId: b.userId } })).toBe(1);
  });

  it('leaves a reading without progress alone on an edition change', async () => {
    const b = await book();
    await prisma.$transaction((tx) => readings.convertForEdition(tx, b.userBookId, 400));
    expect(await reading(b.userBookId)).toMatchObject({ currentPage: null, percentBp: 0 });
  });

  it('converts the open and abandoned readings for a new edition, and no finished one', async () => {
    const b = await book();
    await log(b, { page: 150 });
    await prisma.reading.create({
      data: {
        id: uuidv7(),
        userBookId: b.userBookId,
        number: 2,
        state: 'ABANDONED',
        percentBp: 2500,
        currentPage: 75,
      },
    });
    await prisma.reading.create({
      data: {
        id: uuidv7(),
        userBookId: b.userBookId,
        number: 3,
        state: 'FINISHED',
        percentBp: 10000,
        currentPage: 300,
      },
    });

    await prisma.$transaction((tx) => readings.convertForEdition(tx, b.userBookId, 400));
    const rows = await prisma.reading.findMany({
      where: { userBookId: b.userBookId },
      orderBy: { number: 'asc' },
    });
    expect(rows.map((r) => [r.currentPage, r.percentBp])).toEqual([
      [200, 5000],
      [100, 2500],
      [300, 10000],
    ]);

    await prisma.$transaction((tx) => readings.convertForEdition(tx, b.userBookId, null));
    expect(
      (
        await prisma.reading.findMany({
          where: { userBookId: b.userBookId },
          orderBy: { number: 'asc' },
        })
      ).map((r) => [r.currentPage, r.percentBp]),
    ).toEqual([
      [null, 5000],
      [null, 2500],
      [300, 10000],
    ]);
    // History is untouched.
    expect(
      await prisma.readingSession.findFirstOrThrow({ where: { userId: b.userId } }),
    ).toMatchObject({
      toPage: 150,
      pageCount: 300,
    });
  });
});
