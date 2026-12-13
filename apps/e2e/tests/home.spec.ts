import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import {
  addAnnotation,
  addBook,
  archiveBook,
  EDITIONS,
  homePayload,
  lifecycle,
  logSession,
  setYearlyGoal,
  WORKS,
} from '../support/library-api';
import { WEB_URL } from '../support/env';
import { createOnboardedUser, newUser } from '../support/users';

const GREETING = /^(Good morning|Good afternoon|Good evening), E2E$/;

/** New users have the UTC time zone, so the UTC calendar is theirs. */
const utcToday = () => new Date();

const monthName = (locale: string) =>
  new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(new Date());

const section = (page: Page, heading: string) =>
  page.getByRole('heading', { name: heading, level: 2 }).locator('xpath=ancestor::section[1]');

test.describe('Home (M5.5)', () => {
  test('a new user sees the greeting and the add-a-book search, then finds a book', async ({
    page,
    user,
  }) => {
    void user;
    await page.goto('/home');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(GREETING);
    await expect(
      page.getByRole('heading', { name: "Start by adding the book you're reading" }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Streak' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Import from Goodreads' })).toHaveAttribute(
      'href',
      '/import',
    );

    await page.getByRole('searchbox', { name: 'Search for a book' }).fill('Dracula');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page).toHaveURL(/\/search\?q=Dracula/);
    await expect(page.getByRole('link', { name: /Dracula/ }).first()).toBeVisible();
  });

  test('shows the book being read with its progress, the line and the month', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await logSession(page.request, id, { page: 140 });
    await page.goto('/home');

    const carousel = page.getByRole('region', { name: 'Books you are reading' });
    await expect(carousel.getByRole('link', { name: /Cover of Frankenstein/ })).toBeVisible();
    await expect(carousel.getByText('p. 140 of 280')).toBeVisible();
    await expect(
      carousel.getByRole('progressbar', { name: 'Progress in Frankenstein' }),
    ).toHaveAttribute('aria-valuenow', '50');
    // A session today turns the second line into the streak.
    await expect(page.getByText('1 day in a row', { exact: true })).toBeVisible();

    const month = section(page, monthName('en-US'));
    // Pages read, and the same average per day: one day with a session.
    await expect(month.getByText('140', { exact: true })).toHaveCount(2);

    await carousel.getByRole('link', { name: /Cover of Frankenstein/ }).click();
    await expect(page).toHaveURL(new RegExp(`/library/${id}`));
  });

  test('counts the pages left and says nothing was read today when the last session was earlier', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    const yesterday = new Date();
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    await logSession(page.request, id, {
      page: 100,
      localDate: yesterday.toISOString().slice(0, 10),
    });
    await page.goto('/home');

    await expect(
      page.getByText('180 pages left in Frankenstein · no reading logged today'),
    ).toBeVisible();
  });

  test('Log progress from a card updates the bar, the line and the streak without a reload', async ({
    page,
    user,
  }) => {
    void user;
    await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await page.goto('/home');
    const streak = section(page, 'Streak');
    await expect(streak.getByText('days in a row')).toBeVisible();
    await expect(page.getByText('No reading logged today', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Log progress: Frankenstein' }).click();
    const dialog = page.getByRole('dialog', { name: 'Log progress' });
    await dialog.getByLabel('Current page (of 280)').fill('168');
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByText('p. 168 of 280')).toBeVisible();
    await expect(page.getByText('1 day in a row', { exact: true })).toBeVisible();
    await expect(streak.getByText('day in a row')).toBeVisible();
    await expect(streak.getByText(/: read$/)).toHaveCount(1);
    await expect(streak.getByText(/: not read$/)).toHaveCount(6);
    await expect(section(page, monthName('en-US')).getByText('168', { exact: true })).toHaveCount(
      2,
    );
  });

  test('finishing from a card removes it, keeps the dialog and moves the goal', async ({
    page,
    user,
  }) => {
    void user;
    await setYearlyGoal(page.request, utcToday().getUTCFullYear(), 3);
    await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await page.goto('/home');
    const goal = section(page, `${utcToday().getUTCFullYear()} goal`);
    await expect(goal.getByText('of 3 books')).toBeVisible();

    await page.getByRole('button', { name: 'Log progress: Frankenstein' }).click();
    const dialog = page.getByRole('dialog', { name: 'Log progress' });
    await dialog.getByLabel('Current page (of 280)').fill('280');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await page
      .getByRole('dialog', { name: 'Did you finish it?' })
      .getByRole('button', { name: 'Yes, I finished it' })
      .click();

    await expect(page.getByText('How would you rate it?')).toBeVisible();
    await page.getByRole('button', { name: 'Skip' }).click();
    await page.getByRole('button', { name: 'Not now' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByText("You're not reading anything right now")).toBeVisible();
    await expect(goal.getByText('2 to go')).toBeVisible();
    await expect(goal.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '33.33');
    await expect(section(page, monthName('en-US')).getByText('Books finished')).toBeVisible();
    const payload = await homePayload(page.request);
    expect(payload['month']).toMatchObject({ booksFinished: 1 });
  });

  test('without a goal the card links to the Yearly goal settings', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/home');
    await section(page, 'Yearly goal').getByRole('link', { name: 'Set a yearly goal' }).click();
    await expect(page).toHaveURL(/\/settings\/goal$/);
  });

  test('marks a reread and its read count on the card', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.pride, 'READING');
    await lifecycle(page.request, id, 'finish');
    await lifecycle(page.request, id, 'reread');
    await page.goto('/home');
    await expect(page.getByText('Reread · Read 1×')).toBeVisible();
  });

  test('lists Want to read covers and opens the library on that tab', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'WANT_TO_READ');
    await addBook(page.request, WORKS.moby, 'WANT_TO_READ');
    await page.goto('/home');

    await expect(page.getByText("You're not reading anything right now")).toBeVisible();
    const row = page.getByRole('list', { name: 'Books you want to read' });
    await expect(row.getByRole('link')).toHaveCount(2);
    await expect(row.getByRole('link', { name: /Cover of Moby-Dick/ })).toBeVisible();

    await page.getByRole('link', { name: 'See all' }).click();
    await expect(page).toHaveURL(/\/library\?status=WANT_TO_READ/);
    await expect(page.getByRole('tab', { name: /Want to read/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  test('an empty Want to read row offers to find a book', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/home');
    await expect(page.getByText('Nothing waiting yet')).toBeVisible();
    await expect(page.getByRole('link', { name: 'See all' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Find a book' }).click();
    await expect(page).toHaveURL(/\/search/);
  });

  test('never shows another reader’s books, sessions or goal', async ({ page, user, browser }) => {
    void user;
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await createOnboardedUser(otherPage.request, newUser('other'));
    const theirs = await addBook(otherPage.request, WORKS.moby, 'READING');
    await logSession(otherPage.request, theirs, { percentBp: 5000 });
    await setYearlyGoal(otherPage.request, utcToday().getUTCFullYear(), 9);

    await page.goto('/home');

    await expect(
      page.getByRole('heading', { name: "Start by adding the book you're reading" }),
    ).toBeVisible();
    await expect(page.getByText('Moby-Dick')).toHaveCount(0);
    const payload = await homePayload(page.request);
    expect(payload).toMatchObject({ libraryTotal: 0, reading: [] });
    await other.close();
  });

  test('is reachable with the keyboard: Log progress opens and Escape returns focus', async ({
    page,
    user,
  }) => {
    void user;
    await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await page.goto('/home');
    const button = page.getByRole('button', { name: 'Log progress: Frankenstein' });
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Log progress' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(button).toBeFocused();
  });

  test('the Home API refuses an anonymous request', async ({ playwright }) => {
    const anonymous = await playwright.request.newContext({
      baseURL: WEB_URL,
    });
    const res = await anonymous.get('/api/v1/home');
    expect(res.status()).toBe(401);
    await anonymous.dispose();
  });
});

test.describe('Home recent highlights (M6.5)', () => {
  test('says so when there are none', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/home');
    await expect(section(page, 'Recent highlights').getByText('No highlights yet')).toBeVisible();
  });

  test('shows the 3 newest with a link that opens the book', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    for (const [text, page_] of [
      ['The oldest line', 10],
      ['The second line', 20],
      ['The third line', 30],
      ['The newest line', 40],
    ] as const) {
      await addAnnotation(page.request, id, { type: 'HIGHLIGHT', text, page: page_ });
    }
    await addAnnotation(page.request, id, { type: 'BOOKMARK', page: 50 });
    await page.goto('/home');

    const highlights = section(page, 'Recent highlights');
    await expect(highlights.getByRole('listitem')).toHaveCount(3);
    await expect(highlights.getByRole('listitem').first()).toContainText('The newest line');
    await expect(highlights.getByText('The oldest line')).toHaveCount(0);

    await highlights.getByRole('link', { name: 'Frankenstein · p. 40' }).click();
    await expect(page).toHaveURL(new RegExp(`/library/${id}$`));
    await expect(page.getByRole('tab', { name: /Annotations/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  test('cuts a long highlight after 4 lines without widening the page', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.dracula, 'READING');
    await addAnnotation(page.request, id, {
      type: 'HIGHLIGHT',
      text: `${'A very long sentence. '.repeat(200)}${'x'.repeat(300)}`,
      percentBp: 2500,
    });
    await page.goto('/home');

    const quote = section(page, 'Recent highlights').locator('blockquote');
    const lines = await quote.evaluate(
      (el) => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight),
    );
    expect(Math.round(lines)).toBe(4);
    expect(await quote.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(1);
    await expect(page.getByRole('link', { name: /^Dracula · (p\. \d+|25%)$/ })).toBeVisible();
  });

  test('follows what is added and deleted on the book page without a reload', async ({
    page,
    user,
  }) => {
    void user;
    await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await page.goto('/home');
    const highlights = section(page, 'Recent highlights');
    await expect(highlights.getByText('No highlights yet')).toBeVisible();
    const home = page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', { name: 'Home' });

    await page.getByRole('link', { name: /Cover of Frankenstein/ }).click();
    await page.getByRole('button', { name: 'Add highlight' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add highlight' });
    await dialog.getByLabel('Text from the book').fill('It was on a dreary night');
    await dialog.getByLabel('Page (of 280)').fill('42');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    await home.click();
    await expect(highlights.getByText('It was on a dreary night')).toBeVisible();

    await highlights.getByRole('link', { name: 'Frankenstein · p. 42' }).click();
    await page.getByRole('button', { name: 'Delete highlight: p. 42' }).click();
    await page
      .getByRole('dialog', { name: 'Delete highlight?' })
      .getByRole('button', { name: 'Delete' })
      .click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await home.click();
    await expect(highlights.getByText('No highlights yet')).toBeVisible();
  });

  test('leaves out archived books and other readers', async ({ page, user, browser }) => {
    void user;
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await createOnboardedUser(otherPage.request, newUser('other'));
    const theirs = await addBook(otherPage.request, WORKS.moby, 'READING');
    await addAnnotation(otherPage.request, theirs, {
      type: 'HIGHLIGHT',
      text: 'Their private line',
      percentBp: 100,
    });
    const archived = await addBook(page.request, WORKS.pride, 'READING');
    await addAnnotation(page.request, archived, {
      type: 'HIGHLIGHT',
      text: 'An archived line',
      percentBp: 100,
    });
    await archiveBook(page.request, archived);
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/home');

    await expect(section(page, 'Recent highlights').getByText('No highlights yet')).toBeVisible();
    await expect(page.getByText('Their private line')).toHaveCount(0);
    await expect(page.getByText('An archived line')).toHaveCount(0);
    await other.close();
  });
});

test.describe('Home in Spanish (M5.5)', () => {
  test.use({ locale: 'es-ES' });

  test('translates the greeting and every section', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await addBook(page.request, WORKS.moby, 'WANT_TO_READ');
    await page.goto('/home');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      /^(Buenos días|Buenas tardes|Buenas noches), E2E$/,
    );
    for (const heading of [
      'Leyendo ahora',
      'Racha',
      'Meta anual',
      monthName('es'),
      'Citas recientes',
      'Quiero leer',
    ]) {
      await expect(page.getByRole('heading', { name: heading, level: 2 })).toBeVisible();
    }
    await expect(page.getByRole('link', { name: 'Fijar una meta anual' })).toBeVisible();
    await expect(page.getByText('Todavía no hay citas')).toBeVisible();
  });

  test('translates the new-user state', async ({ page, user }) => {
    void user;
    await page.goto('/home');
    await expect(
      page.getByRole('heading', { name: 'Empieza añadiendo el libro que estás leyendo' }),
    ).toBeVisible();
  });
});
