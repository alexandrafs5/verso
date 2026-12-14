import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { send } from '../support/http';
import { addBook, EDITIONS, libraryProgress, logSession, WORKS } from '../support/library-api';
import { createOnboardedUser, newUser } from '../support/users';

const isoDay = (offset = 0) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

const menuOf = (title: string) => `More actions for ${title}`;

/** Opens the Log progress modal of a book from the library card menu. */
async function openModal(page: Page, title: string) {
  await page.getByRole('button', { name: menuOf(title) }).click();
  await page.getByRole('menuitem', { name: 'Log progress' }).click();
  const dialog = page.getByRole('dialog', { name: 'Log progress' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe('Log progress modal (M5.3)', () => {
  test('logs pages from the card menu, with the helper, the toast and the new bar', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await logSession(page.request, id, { page: 140 });
    await page.goto('/library?status=READING');

    const dialog = await openModal(page, 'Frankenstein');
    await expect(dialog.getByRole('radio', { name: 'Pages' })).toBeChecked();
    await dialog.getByLabel('Current page (of 280)').fill('168');
    await expect(dialog.getByText('+28 pages since your last session')).toBeVisible();
    await expect(dialog.getByRole('progressbar', { name: 'Progress preview' })).toHaveAttribute(
      'aria-valuenow',
      '60',
    );
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(page.getByText('Session saved')).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole('progressbar', { name: 'Progress in Frankenstein' }),
    ).toHaveAttribute('aria-valuenow', '60');
    expect(await libraryProgress(page.request, id)).toMatchObject({ currentPage: 168 });
  });

  test('is only offered for a book being read', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'WANT_TO_READ');
    await page.goto('/library');
    await page.getByRole('button', { name: menuOf('Dracula') }).click();
    await expect(page.getByRole('menuitemradio', { name: 'Reading' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Log progress' })).toHaveCount(0);
  });

  test('remembers the toggle per book and leaves the other books alone', async ({ page, user }) => {
    void user;
    const first = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await addBook(page.request, WORKS.pride, 'READING', { editionRef: EDITIONS.pride480 });
    await page.goto('/library?status=READING');

    const dialog = await openModal(page, 'Frankenstein');
    // The radio is visually hidden, so click its label as a reader would.
    await dialog.locator('label', { hasText: 'Percent' }).click();
    await expect(dialog.getByRole('radio', { name: 'Percent' })).toBeChecked();
    await expect(dialog.getByLabel('Current percentage')).toBeVisible();
    await dialog.getByLabel('Current percentage').fill('25');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    expect(await libraryProgress(page.request, first)).toMatchObject({
      style: 'PERCENT',
      percentBp: 2500,
    });

    const again = await openModal(page, 'Frankenstein');
    await expect(again.getByRole('radio', { name: 'Percent' })).toBeChecked();
    await again.getByRole('button', { name: 'Cancel' }).click();

    const other = await openModal(page, 'Pride and Prejudice');
    await expect(other.getByRole('radio', { name: 'Pages' })).toBeChecked();
  });

  test('a book without a page count is always percentage and has no toggle', async ({
    page,
    user,
  }) => {
    void user;
    await addBook(page.request, WORKS.pride, 'READING', { editionRef: EDITIONS.prideNoPages });
    await page.goto('/library?status=READING');

    const dialog = await openModal(page, 'Pride and Prejudice');
    await expect(dialog.getByLabel('Current percentage')).toBeVisible();
    await expect(dialog.getByRole('radio')).toHaveCount(0);
  });

  test('saves a past day and refuses a future one', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await page.goto('/library?status=READING');

    const dialog = await openModal(page, 'Frankenstein');
    await expect(dialog.getByLabel('Date')).toHaveAttribute('max', /^\d{4}-\d{2}-\d{2}$/);
    await dialog.getByLabel('Current page (of 280)').fill('40');
    await dialog.getByLabel('Date').fill(isoDay(-3));
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();

    const res = await page.request.get(`/api/v1/library/${id}/sessions`);
    const body = (await res.json()) as { items: { localDate: string; toPage: number }[] };
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({ toPage: 40, localDate: isoDay(-3) });

    const again = await openModal(page, 'Frankenstein');
    await again.getByLabel('Current page (of 280)').fill('50');
    await again.getByLabel('Date').fill(isoDay(5));
    await again.getByRole('button', { name: 'Save' }).click();
    await expect(again.getByText('The date cannot be in the future')).toBeVisible();
  });

  test('shows field errors and keeps the modal open when the save fails', async ({
    page,
    user,
  }) => {
    void user;
    await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await page.goto('/library?status=READING');

    const dialog = await openModal(page, 'Frankenstein');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText('Enter where you are now')).toBeVisible();
    await dialog.getByLabel('Current page (of 280)').fill('281');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText('That is past the end of the book')).toBeVisible();

    await dialog.getByLabel('Current page (of 280)').fill('100');
    await page.route('**/api/v1/library/*/sessions', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/problem+json',
        body: JSON.stringify({
          type: 'about:blank',
          title: 'Error',
          status: 500,
          code: 'INTERNAL',
        }),
      }),
    );
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('We could not save the session. Try again.');
    await expect(dialog).toBeVisible();

    await page.unroute('**/api/v1/library/*/sessions');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Session saved')).toBeVisible();
  });

  test('asks "Did you finish it?" at the last page: Not yet keeps it, Yes finishes it', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await page.goto('/library?status=READING');

    const dialog = await openModal(page, 'Frankenstein');
    await dialog.getByLabel('Current page (of 280)').fill('280');
    await dialog.getByRole('button', { name: 'Save' }).click();
    const finish = page.getByRole('dialog', { name: 'Did you finish it?' });
    await expect(finish).toBeVisible();
    await finish.getByRole('button', { name: 'Not yet' }).click();
    await expect(finish).toBeHidden();
    await expect(page.getByRole('tab', { name: 'Reading 1' })).toBeVisible();
    expect(await libraryProgress(page.request, id)).toMatchObject({ percentBp: 10000 });

    const again = await openModal(page, 'Frankenstein');
    await again.getByLabel('Current page (of 280)').fill('280');
    await again.getByRole('button', { name: 'Save' }).click();
    const second = page.getByRole('dialog', { name: 'Did you finish it?' });
    await second.getByRole('button', { name: 'Yes, I finished it' }).click();

    await expect(page.getByTestId('finish-shimmer')).toBeVisible();
    await expect(page.getByText('Marked as read. Well done.').first()).toBeVisible();
    // The book leaves the Reading tab; the dialog stays for the optional rating (SPEC 28).
    await expect(page.getByText('How would you rate it?')).toBeVisible();
    await page.getByRole('button', { name: 'Skip' }).click();
    await page.getByRole('button', { name: 'Not now' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByRole('tab', { name: 'Read 1' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Reading 0' })).toBeVisible();
  });

  test('works with the keyboard only', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await page.goto('/library?status=READING');

    const trigger = page.getByRole('button', { name: menuOf('Frankenstein') });
    await trigger.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: 'Log progress' }).focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Log progress' });
    await expect(dialog.getByLabel('Current page (of 280)')).toBeFocused();
    await page.keyboard.type('90');
    await page.keyboard.press('Enter');

    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('Escape closes the modal without saving', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await page.goto('/library?status=READING');
    const dialog = await openModal(page, 'Frankenstein');
    await dialog.getByLabel('Current page (of 280)').fill('90');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    expect(await libraryProgress(page.request, id)).toMatchObject({ currentPage: null });
  });

  test('is offered on the list view too', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await page.goto('/library?status=READING');
    await page.getByRole('button', { name: 'List' }).click();
    await page.getByRole('button', { name: 'Log progress: Frankenstein' }).click();
    await expect(page.getByRole('dialog', { name: 'Log progress' })).toBeVisible();
  });

  test('the progress style is private to its owner and needs a session', async ({
    page,
    user,
    browser,
    playwright,
    baseURL,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });

    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await createOnboardedUser(otherPage.request, newUser('intruder'));
    const forbidden = await send(otherPage.request, 'PATCH', `/api/v1/library/${id}`, {
      progressStyle: 'PERCENT',
    });
    await other.close();
    expect(forbidden.status()).toBe(404);

    const anonymous = await playwright.request.newContext({ baseURL });
    const unauthorized = await send(anonymous, 'PATCH', `/api/v1/library/${id}`, {
      progressStyle: 'PERCENT',
    });
    await anonymous.dispose();
    expect(unauthorized.status()).toBe(401);

    expect(await libraryProgress(page.request, id)).toMatchObject({ style: 'PAGES' });
  });
});

test.describe('Log progress modal in Spanish', () => {
  test.use({ locale: 'es-ES' });

  test('shows the Spanish copy', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await logSession(page.request, (await firstBookId(page)) ?? '', { page: 100 });
    await page.goto('/library?status=READING');
    await page.getByRole('button', { name: /Más acciones/ }).click();
    await page.getByRole('menuitem', { name: 'Registrar progreso' }).click();

    const dialog = page.getByRole('dialog', { name: 'Registrar progreso' });
    await dialog.getByLabel('Página actual (de 280)').fill('120');
    await expect(dialog.getByText('+20 páginas desde tu última sesión')).toBeVisible();
    await dialog.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Sesión guardada')).toBeVisible();
  });
});

async function firstBookId(page: Page): Promise<string | undefined> {
  const res = await page.request.get('/api/v1/library?limit=60');
  const body = (await res.json()) as { items: { userBookId: string }[] };
  return body.items[0]?.userBookId;
}
