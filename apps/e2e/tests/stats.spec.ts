import { test, expect } from '../fixtures';
import {
  addBook,
  EDITIONS,
  lifecycle,
  logSession,
  readingCalendar,
  setYearlyGoal,
  stats,
  WORKS,
} from '../support/library-api';
import { createOnboardedUser, newUser } from '../support/users';

const today = () => new Date().toISOString().slice(0, 10);
const year = () => Number(today().slice(0, 4));
const thisYear = () => `?from=${year()}-01-01&to=${year()}-12-31`;

test.describe('stats API (M7.1, no screen yet)', () => {
  test('a logged session and a finished book show in the stats and the calendar', async ({
    page,
    user,
  }) => {
    void user;
    await setYearlyGoal(page.request, year(), 10);
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    expect(await stats(page.request, thisYear())).toMatchObject({
      totals: { booksFinished: 0, pagesRead: 0, daysRead: 0, avgPagesPerDay: null },
    });

    await logSession(page.request, id, { page: 140 });
    await lifecycle(page.request, id, 'finish');

    expect(await stats(page.request, thisYear())).toMatchObject({
      totals: { booksFinished: 1, pagesRead: 140, daysRead: 1, longestStreak: 1 },
      goal: { year: year(), target: 10, finished: 1 },
      records: { longestBook: { userBookId: id, pageCount: 280 } },
    });
    expect(await readingCalendar(page.request, year())).toEqual({
      year: year(),
      days: [{ date: today(), pages: 140 }],
    });
  });

  test('an anonymous request gets 401 and a bad range 400', async ({ page, request, user }) => {
    void user;
    expect((await request.get('/api/v1/me/stats')).status()).toBe(401);
    expect((await request.get(`/api/v1/me/stats/calendar?year=${year()}`)).status()).toBe(401);
    expect((await page.request.get(`/api/v1/me/stats?from=${today()}`)).status()).toBe(400);
  });

  test('another user sees none of the data', async ({ page, request, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await logSession(page.request, id, { page: 50 });
    await createOnboardedUser(request, newUser('other'));

    expect(await stats(request)).toMatchObject({
      totals: { booksFinished: 0, pagesRead: 0, daysRead: 0 },
      months: [],
      authors: [],
    });
    expect(await readingCalendar(request, year())).toEqual({ year: year(), days: [] });
  });
});
