import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { createAdminUser, pendingTitles } from '../support/admin';
import { addBook, createManualBook, WORKS } from '../support/library-api';
import { mutate } from '../support/http';
import { notificationsOf, unreadCountOf } from '../support/notifications';
import { otherReader, uniqueLabel } from '../support/readers';

const NOT_FOUND = 'This page does not exist, or you cannot see it.';

/** Opens the review page of a pending book from the queue, as a reader would. */
async function openFromQueue(page: Page, title: string) {
  await page.goto('/admin');
  await page.getByRole('link', { name: `Review “${title}”` }).click();
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
}

test.describe('admin queue of manual books (S16)', () => {
  test('a visitor goes to sign in and a normal reader gets the not-found page', async ({
    page,
    browser,
  }) => {
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/sign-in/);

    const reader = await otherReader(browser, 'plain');
    const context = await browser.newContext({ storageState: await reader.request.storageState() });
    const own = await context.newPage();
    await own.goto('/admin');
    await expect(own.getByText(NOT_FOUND)).toBeVisible();
    await own.goto('/admin/manual-books/some-id');
    await expect(own.getByText(NOT_FOUND)).toBeVisible();
    await own.getByRole('button', { name: 'Account menu' }).click();
    await expect(own.getByRole('menuitem', { name: 'Admin' })).toHaveCount(0);

    expect((await reader.request.get('/api/v1/admin/manual-books')).status()).toBe(403);
    await context.close();
    await reader.close();
  });

  test('the avatar menu reaches the queue, which lists a pending book with its facts', async ({
    page,
    browser,
  }) => {
    const label = uniqueLabel();
    const creator = await otherReader(browser, `maker${label}`);
    const { workRef } = await createManualBook(creator.request, {
      title: `Queue ${label}`,
      authors: ['Queue Author'],
    });
    await addBook(creator.request, { ref: workRef }, 'WANT_TO_READ');

    await createAdminUser(page.request);
    await page.goto('/home');
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Admin' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: 'Manual books', level: 1 })).toBeVisible();

    const row = page.getByRole('listitem').filter({ hasText: `Queue ${label}` });
    await expect(row).toContainText('Queue Author');
    await expect(row).toContainText(`Added by ${creator.user.username}`);
    await expect(row).toContainText('1 reader has it');
    await creator.close();
  });

  test('the empty queue and a failed load have their own states', async ({ page }) => {
    await createAdminUser(page.request);
    await page.route('**/api/v1/admin/manual-books?*', (route) =>
      route.fulfill({ json: { items: [] } }),
    );
    await page.goto('/admin');
    await expect(page.getByText('No books pending review')).toBeVisible();

    await page.unroute('**/api/v1/admin/manual-books?*');
    let fail = true;
    await page.route('**/api/v1/admin/manual-books?*', (route) =>
      fail
        ? route.fulfill({
            status: 500,
            contentType: 'application/problem+json',
            body: JSON.stringify({
              type: 'about:blank',
              title: 'Error',
              status: 500,
              code: 'INTERNAL_ERROR',
            }),
          })
        : route.continue(),
    );
    await page.goto('/admin');
    await expect(page.getByText('Could not load the queue')).toBeVisible();
    fail = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'Manual books', level: 1 })).toBeVisible();
    await expect(page.getByText('Could not load the queue')).toHaveCount(0);
  });

  test('approve makes the book public: another reader can open it afterwards', async ({
    page,
    browser,
  }) => {
    const label = uniqueLabel();
    const title = `Approve ${label}`;
    const creator = await otherReader(browser, `ap${label}`);
    const stranger = await otherReader(browser, `st${label}`);
    const { workRef } = await createManualBook(creator.request, { title });
    expect((await stranger.request.get(`/api/v1/works/${workRef}`)).status()).toBe(404);

    await createAdminUser(page.request);
    await openFromQueue(page, title);
    await page.getByRole('button', { name: 'Approve' }).click();
    const dialog = page.getByRole('dialog', { name: `Approve “${title}”?` });
    await expect(dialog).toContainText('It becomes public');
    await dialog.getByRole('button', { name: 'Approve' }).click();

    await expect(page.getByText('Book approved.')).toBeVisible();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('link', { name: `Review “${title}”` })).toHaveCount(0);
    expect(await pendingTitles(page.request)).not.toContain(title);

    expect((await stranger.request.get(`/api/v1/works/${workRef}`)).status()).toBe(200);
    expect((await notificationsOf(creator.request)).map((n) => n.type)).toEqual([
      'MANUAL_BOOK_APPROVED',
    ]);
    expect(await notificationsOf(stranger.request)).toEqual([]);
    await creator.close();
    await stranger.close();
  });

  test('reject keeps the book private: its creator still has it, others still cannot', async ({
    page,
    browser,
  }) => {
    const label = uniqueLabel();
    const title = `Reject ${label}`;
    const creator = await otherReader(browser, `rj${label}`);
    const stranger = await otherReader(browser, `sr${label}`);
    const { workRef } = await createManualBook(creator.request, { title });

    await createAdminUser(page.request);
    await openFromQueue(page, title);
    await page.getByRole('button', { name: 'Reject' }).click();
    const dialog = page.getByRole('dialog', { name: `Reject “${title}”?` });
    await expect(dialog).toContainText('It stays private');
    await dialog.getByRole('button', { name: 'Reject' }).click();

    await expect(page.getByText('Book rejected.')).toBeVisible();
    await expect(page.getByRole('link', { name: `Review “${title}”` })).toHaveCount(0);
    expect((await creator.request.get(`/api/v1/works/${workRef}`)).status()).toBe(200);
    expect((await stranger.request.get(`/api/v1/works/${workRef}`)).status()).toBe(404);
    expect(await notificationsOf(creator.request)).toEqual([]);
    await creator.close();
    await stranger.close();
  });

  test('the creator is told in the bell, and the row opens the now public book', async ({
    page,
    browser,
  }) => {
    const label = uniqueLabel();
    const title = `Told ${label}`;
    const creator = await otherReader(browser, `tl${label}`);
    const { workRef } = await createManualBook(creator.request, { title });
    expect(await unreadCountOf(creator.request)).toBe(0);

    const admin = await createAdminUser(page.request);
    expect(admin.username).not.toBe(creator.user.username);
    await mutate(page.request, 'POST', `/api/v1/admin/manual-books/${workRef}/approve`);

    const context = await browser.newContext({
      storageState: await creator.request.storageState(),
    });
    const own = await context.newPage();
    await own.goto('/home');
    await own.getByRole('button', { name: 'Notifications, 1 unread' }).click();
    const row = own
      .getByRole('dialog', { name: 'Notifications' })
      .getByRole('link', { name: new RegExp(`Your book “${title}” was approved`) });
    await expect(row).toBeVisible();
    await row.click();
    await expect(own).toHaveURL(new RegExp(`/works/${workRef}`));
    await expect(own.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    expect(await unreadCountOf(creator.request)).toBe(0);
    await context.close();
    await creator.close();
  });

  test('merge moves the reader to the chosen book after a confirmation that says so', async ({
    page,
    browser,
  }) => {
    const label = uniqueLabel();
    const title = `Merge ${label}`;
    const creator = await otherReader(browser, `mg${label}`);
    const { workRef } = await createManualBook(creator.request, { title });
    await addBook(creator.request, { ref: workRef }, 'READING');

    await createAdminUser(page.request);
    await openFromQueue(page, title);
    const mergeButton = page.getByRole('button', { name: 'Merge into selected book' });
    await expect(mergeButton).toBeDisabled();

    await page.getByLabel('Search for a book').fill('Dracula');
    const result = page.getByRole('radio', { name: /Dracula/ });
    await expect(result).toBeVisible();
    await result.check();
    await expect(page.getByText('Selected: Dracula')).toBeVisible();
    await mergeButton.click();

    const dialog = page.getByRole('dialog', { name: `Merge “${title}”?` });
    await expect(dialog).toContainText('Into “Dracula”');
    await expect(dialog).toContainText('The data of 1 reader moves to it.');
    await expect(dialog).toContainText('This cannot be undone.');
    await dialog.getByRole('button', { name: 'Merge' }).click();

    await expect(page.getByText('Book merged.')).toBeVisible();
    await expect(page).toHaveURL(/\/admin$/);
    expect(await pendingTitles(page.request)).not.toContain(title);

    const library = await creator.request.get('/api/v1/library');
    const body = JSON.stringify(await library.json());
    expect(body).toContain(WORKS.dracula.title);
    expect(body).not.toContain(title);
    await creator.close();
  });

  test('a book reviewed meanwhile shows that on the next decision and returns to the queue', async ({
    page,
    browser,
  }) => {
    const label = uniqueLabel();
    const title = `Stale ${label}`;
    const creator = await otherReader(browser, `sl${label}`);
    const { workRef } = await createManualBook(creator.request, { title });

    await createAdminUser(page.request);
    await openFromQueue(page, title);
    await mutate(page.request, 'POST', `/api/v1/admin/manual-books/${workRef}/reject`);

    await page.getByRole('button', { name: 'Approve' }).click();
    await page
      .getByRole('dialog', { name: `Approve “${title}”?` })
      .getByRole('button', { name: 'Approve' })
      .click();
    await expect(page.getByText('Someone already reviewed this book.')).toBeVisible();
    await expect(page).toHaveURL(/\/admin$/);
    await creator.close();
  });

  test('a book that is not in the queue shows the not-found state with a way back', async ({
    page,
  }) => {
    await createAdminUser(page.request);
    await page.goto('/admin/manual-books/does-not-exist');
    await expect(page.getByText('Book not found')).toBeVisible();
    await page.getByRole('link', { name: 'Back to the queue' }).click();
    await expect(page).toHaveURL(/\/admin$/);
  });

  test('the merge search says when nothing matches and keeps Merge disabled', async ({
    page,
    browser,
  }) => {
    const label = uniqueLabel();
    const title = `Nomatch ${label}`;
    const creator = await otherReader(browser, `nm${label}`);
    await createManualBook(creator.request, { title });

    await createAdminUser(page.request);
    await openFromQueue(page, title);
    await page.getByLabel('Search for a book').fill('qqqzzzxxx');
    await expect(page.getByText('No books found.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Merge into selected book' })).toBeDisabled();
    await creator.close();
  });
});

test.describe('admin queue in Spanish', () => {
  test.use({ locale: 'es-ES' });

  test('the list, the detail and the dialog are translated', async ({ page, browser }) => {
    const label = uniqueLabel();
    const title = `Cola ${label}`;
    const creator = await otherReader(browser, `es${label}`);
    await createManualBook(creator.request, { title });

    await createAdminUser(page.request);
    // The stored language wins over the browser's (SPEC 59).
    await mutate(page.request, 'PATCH', '/api/v1/me/settings', { locale: 'es' });
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Libros manuales', level: 1 })).toBeVisible();
    await page.getByRole('link', { name: `Revisar «${title}»` }).click();
    await expect(
      page.getByRole('heading', { name: 'Fusionar con un libro existente' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Aprobar' }).click();
    const dialog = page.getByRole('dialog', { name: `¿Aprobar «${title}»?` });
    await expect(dialog).toContainText('Pasa a ser público');
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toHaveCount(0);
    await creator.close();
  });
});
