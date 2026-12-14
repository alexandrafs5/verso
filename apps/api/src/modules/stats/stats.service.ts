import { Inject, Injectable } from '@nestjs/common';
import {
  type CalendarResponse,
  calendarResponseSchema,
  type StatsBooksQuery,
  type StatsBooksResponse,
  type StatsQuery,
  type StatsResponse,
  statsResponseSchema,
} from '@verso/shared';
import type { AuthUser } from '../auth/index.js';
import { sessionPages } from '../reading/domain/session-pages.js';
import { UsersService } from '../users/users.service.js';
import { booksBehind, records, topAuthors, topGenres } from './domain/stats-rankings.js';
import {
  byDay,
  goalYear,
  longestStreak,
  monthsOf,
  pagesPerDay,
  type Range,
  yearsOf,
} from './domain/stats-timeline.js';
import { StatsCache } from './stats-cache.js';
import { StatsRepository } from './stats.repository.js';

/** Stats of the session user (SPEC 36). It never takes a user id from the client. */
@Injectable()
export class StatsService {
  constructor(
    @Inject(StatsRepository) private readonly repo: StatsRepository,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(StatsCache) private readonly cache: StatsCache,
  ) {}

  get(user: AuthUser, query: StatsQuery): Promise<StatsResponse> {
    const range = query.from && query.to ? { from: query.from, to: query.to } : null;
    const key = `${range?.from ?? 'all'}:${range?.to ?? 'all'}`;
    return this.cache.remember(user.id, key, statsResponseSchema, () => this.compute(user, range));
  }

  calendar(user: AuthUser, year: number): Promise<CalendarResponse> {
    return this.cache.remember(user.id, `calendar:${year}`, calendarResponseSchema, async () => ({
      year,
      days: await this.days(user.id, { from: `${year}-01-01`, to: `${year}-12-31` }),
    }));
  }

  /** Not cached: it is asked for only when a genre or an author is opened (SPEC 38). */
  async books(user: AuthUser, query: StatsBooksQuery): Promise<StatsBooksResponse> {
    const range = query.from && query.to ? { from: query.from, to: query.to } : null;
    const [finished, genres, authors] = await Promise.all([
      this.repo.finishedReadings(user.id, range),
      this.repo.genres(user.id),
      this.repo.authors(user.id),
    ]);
    const matches = query.genre
      ? genres.filter((row) => row.slug === query.genre)
      : authors.filter((row) => row.authorId === query.author);
    const workIds = new Set(matches.map((row) => row.workId));
    return { items: booksBehind(finished, workIds, authors) };
  }

  private async compute(user: AuthUser, range: Range): Promise<StatsResponse> {
    const year = goalYear(range);
    const [days, finished, unknownDateBooks, genres, authors, target] = await Promise.all([
      this.days(user.id, range),
      this.repo.finishedReadings(user.id, range),
      this.repo.unknownDateCount(user.id),
      this.repo.genres(user.id),
      this.repo.authors(user.id),
      year === null ? null : this.users.goalTarget(user.id, year),
    ]);
    const pagesRead = days.reduce((sum, day) => sum + day.pages, 0);

    return {
      from: range?.from ?? null,
      to: range?.to ?? null,
      totals: {
        booksFinished: finished.length,
        pagesRead,
        daysRead: days.length,
        avgPagesPerDay: pagesPerDay(pagesRead, days.length),
        longestStreak: longestStreak(days.map((day) => day.date)),
        unknownDateBooks,
      },
      goal: year === null ? null : { year, target, finished: finished.length },
      months: monthsOf(days, range),
      booksPerYear: range ? [] : yearsOf(finished.map((reading) => reading.finishedOn)),
      genres: topGenres(finished, genres),
      authors: topAuthors(finished, authors),
      records: records(finished),
    };
  }

  private async days(userId: string, range: Range) {
    const sessions = await this.repo.sessions(userId, range);
    return byDay(
      sessions.map((row) => ({ date: row.date, pages: sessionPages(row, row.editionPageCount) })),
    );
  }
}
