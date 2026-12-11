import { Inject, Injectable } from '@nestjs/common';
import {
  HOME_HIGHLIGHTS_MAX,
  HOME_READING_MAX,
  HOME_WANT_MAX,
  type HomeHighlight,
  type HomeReadingItem,
  type HomeResponse,
  type HomeWantItem,
} from '@verso/shared';
import { AnnotationsService } from '../annotations/annotations.service.js';
import { localToday } from '../reading/domain/local-date.js';
import { ReadingService } from '../reading/reading.service.js';
import type { AuthUser } from '../auth/index.js';
import { UsersService } from '../users/users.service.js';
import { HomeGreeting } from './domain/home-greeting.js';
import { libraryProgress } from './domain/library-progress.js';
import { avgPagesPerDay } from './domain/month-summary.js';
import { readingSummary } from './domain/reading-summary.js';
import {
  type HomeReadingRow,
  type HomeWantRow,
  LibraryListRepository,
} from './library-list.repository.js';

const lastDayOfMonth = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The open reading of a Reading book: the one that was last touched. */
const openReading = (row: HomeReadingRow) =>
  row.readings.find((reading) => reading.state === 'IN_PROGRESS') ?? null;

function toReadingItem(row: HomeReadingRow, user: AuthUser): HomeReadingItem {
  const open = openReading(row);
  return {
    userBookId: row.id,
    workRef: row.work.id,
    title: row.work.title,
    authors: row.work.authors.map(({ author }) => author.name),
    coverUrl: row.edition.coverUrl,
    progress: libraryProgress({
      status: row.status,
      reading: open,
      pageCount: row.edition.pageCount,
      bookStyle: row.progressStyle,
      userStyle: user.progressStyle,
    }),
    rating: row.rating,
    readCount: readingSummary(row.readings).readCount,
    isReread: open !== null && open.number > 1,
  };
}

function toWantItem(row: HomeWantRow): HomeWantItem {
  return {
    userBookId: row.id,
    workRef: row.work.id,
    title: row.work.title,
    authors: row.work.authors.map(({ author }) => author.name),
    coverUrl: row.edition.coverUrl,
  };
}

/** Newest activity first: the open reading's last write, then when the book was added. */
function byActivity(a: HomeReadingRow, b: HomeReadingRow): number {
  const at = (row: HomeReadingRow) => (openReading(row)?.updatedAt ?? row.addedAt).getTime();
  return at(b) - at(a) || b.addedAt.getTime() - a.addedAt.getTime() || (a.id < b.id ? 1 : -1);
}

/** The Home aggregate of the session user (SPEC 29). It never takes a user id from the client. */
@Injectable()
export class HomeService {
  constructor(
    @Inject(LibraryListRepository) private readonly repo: LibraryListRepository,
    @Inject(ReadingService) private readonly readings: ReadingService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(AnnotationsService) private readonly annotations: AnnotationsService,
  ) {}

  private async highlights(userId: string): Promise<HomeHighlight[]> {
    const archived = await this.repo.findArchivedIds(userId);
    const items = await this.annotations.latestHighlights(userId, archived, HOME_HIGHLIGHTS_MAX);
    const titles = await this.repo.findTitles(
      userId,
      items.map((item) => item.userBookId),
    );
    // A book archived between the two reads has no title: its highlight is left out.
    return items.flatMap((item) => {
      const title = titles.get(item.userBookId);
      return title === undefined ? [] : [{ ...item, title }];
    });
  }

  async get(user: AuthUser, now: Date = new Date()): Promise<HomeResponse> {
    const today = localToday(user.timeZone, now);
    const year = Number(today.slice(0, 4));
    const month = Number(today.slice(5, 7));
    const monthStart = `${today.slice(0, 8)}01`;
    const monthEnd = `${today.slice(0, 8)}${String(lastDayOfMonth(year, month)).padStart(2, '0')}`;

    const [
      readingRows,
      wantRows,
      counts,
      libraryTotal,
      streak,
      target,
      pagesRead,
      daysRead,
      booksFinished,
      finished,
      highlights,
    ] = await Promise.all([
      this.repo.findReadingForHome(user.id),
      this.repo.findWantToRead(user.id, HOME_WANT_MAX),
      this.repo.countByStatus(user.id),
      this.repo.countAll(user.id),
      this.readings.streak(user.id, today),
      this.users.goalTarget(user.id, year),
      this.readings.pagesReadBetween(user.id, monthStart, monthEnd, (userBookIds) =>
        this.repo.findPageCounts(user.id, userBookIds),
      ),
      this.readings.daysReadBetween(user.id, monthStart, monthEnd),
      this.readings.finishedBetween(user.id, monthStart, monthEnd),
      this.readings.finishedBetween(user.id, `${year}-01-01`, `${year}-12-31`),
      this.highlights(user.id),
    ]);

    const sorted = readingRows.sort(byActivity);
    const reading = sorted.slice(0, HOME_READING_MAX).map((row) => toReadingItem(row, user));

    return {
      displayName: user.name,
      timeOfDay: HomeGreeting.timeOfDay(user.timeZone, now),
      line:
        libraryTotal === 0
          ? null
          : HomeGreeting.line({
              streakCurrent: streak.current,
              reading: sorted.map((row) => {
                const progress = libraryProgress({
                  status: row.status,
                  reading: openReading(row),
                  pageCount: row.edition.pageCount,
                  bookStyle: row.progressStyle,
                  userStyle: user.progressStyle,
                });
                return {
                  title: row.work.title,
                  currentPage: progress?.currentPage ?? null,
                  pageCount: progress?.pageCount ?? null,
                };
              }),
              loggedToday: streak.last7.at(-1)?.read ?? false,
            }),
      libraryTotal,
      reading,
      streak,
      goal: { year, target, finished },
      month: {
        pagesRead,
        booksFinished,
        avgPagesPerDay: avgPagesPerDay(pagesRead, daysRead),
      },
      highlights,
      wantToRead: { items: wantRows.map(toWantItem), total: counts.get('WANT_TO_READ') ?? 0 },
    };
  }
}
