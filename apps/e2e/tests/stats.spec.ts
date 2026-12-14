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

test.describe('reading calendar (M7.3)', () => {
  const day = (date: string) =>
    new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' }).format(
      new Date(`${date}T00:00:00Z`),
    );
  const daysAgo = (days: number) =>
    new Date(Date.parse(`${today()}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
  const calendar = (page: Page) =>
    page.getByRole('region', { name: 'Reading calendar', exact: true });
  const readBook = async (page: Page, toPage: number) => {
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await logSession(page.request, id, { page: toPage });
    return id;
  };

  test('colours a read day and names its pages, by year and all time', async ({ page, user }) => {
    void user;
    await readBook(page, 140);
    await page.goto('/stats');
    const read = calendar(page).getByRole('gridcell', { name: `${day(today())} · 140 pages` });
    await expect(read).toHaveClass(/(^| )bg-brass( |$)/);
    await expect(read).toHaveAttribute('title', `${day(today())} · 140 pages`);
    await expect(calendar(page)).toContainText(String(year()));
    await expect(calendar(page).getByTestId('calendar-day')).toHaveText(
      'Select a day to see its pages',
    );
    await read.click();
    await expect(calendar(page).getByTestId('calendar-day')).toHaveText(
      `${day(today())} · 140 pages`,
    );

    await page.goto('/stats?period=all');
    await expect(calendar(page)).toContainText('Last 12 months');
    await expect(calendar(page).locator('button[role="gridcell"]')).toHaveCount(365);
  });

  test('is one tab stop that the arrows move through', async ({ page, user }) => {
    void user;
    await readBook(page, 30);
    await page.goto('/stats?period=all');
    const grid = calendar(page).getByRole('grid', { name: 'Reading calendar' });
    const line = calendar(page).getByTestId('calendar-day');
    const stop = grid.locator('[tabindex="0"]');
    await expect(stop).toHaveCount(1);
    await expect(stop).toHaveAccessibleName(`${day(today())} · 30 pages`);

    await stop.focus();
    await page.keyboard.press('ArrowUp');
    await expect(line).toHaveText(`${day(daysAgo(1))} · No reading`);
    await page.keyboard.press('ArrowLeft');
    await expect(line).toHaveText(`${day(daysAgo(8))} · No reading`);
    await page.keyboard.press('Home');
    await expect(line).toHaveText(`${day(daysAgo(364))} · No reading`);
    await page.keyboard.press('End');
    await expect(line).toHaveText(`${day(today())} · 30 pages`);
    // A shortcut belongs to the browser: the selection stays.
    await page.keyboard.press('Control+Home');
    await expect(line).toHaveText(`${day(today())} · 30 pages`);
    await expect(grid.locator('[tabindex="0"]')).toHaveCount(1);
    await page.keyboard.press('Tab');
    await expect(grid.locator(':focus')).toHaveCount(0);
  });

  test('is left out for a month, a range and a period without sessions', async ({ page, user }) => {
    void user;
    await readBook(page, 30);
    for (const query of ['?period=month', '?period=custom', '?year=2020']) {
      await page.goto(`/stats${query}`);
      await expect(page.locator('dl[aria-label="Totals"]')).toBeVisible();
      await expect(calendar(page)).toHaveCount(0);
    }
  });

  test('the skeleton takes the room of the panel, and a full year fits in it', async ({
    page,
    user,
  }) => {
    void user;
    await readBook(page, 30);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/v1/me/stats/calendar*', async (route) => {
      await held;
      await route.continue();
    });
    await page.goto('/stats?period=all');
    const skeleton = page.getByTestId('calendar-skeleton');
    const before = (await skeleton.boundingBox())!.height;
    release();
    const grid = calendar(page).getByRole('grid');
    await expect(grid).toBeVisible();
    const after = (await calendar(page).boundingBox())!.height;
    expect(Math.abs(after - before)).toBeLessThanOrEqual(2);
    // The scroll area around the grid has nothing to scroll on a desktop.
    expect(
      await grid.evaluate((el) => el.parentElement!.scrollWidth - el.parentElement!.clientWidth),
    ).toBe(0);
  });

  test('all time with only old sessions shows neither skeleton nor calendar', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await logSession(page.request, id, { page: 30, localDate: daysAgo(500) });
    let asked = 0;
    page.on('request', (request) => {
      if (request.url().includes('/me/stats/calendar')) asked += 1;
    });
    await page.goto('/stats?period=all');
    await expect(page.locator('dl[aria-label="Totals"]')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(calendar(page)).toHaveCount(0);
    await expect(page.getByTestId('calendar-skeleton')).toHaveCount(0);
    expect(asked).toBe(0);
  });

  test('a failed calendar request shows the error and Retry recovers', async ({ page, user }) => {
    void user;
    await readBook(page, 30);
    await page.route('**/api/v1/me/stats/calendar*', (route) => route.fulfill({ status: 500 }));
    await page.goto('/stats');
    await expect(page.getByRole('heading', { name: 'We could not load your stats' })).toBeVisible();
    await page.unroute('**/api/v1/me/stats/calendar*');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(calendar(page).getByRole('grid')).toBeVisible();
  });

  test('shows another reader only their own days', async ({ page, user, browser }) => {
    void user;
    await readBook(page, 140);

    const context = await browser.newContext();
    const other = await context.newPage();
    await createOnboardedUser(other.request, newUser('other'));
    await readBook(other, 10);
    await other.goto('/stats');
    await expect(
      calendar(other).getByRole('gridcell', { name: `${day(today())} · 10 pages` }),
    ).toBeVisible();
    await expect(calendar(other).getByRole('gridcell', { name: /140 pages/ })).toHaveCount(0);
    await context.close();
  });
});
