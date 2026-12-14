import { hashPassword } from 'better-auth/crypto';
import { v7 as uuid } from 'uuid';
import type { PrismaClient } from '../../generated/prisma/client.js';

/** Local development only. The seed refuses to create these accounts anywhere else. */
export const SAMPLE_PASSWORD = 'verso-dev-password';

export function isLocalDatabase(url: string, nodeEnv: string | undefined): boolean {
  if (nodeEnv === 'production') return false;
  return ['localhost', '127.0.0.1'].includes(new URL(url).hostname);
}

const DAY_MS = 86_400_000;

/** A `date` column value, `days` before today (UTC, the time zone of the sample users). */
function daysAgo(days: number): Date {
  return new Date(new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 10));
}

const BOOKS = [
  {
    key: 'pride',
    title: 'Pride and Prejudice',
    author: 'Jane Austen',
    year: 1813,
    pages: 432,
    genres: ['fiction', 'romance'],
  },
  {
    key: 'moby',
    title: 'Moby-Dick',
    author: 'Herman Melville',
    year: 1851,
    pages: 635,
    genres: ['fiction'],
  },
  {
    key: 'frankenstein',
    title: 'Frankenstein',
    author: 'Mary Shelley',
    year: 1818,
    pages: 280,
    genres: ['fiction', 'horror'],
  },
  {
    key: 'dracula',
    title: 'Dracula',
    author: 'Bram Stoker',
    year: 1897,
    pages: 418,
    genres: ['horror'],
  },
] as const;

type BookKey = (typeof BOOKS)[number]['key'];

/**
 * One admin, two readers, a few public manual books with readings, sessions, highlights, a review
 * and follows (ARCHITECTURE §13). Needs the genres. Does nothing when the admin already exists.
 */
export async function seedSample(prisma: PrismaClient, domain = 'verso.local'): Promise<boolean> {
  if (await prisma.user.findUnique({ where: { email: `admin@${domain}` } })) return false;
  const password = await hashPassword(SAMPLE_PASSWORD);
  // Usernames and follows depend on the domain only in tests, which run beside real seed rows.
  const suffix = domain === 'verso.local' ? '' : `_${uuid().slice(-6)}`;

  await prisma.$transaction(async (tx) => {
    const createUser = async (
      username: string,
      name: string,
      extra: { role?: 'ADMIN'; profileVisibility?: 'PRIVATE' } = {},
    ) => {
      const id = uuid();
      await tx.user.create({
        data: {
          id,
          name,
          email: `${username}@${domain}`,
          emailVerified: true,
          username: `${username}${suffix}`,
          onboardingCompletedAt: new Date(),
          ...extra,
          accounts: {
            create: { id: uuid(), accountId: id, providerId: 'credential', password },
          },
        },
      });
      return id;
    };

    const admin = await createUser('admin', 'Verso Admin', { role: 'ADMIN' });
    const maria = await createUser('maria', 'Maria Reyes');
    const tom = await createUser('tom', 'Tom Walker', { profileVisibility: 'PRIVATE' });

    const books = new Map<BookKey, { workId: string; editionId: string; pages: number }>();
    for (const book of BOOKS) {
      const workId = uuid();
      const editionId = uuid();
      await tx.work.create({
        data: {
          id: workId,
          title: book.title,
          firstPublishYear: book.year,
          source: 'MANUAL',
          reviewStatus: 'APPROVED',
          createdById: admin,
          authors: { create: { author: { create: { id: uuid(), name: book.author } } } },
          genres: { create: book.genres.map((slug) => ({ genre: { connect: { slug } } })) },
          editions: {
            create: {
              id: editionId,
              title: book.title,
              pageCount: book.pages,
              language: 'en',
              source: 'MANUAL',
              createdById: admin,
            },
          },
        },
      });
      books.set(book.key, { workId, editionId, pages: book.pages });
    }

    const shelve = async (
      userId: string,
      key: BookKey,
      status: 'READING' | 'READ' | 'WANT_TO_READ',
      rating?: number,
    ) => {
      const { workId, editionId, pages } = books.get(key)!;
      const id = uuid();
      await tx.userBook.create({
        data: { id, userId, workId, editionId, status, rating: rating ?? null },
      });
      return { id, workId, pages };
    };

    // Maria is reading Pride and Prejudice: three days of sessions, so the streak is alive.
    const reading = await shelve(maria, 'pride', 'READING');
    const readingId = uuid();
    const stops = [0, 40, 85, 130];
    await tx.reading.create({
      data: {
        id: readingId,
        userBookId: reading.id,
        number: 1,
        state: 'IN_PROGRESS',
        startedOn: daysAgo(2),
        currentPage: stops.at(-1)!,
        percentBp: Math.round((stops.at(-1)! / reading.pages) * 10_000),
      },
    });
    for (let i = 1; i < stops.length; i += 1) {
      const from = stops[i - 1]!;
      const to = stops[i]!;
      await tx.readingSession.create({
        data: {
          id: uuid(),
          readingId,
          userId: maria,
          localDate: daysAgo(stops.length - 1 - i),
          pageCount: reading.pages,
          fromPage: from,
          toPage: to,
          fromPercentBp: Math.round((from / reading.pages) * 10_000),
          toPercentBp: Math.round((to / reading.pages) * 10_000),
          pagesRead: to - from,
        },
      });
    }
    await tx.annotation.create({
      data: {
        id: uuid(),
        userBookId: reading.id,
        userId: maria,
        type: 'HIGHLIGHT',
        page: 1,
        visibility: 'PUBLIC',
        text: 'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.',
        notes: {
          create: { id: uuid(), userId: maria, body: 'The whole book in one line.' },
        },
      },
    });

    const finished = async (userId: string, key: BookKey, rating: number) => {
      const book = await shelve(userId, key, 'READ', rating);
      await tx.reading.create({
        data: {
          id: uuid(),
          userBookId: book.id,
          number: 1,
          state: 'FINISHED',
          startedOn: daysAgo(40),
          finishedOn: daysAgo(20),
          percentBp: 10_000,
        },
      });
      return book;
    };

    const moby = await finished(maria, 'moby', 80);
    await tx.review.create({
      data: {
        id: uuid(),
        userBookId: moby.id,
        userId: maria,
        workId: moby.workId,
        body: 'Long, strange and worth every chapter about whales.',
        visibility: 'PUBLIC',
        containsSpoilers: false,
      },
    });
    await finished(tom, 'frankenstein', 90);
    await shelve(maria, 'dracula', 'WANT_TO_READ');

    const year = new Date().getUTCFullYear();
    await tx.yearlyGoal.create({ data: { userId: maria, year, targetBooks: 20 } });

    await tx.follow.createMany({
      data: [
        { followerId: tom, followingId: maria },
        { followerId: admin, followingId: maria },
      ],
    });
    await tx.followRequest.create({ data: { id: uuid(), requesterId: maria, targetId: tom } });
  });

  return true;
}
