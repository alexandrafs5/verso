import type { Page } from '@playwright/test';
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

test.describe('stats API (M7.1)', () => {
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

const noSideScroll = 1280;

test.describe('stats screen (M7.2)', () => {
  const finishedBook = async (page: Page) => {
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await logSession(page.request, id, { page: 140 });
    await lifecycle(page.request, id, 'finish');
    return id;
  };
  const total = (page: Page, label: string) =>
    page.locator('dl[aria-label="Totals"] > div', { hasText: label }).locator('dd');
  const panel = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
  const period = (page: Page, name: string) =>
    page.getByRole('group', { name: 'Period' }).getByText(name, { exact: true });

  test('a new reader sees the empty state', async ({ page, user }) => {
    void user;
    await page.goto('/home');
    await page.getByRole('link', { name: 'Stats' }).first().click();
    await expect(
      page.getByRole('heading', { name: 'Your stats appear after your first session' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Go to library' }).click();
    await expect(page).toHaveURL(/\/library$/);
  });

  test('shows the current year with totals, goal, charts, authors and records', async ({
    page,
    user,
  }) => {
    void user;
    await setYearlyGoal(page.request, year(), 10);
    const id = await finishedBook(page);
    await page.goto('/stats');

    await expect(total(page, 'Books finished')).toHaveText('1');
    await expect(total(page, 'Pages read')).toHaveText('140');
    await expect(total(page, 'Longest streak')).toHaveText('1 day');
    await expect(panel(page, 'Yearly goal')).toContainText('1 of 10 books');
    await expect(panel(page, 'Pages per month').locator('.recharts-bar-rectangle')).not.toHaveCount(
      0,
    );
    await expect(panel(page, 'Genres')).toContainText('Science fiction');
    await expect(panel(page, 'Records').getByRole('link').first()).toHaveAttribute(
      'href',
      `/library/${id}`,
    );
    await expect(page.getByText('Abandoned books don’t count.')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      noSideScroll,
    );

    await panel(page, 'Top authors').getByRole('button').first().click();
    await page.getByRole('dialog').getByRole('link', { name: 'Author page' }).click();
    await expect(page).toHaveURL(/\/authors\//);
    await expect(page.getByRole('heading', { level: 1, name: /Shelley/ })).toBeVisible();
  });

  test('a genre and an author open the books behind their number', async ({ page, user }) => {
    void user;
    const id = await finishedBook(page);
    await page.goto('/stats');
    const dialog = page.getByRole('dialog');

    const genre = panel(page, 'Genres').getByRole('button', { name: /Science fiction/ });
    await genre.focus();
    await page.keyboard.press('Enter');
    await expect(dialog.getByRole('heading', { name: 'Science fiction' })).toBeVisible();
    await expect(dialog.getByRole('listitem')).toHaveCount(1);
    await expect(dialog.getByRole('link', { name: /Frankenstein/ })).toHaveAttribute(
      'href',
      `/library/${id}`,
    );
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(genre).toBeFocused();

    await panel(page, 'Top authors').getByRole('button').first().click();
    await expect(dialog.getByRole('heading', { name: /Shelley/ })).toBeVisible();
    await dialog.getByRole('link', { name: /Frankenstein/ }).click();
    await expect(page).toHaveURL(new RegExp(`/library/${id}$`));
  });

  test('each period asks for its dates and survives a reload', async ({ page, user }) => {
    void user;
    await finishedBook(page);
    await page.goto('/stats');

    await period(page, 'Month').click();
    await expect(page).toHaveURL(new RegExp(`period=month&month=${today().slice(0, 7)}`));
    await expect(panel(page, 'Pages per day')).toBeVisible();
    await expect(panel(page, 'Pages per day').locator('tbody tr', { hasText: '140' })).toHaveCount(
      1,
    );
    await page.reload();
    await expect(page.getByRole('radio', { name: 'Month' })).toBeChecked();

    await period(page, 'All time').click();
    await expect(page).toHaveURL(/period=all/);
    await expect(panel(page, 'Books per year')).toBeVisible();

    await period(page, 'Custom range').click();
    await page.getByLabel('From').fill(today());
    await expect(page).toHaveURL(new RegExp(`from=${today()}`));
    await expect(total(page, 'Pages read')).toHaveText('140');

    await period(page, 'Year').click();
    await expect(page).toHaveURL(/\/stats$/);
  });

  test('a custom date can be typed with the keyboard', async ({ page, user }) => {
    void user;
    await finishedBook(page);
    await page.goto('/stats?period=custom');
    const from = page.getByLabel('From');
    await from.focus();
    await page.keyboard.type('03152025', { delay: 50 });
    await expect(from).toHaveValue('2025-03-15');
    await expect(page).toHaveURL(/from=2025-03-15/);
    await expect(total(page, 'Pages read')).toHaveText('140');
  });

  test('a bad range shows an error and a period without reading says so', async ({
    page,
    user,
  }) => {
    void user;
    await finishedBook(page);
    await page.goto(`/stats?period=custom&from=${today()}&to=2020-01-01`);
    await expect(page.getByRole('alert').filter({ hasText: 'end date' })).toHaveText(
      'The end date is before the start date',
    );
    await expect(page.locator('dl[aria-label="Totals"]')).toHaveCount(0);

    await page.goto('/stats?period=custom&from=2020-01-01&to=2020-12-31');
    await expect(page.getByText('No reading in this period')).toBeVisible();
    await expect(total(page, 'Pages per day')).toHaveText('—');
    await expect(page.locator('.recharts-wrapper')).toHaveCount(0);
  });

  test('a failed request shows the error and Retry recovers', async ({ page, user }) => {
    void user;
    await finishedBook(page);
    await page.route('**/api/v1/me/stats*', (route) => route.fulfill({ status: 500 }));
    await page.goto('/stats');
    await expect(page.getByRole('heading', { name: 'We could not load your stats' })).toBeVisible();
    await page.unroute('**/api/v1/me/stats*');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(total(page, 'Pages read')).toHaveText('140');
  });

  test('another reader sees none of it, and a visitor is sent to sign in', async ({
    page,
    user,
    browser,
  }) => {
    void user;
    await finishedBook(page);

    const context = await browser.newContext();
    const visitor = await context.newPage();
    await visitor.goto('/stats');
    await expect(visitor).toHaveURL(/\/sign-in/);

    await createOnboardedUser(visitor.request, newUser('other'));
    await visitor.goto('/stats');
    await expect(
      visitor.getByRole('heading', { name: 'Your stats appear after your first session' }),
    ).toBeVisible();
    await context.close();
  });
});
