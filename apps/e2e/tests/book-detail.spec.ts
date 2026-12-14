import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { mutate } from '../support/http';
import {
  addBook,
  archiveBook,
  bookDetail,
  bookReadings,
  createTag,
  EDITIONS,
  logSession,
  WORKS,
} from '../support/library-api';
import { createOnboardedUser, newUser } from '../support/users';

const isoDay = (offset = 0) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

const menuOf = (title: string) => `More actions for ${title}`;

/** Rates from 1 to 10 with one decimal, so the rating input is a number field. */
async function rateInTens(page: Page) {
  await mutate(page.request, 'PATCH', '/api/v1/me/settings', { ratingStyle: 'DECIMAL_10' });
}

/** Adds a Frankenstein (280 pages) being read and opens its S8 page. */
async function openReading(page: Page, sessions: number[] = []) {
  const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
    editionRef: EDITIONS.frankenstein280,
  });
  for (const value of sessions) await logSession(page.request, id, { page: value });
  await page.goto(`/library/${id}`);
  // By position: the name follows the language. Sessions is the second tab.
  await page.getByRole('tab').nth(1).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Frankenstein' })).toBeVisible();
  return id;
}

test.describe('S8 book detail: opening and header (M5.4)', () => {
  test('a library card opens the book, with edition, progress and tabs', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await logSession(page.request, id, { page: 140 });
    await page.goto('/library');
    await page
      .getByRole('link', { name: /Cover of Frankenstein/ })
      .first()
      .click();

    await expect(page).toHaveURL(new RegExp(`/library/${id}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Frankenstein' })).toBeVisible();
    await expect(page.getByText(/Edition: .*280 pages/)).toBeVisible();
    await expect(page.getByText('p. 140 of 280')).toBeVisible();
    await expect(page.getByRole('progressbar', { name: 'Reading progress' })).toHaveAttribute(
      'aria-valuenow',
      '50',
    );
    await expect(page.getByRole('tab')).toHaveText([
      'Annotations',
      'Sessions',
      'Readings',
      'Review',
    ]);
    await expect(page.getByRole('button', { name: 'Library' })).toBeVisible();
  });

  test('"Go to my book" on the work page opens the same page', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.dracula, 'WANT_TO_READ');
    await page.goto(`/works/${encodeURIComponent(WORKS.dracula.ref)}`);
    await page.getByRole('link', { name: 'Go to my book' }).click();
    await expect(page).toHaveURL(new RegExp(`/library/${id}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Dracula' })).toBeVisible();
  });

  test('shows "Read ×2" for a twice-read book', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.emma, 'READ');
    await mutate(page.request, 'POST', `/api/v1/library/${id}/reread`);
    await mutate(page.request, 'POST', `/api/v1/library/${id}/finish`);
    await page.goto(`/library/${id}`);
    await expect(page.getByText('Reread · Read 2×')).toBeVisible();
  });

  test('another edition can be saved from the header', async ({ page, user }) => {
    void user;
    const id = await openReading(page, [140]);
    await page.getByRole('button', { name: 'Change' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose an edition' });
    await dialog.getByRole('button', { name: /166 pages/ }).click();
    await expect(
      dialog.getByText(/Your progress will be converted: p\. 140 of 280 \(50%\) → p\. 83 of 166/),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByText(/Edition: .*166 pages/)).toBeVisible();
    await expect
      .poll(
        async () =>
          ((await bookDetail(page.request, id))['edition'] as { pageCount: number }).pageCount,
      )
      .toBe(166);
  });
});

test.describe('S8 rating, status, tags and menu (M5.4)', () => {
  test('sets and clears a rating in the user scale', async ({ page, user }) => {
    void user;
    await rateInTens(page);
    const id = await openReading(page);
    await expect(page.getByLabel('Rating value')).toHaveCount(0);
    await mutate(page.request, 'POST', `/api/v1/library/${id}/finish`);
    await page.reload();
    await page.getByLabel('Rating value').fill('8.5');
    await expect.poll(async () => (await bookDetail(page.request, id))['rating']).toBe(85);
    await page.reload();
    await expect(page.getByLabel('Rating value')).toHaveValue('8.5');
    await page.getByRole('button', { name: 'Clear rating' }).click();
    await expect.poll(async () => (await bookDetail(page.request, id))['rating']).toBeNull();
  });

  test('adjusts quarter stars with the buttons and shows the value', async ({ page, user }) => {
    void user;
    await mutate(page.request, 'PATCH', '/api/v1/me/settings', { ratingStyle: 'STARS_QUARTER' });
    const id = await openReading(page);
    await mutate(page.request, 'POST', `/api/v1/library/${id}/finish`);
    await page.reload();
    const raise = page.getByRole('button', { name: 'Raise rating' });
    await expect(page.getByText('Tap the stars or use − and + to adjust.')).toBeVisible();
    await raise.click();
    await raise.click();
    await raise.click();
    await expect(page.getByText('0.75 stars of 5')).toBeVisible();
    await page.getByRole('button', { name: 'Lower rating' }).click();
    await expect.poll(async () => (await bookDetail(page.request, id))['rating']).toBe(10);
  });

  test('changing the status updates the header and the readings tab', async ({ page, user }) => {
    void user;
    const id = await openReading(page, [140]);
    await page.getByRole('button', { name: 'Reading', exact: true }).click();
    await page.getByRole('menuitemradio', { name: 'Read', exact: true }).click();
    await expect(page.getByText('Status changed to Read')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Read', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log progress' })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Readings' }).click();
    await expect(page.getByText(/· finished/)).toBeVisible();
    expect((await bookDetail(page.request, id))['status']).toBe('READ');
  });

  test('the menu offers the actions of each status and they work', async ({ page, user }) => {
    void user;
    const id = await openReading(page, [100]);
    const menu = page.getByRole('button', { name: menuOf('Frankenstein') });

    await menu.click();
    await expect(page.getByRole('menuitem')).toHaveText([
      'Abandon',
      'Hide from my profile',
      'Remove from library',
    ]);
    await page.getByRole('menuitem', { name: 'Abandon' }).click();
    await expect(page.getByRole('button', { name: 'Abandoned', exact: true })).toBeVisible();

    await menu.click();
    await expect(page.getByRole('menuitem')).toHaveText([
      'Resume',
      'Start over',
      'Hide from my profile',
      'Remove from library',
    ]);
    await page.getByRole('menuitem', { name: 'Start over' }).click();
    await expect(page.getByRole('button', { name: 'Reading', exact: true })).toBeVisible();
    await page.getByRole('tab', { name: 'Readings' }).click();
    await expect(page.getByText('Reading 2')).toBeVisible();
    expect((await bookReadings(page.request, id)).map((r) => [r.number, r.state])).toEqual([
      [2, 'IN_PROGRESS'],
      [1, 'ABANDONED'],
    ]);

    await page.getByRole('button', { name: 'Reading', exact: true }).click();
    await page.getByRole('menuitemradio', { name: 'Read', exact: true }).click();
    await menu.click();
    await expect(page.getByRole('menuitem')).toHaveText([
      'Reread',
      'Hide from my profile',
      'Remove from library',
    ]);
    await page.getByRole('menuitem', { name: 'Reread' }).click();
    await expect(page.getByRole('button', { name: 'Reading', exact: true })).toBeVisible();
    await expect(page.getByText('Reading 3')).toBeVisible();
  });

  test('adds and removes a tag, and it persists after a reload', async ({ page, user }) => {
    void user;
    await createTag(page.request, 'Gothic', 'WINE');
    await openReading(page);
    await page.getByRole('button', { name: 'Add tag' }).click();
    await page.getByRole('menuitem', { name: 'Gothic' }).click();
    await expect(page.getByRole('button', { name: 'Remove tag Gothic' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Remove tag Gothic' })).toBeVisible();
    await page.getByRole('button', { name: 'Remove tag Gothic' }).click();
    await expect(page.getByRole('button', { name: 'Add tag' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove tag Gothic' })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Add tag' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove tag Gothic' })).toHaveCount(0);
  });
});

test.describe('S8 log progress and finish (M5.4)', () => {
  test('Log progress from the header updates the bar and the sessions tab', async ({
    page,
    user,
  }) => {
    void user;
    await openReading(page, [100]);
    await page.getByRole('button', { name: 'Log progress' }).click();
    const dialog = page.getByRole('dialog', { name: 'Log progress' });
    await dialog.getByLabel('Current page (of 280)').fill('168');
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(page.getByText('Session saved')).toBeVisible();
    await expect(page.getByText('p. 168 of 280')).toBeVisible();
    await expect(page.getByRole('progressbar', { name: 'Reading progress' })).toHaveAttribute(
      'aria-valuenow',
      '60',
    );
    await expect(page.getByText('100 → 168')).toBeVisible();
  });

  test('finishing offers an optional rating that is saved', async ({ page, user }) => {
    void user;
    await rateInTens(page);
    const id = await openReading(page, [200]);
    await page.getByRole('button', { name: 'Log progress' }).click();
    const dialog = page.getByRole('dialog', { name: 'Log progress' });
    await dialog.getByLabel('Current page (of 280)').fill('280');
    await dialog.getByRole('button', { name: 'Save' }).click();
    const finish = page.getByRole('dialog', { name: 'Did you finish it?' });
    await finish.getByRole('button', { name: 'Yes, I finished it' }).click();

    await expect(page.getByTestId('finish-shimmer')).toBeVisible();
    // The title changes once the book is finished.
    const done = page.getByRole('dialog', { name: 'Finished' });
    await expect(done.getByText('How would you rate it?')).toBeVisible();
    await done.getByLabel('Rating value').fill('9');
    await done.getByRole('button', { name: 'Save rating' }).click();
    await done.getByRole('button', { name: 'Not now' }).click();
    await expect(done).toBeHidden();
    await expect.poll(async () => (await bookDetail(page.request, id))['rating']).toBe(90);
    await expect(page.getByRole('button', { name: 'Read', exact: true })).toBeVisible();
  });

  test('a book that already has a rating skips the rating step', async ({ page, user }) => {
    void user;
    const id = await openReading(page, [200]);
    // Rated when Read, then read again: the rating stays and the next finish does not ask.
    await mutate(page.request, 'POST', `/api/v1/library/${id}/finish`);
    await mutate(page.request, 'PATCH', `/api/v1/library/${id}`, { rating: 70 });
    await mutate(page.request, 'POST', `/api/v1/library/${id}/reread`);
    await page.reload();
    await page.getByRole('button', { name: 'Log progress' }).click();
    const dialog = page.getByRole('dialog', { name: 'Log progress' });
    await dialog.getByLabel('Current page (of 280)').fill('280');
    await dialog.getByRole('button', { name: 'Save' }).click();
    const finish = page.getByRole('dialog', { name: 'Did you finish it?' });
    await finish.getByRole('button', { name: 'Yes, I finished it' }).click();
    await expect(page.getByTestId('finish-shimmer')).toBeVisible();
    await expect(page.getByText('How would you rate it?')).toHaveCount(0);
    // Without the rating step only the review is offered (SPEC 34).
    await page.getByRole('button', { name: 'Not now' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  });
});

test.describe('S8 Sessions tab (M5.4)', () => {
  test('says there are no sessions yet and offers Log progress', async ({ page, user }) => {
    void user;
    await openReading(page);
    await expect(page.getByRole('heading', { name: 'No sessions yet' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log progress' })).toHaveCount(2);
  });

  test('lists sessions newest first with range and pages read', async ({ page, user }) => {
    void user;
    await openReading(page, [100, 150]);
    const rows = page.getByRole('region', { name: 'Sessions' }).getByRole('listitem');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('100 → 150');
    await expect(rows.first()).toContainText('50 pages');
    await expect(rows.last()).toContainText('0 → 100');
  });

  test('edits a session and the progress follows', async ({ page, user }) => {
    void user;
    const id = await openReading(page, [100, 150]);
    await page
      .getByRole('button', { name: /Edit session of/ })
      .first()
      .click();
    const dialog = page.getByRole('dialog', { name: 'Edit session' });
    await dialog.getByLabel('Page (of 280)').fill('200');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('p. 200 of 280')).toBeVisible();
    await expect(page.getByText('100 → 200')).toBeVisible();
    expect(
      ((await bookDetail(page.request, id))['progress'] as { currentPage: number }).currentPage,
    ).toBe(200);
  });

  test('shows a field error when the page is past the end', async ({ page, user }) => {
    void user;
    await openReading(page, [100]);
    await page.getByRole('button', { name: /Edit session of/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit session' });
    await dialog.getByLabel('Page (of 280)').fill('999');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText('That is past the end of the book')).toBeVisible();
  });

  test('asks before deleting, then removes the row and recomputes the progress', async ({
    page,
    user,
  }) => {
    void user;
    const id = await openReading(page, [100, 150]);
    await page
      .getByRole('button', { name: /Delete session of/ })
      .first()
      .click();
    const dialog = page.getByRole('dialog', { name: 'Delete this session?' });
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('region', { name: 'Sessions' }).getByRole('listitem')).toHaveCount(
      2,
    );

    await page
      .getByRole('button', { name: /Delete session of/ })
      .first()
      .click();
    await page
      .getByRole('dialog', { name: 'Delete this session?' })
      .getByRole('button', { name: 'Delete session' })
      .click();
    await expect(page.getByText('Session deleted')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Sessions' }).getByRole('listitem')).toHaveCount(
      1,
    );
    await expect(page.getByText('p. 100 of 280')).toBeVisible();
    expect(
      ((await bookDetail(page.request, id))['progress'] as { currentPage: number }).currentPage,
    ).toBe(100);
  });

  test('loads more sessions past the first page', async ({ page, user }) => {
    void user;
    const values = Array.from({ length: 32 }, (_, n) => n + 1);
    await openReading(page, values);
    const rows = page.getByRole('region', { name: 'Sessions' }).getByRole('listitem');
    await expect(rows).toHaveCount(30);
    await page.getByRole('button', { name: 'Load more' }).click();
    await expect(rows).toHaveCount(32);
    await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);
  });
});

test.describe('S8 Readings tab (M5.4)', () => {
  test('shows each reading with its dates, "Date unknown" and where an abandoned one stopped', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READ', {
      startedOn: '2025-01-02',
      finishedOn: '2025-02-10',
      editionRef: EDITIONS.frankenstein280,
    });
    await mutate(page.request, 'POST', `/api/v1/library/${id}/reread`);
    await logSession(page.request, id, { page: 120 });
    await mutate(page.request, 'POST', `/api/v1/library/${id}/abandon`);
    await page.goto(`/library/${id}`);
    await page.getByRole('tab', { name: 'Readings' }).click();

    await expect(page.getByText(/Jan 2, 2025 – Feb 10, 2025 · finished/)).toBeVisible();
    await expect(page.getByText(/Abandoned at p\. 120/)).toBeVisible();

    const [reading] = await bookReadings(page.request, id);
    await mutate(page.request, 'PATCH', `/api/v1/readings/${reading?.id}`, { startedOn: null });
    await page.reload();
    await page.getByRole('tab', { name: 'Readings' }).click();
    await expect(page.getByText(/started Date unknown · Abandoned at p\. 120/)).toBeVisible();
  });

  test('edits the dates of a finished reading', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READ', {
      startedOn: '2025-01-02',
      finishedOn: '2025-02-10',
    });
    await page.goto(`/library/${id}`);
    await page.getByRole('tab', { name: 'Readings' }).click();
    await page.getByRole('button', { name: 'Edit dates of reading 1' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit dates of reading 1' });
    await dialog.getByLabel('Start date').fill('2025-01-05');
    await dialog.getByLabel('Finish date').fill('2025-02-20');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/Jan 5, 2025 – Feb 20, 2025 · finished/)).toBeVisible();
    expect((await bookReadings(page.request, id))[0]).toMatchObject({
      startedOn: '2025-01-05',
      finishedOn: '2025-02-20',
    });
  });

  test('clears a date and shows "Date unknown"', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READ', {
      startedOn: '2025-01-02',
      finishedOn: '2025-02-10',
    });
    await page.goto(`/library/${id}`);
    await page.getByRole('tab', { name: 'Readings' }).click();
    await page.getByRole('button', { name: 'Edit dates of reading 1' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit dates of reading 1' });
    await dialog.getByRole('button', { name: 'Clear' }).last().click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(/Jan 2, 2025 – Date unknown · finished/)).toBeVisible();
  });

  test('shows the API error under the form for a finish before the start', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READ', {
      startedOn: '2025-01-02',
      finishedOn: '2025-02-10',
    });
    await page.goto(`/library/${id}`);
    await page.getByRole('tab', { name: 'Readings' }).click();
    await page.getByRole('button', { name: 'Edit dates of reading 1' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit dates of reading 1' });
    await dialog.getByLabel('Finish date').fill('2024-12-01');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText('The finish date cannot be before the start date')).toBeVisible();
    expect((await bookReadings(page.request, id))[0]?.finishedOn).toBe('2025-02-10');
  });

  test('the date fields stop at today and an open reading has no finish date', async ({
    page,
    user,
  }) => {
    void user;
    const id = await openReading(page);
    await page.getByRole('tab', { name: 'Readings' }).click();
    await page.getByRole('button', { name: 'Edit dates of reading 1' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit dates of reading 1' });
    await expect(dialog.getByLabel('Finish date')).toHaveCount(0);
    await expect(dialog.getByLabel('Start date')).toHaveAttribute('max', isoDay());
    const [reading] = await bookReadings(page.request, id);
    expect(reading?.state).toBe('IN_PROGRESS');
  });
});

test.describe('S8 removal and access (M5.4)', () => {
  test('Remove from library archives the book and returns to the library', async ({
    page,
    user,
  }) => {
    void user;
    const id = await openReading(page);
    await page.getByRole('button', { name: menuOf('Frankenstein') }).click();
    await page.getByRole('menuitem', { name: 'Remove from library' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Archive' }).click();

    await expect(page).toHaveURL(/\/library$/);
    await expect(page.getByText('Your library is empty')).toBeVisible();
    const res = await page.request.get(`/api/v1/library/${id}`);
    expect(res.status()).toBe(404);
  });

  test("another user's book, an archived book and a bad id show the not-found state", async ({
    page,
    browser,
    user,
  }) => {
    void user;
    const owner = newUser('owner');
    const context = await browser.newContext();
    const ownerPage = await context.newPage();
    await createOnboardedUser(ownerPage.request, owner);
    const foreign = await addBook(ownerPage.request, WORKS.dracula, 'READING');
    await context.close();

    for (const path of [`/library/${foreign}`, '/library/not-an-id']) {
      await page.goto(path);
      await expect(
        page.getByRole('heading', { name: 'We could not find this book' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Go to library' }).click();
      await expect(page).toHaveURL(/\/library$/);
    }

    const mine = await addBook(page.request, WORKS.emma, 'READ');
    await archiveBook(page.request, mine);
    await page.goto(`/library/${mine}`);
    await expect(page.getByRole('heading', { name: 'We could not find this book' })).toBeVisible();
  });

  test('another user cannot read or edit a book or its readings through the API', async ({
    page,
    browser,
    user,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.dracula, 'READ', {
      startedOn: '2025-01-02',
      finishedOn: '2025-02-10',
    });
    const [reading] = await bookReadings(page.request, id);

    const context = await browser.newContext();
    const strangerPage = await context.newPage();
    await createOnboardedUser(strangerPage.request, newUser('stranger'));
    expect((await strangerPage.request.get(`/api/v1/library/${id}`)).status()).toBe(404);
    expect((await strangerPage.request.get(`/api/v1/library/${id}/readings`)).status()).toBe(404);
    const patch = await strangerPage.request.patch(`/api/v1/readings/${reading?.id}`, {
      data: { startedOn: null },
      headers: { origin: 'http://localhost:3100' },
    });
    expect(patch.status()).toBe(404);
    await context.close();
    expect((await bookReadings(page.request, id))[0]?.startedOn).toBe('2025-01-02');
  });

  test('an anonymous visitor is sent to sign in', async ({ page }) => {
    await page.goto('/library/0190f0f0-1234-7abc-8def-000000000001');
    await expect(page).toHaveURL(/sign-in/);
  });
});

test.describe('S8 in Spanish (M5.4)', () => {
  test.use({ locale: 'es-ES' });

  test('tabs, rating and dialogs are translated', async ({ page, user }) => {
    void user;
    const id = await openReading(page, [140]);
    await mutate(page.request, 'POST', `/api/v1/library/${id}/finish`);
    await page.reload();
    await expect(page.getByRole('tab', { name: 'Sesiones' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Lecturas' })).toBeVisible();
    await expect(page.getByText('Tu valoración')).toBeVisible();
    await page.getByRole('tab', { name: 'Lecturas' }).click();
    await page.getByRole('button', { name: 'Editar las fechas de la lectura 1' }).click();
    await expect(
      page.getByRole('dialog', { name: 'Editar las fechas de la lectura 1' }),
    ).toBeVisible();
    await expect(page.getByLabel('Fecha de inicio')).toBeVisible();
  });
});
