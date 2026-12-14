import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { scan, useColorScheme } from '../support/a11y';
import { csvFixture } from '../support/imports-api';
import { notificationsOf } from '../support/notifications';
import { createOnboardedUser, newUser } from '../support/users';

const CATALOG = csvFixture('goodreads-fake-catalog.csv');
const UPLOAD = 'Drop your Goodreads CSV here';

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const upload = (page: Page, name: string, buffer: Buffer) =>
  page.getByLabel(UPLOAD).setInputFiles({ name, mimeType: 'text/csv', buffer });
const figures = (page: Page) => page.locator('dl');

type LibraryItem = { title: string; status: string; tags: { name: string; color: string }[] };
const library = async (page: Page) => {
  const res = await page.request.get('/api/v1/library?limit=50');
  return ((await res.json()) as { items: LibraryItem[] }).items;
};

test.describe('Goodreads import screens (M11.4)', () => {
  // pg-boss hands the worker one job every 10 s, and the other import tests queue jobs too.
  test.setTimeout(240_000);

  test('imports a file from upload to summary and resolves the doubtful books', async ({
    page,
    user,
    playwright,
  }) => {
    void user;
    await page.goto('/settings/data');
    await page.getByRole('link', { name: 'Start an import' }).click();
    await expect(heading(page, 'Bring your Goodreads library')).toBeVisible();

    await upload(page, 'books.txt', CATALOG);
    await expect(page.getByText('This isn’t a CSV file.', { exact: false })).toBeVisible();
    await upload(page, 'books.csv', Buffer.from('Name,Writer\nA,B\n'));
    await expect(
      page.getByText('This doesn’t look like a Goodreads export', { exact: false }),
    ).toBeVisible();

    await upload(page, 'goodreads.csv', CATALOG);
    await expect(heading(page, 'Map your shelves')).toBeVisible();
    await page.getByRole('combobox', { name: 'Where dnf goes' }).click();
    await page.getByRole('option', { name: 'Tag', exact: true }).click();
    await page
      .getByRole('group', { name: 'Tag color for dnf' })
      .getByRole('radio', { name: 'Wine' })
      .check({ force: true });
    await page.getByRole('button', { name: 'Start import' }).click();

    await expect(heading(page, 'Importing your library')).toBeVisible();
    await page.reload();
    await expect(heading(page, 'Import finished')).toBeVisible({ timeout: 200_000 });
    await expect(figures(page)).toContainText('6');
    await expect(page.getByText('1 row skipped')).toBeVisible();
    const review = page.getByRole('list', { name: 'Books to review' });
    await expect(review.getByRole('listitem')).toHaveCount(3);
    await scan(page);
    await useColorScheme(page, 'dark');
    await scan(page);

    const tags = (await library(page)).flatMap((book) => book.tags);
    expect(tags).toContainEqual(expect.objectContaining({ name: 'dnf', color: 'WINE' }));

    // Keep one as a manual book.
    await page.getByRole('button', { name: 'Keep as manual book: Dracula Untold' }).click();
    await expect(review.getByRole('listitem')).toHaveCount(2);
    await expect(figures(page)).toContainText('7');

    // Pick the right book for another. Closing the dialog gives the focus back.
    const find = page.getByRole('button', { name: 'Find the right book: The Unwritten Tome' });
    const dialog = page.getByRole('dialog');
    await find.click();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(find).toBeFocused();
    await find.click();
    await dialog.getByRole('searchbox', { name: 'Search for a book' }).fill('Pedro Paramo');
    await dialog
      .getByRole('radio', { name: /Pedro Páramo/ })
      .first()
      .check();
    await scan(page);
    await dialog.getByRole('button', { name: 'Add this book' }).click();
    await expect(review.getByRole('listitem')).toHaveCount(1);
    await expect(figures(page)).toContainText('8');

    const titles = (await library(page)).map((book) => book.title);
    expect(titles).toContain('Dracula Untold');
    expect(titles).toContain('Pedro Páramo');

    // The notification leads back here.
    const notes = await notificationsOf(page.request);
    expect(notes.map((note) => note.type)).toContain('IMPORT_FINISHED');
    await page.goto('/notifications');
    await page.getByText('Your Goodreads import finished').click();
    await expect(page).toHaveURL(/\/import$/);
    await expect(review.getByRole('listitem')).toHaveCount(1);

    // Another user sees an empty first step and cannot touch the job.
    const latest = await (await page.request.get('/api/v1/imports/latest')).json();
    const jobId = (latest as { job: { id: string } }).job.id;
    const items = await (
      await page.request.get(`/api/v1/imports/${jobId}/items?status=NEEDS_REVIEW`)
    ).json();
    const itemId = (items as { items: { id: string }[] }).items[0]!.id;
    const resolveUrl = `/api/v1/imports/${jobId}/items/${itemId}/resolve`;
    const baseURL = test.info().project.use.baseURL!;
    const options = { headers: { origin: baseURL }, data: { action: 'MANUAL' } };

    const visitor = await playwright.request.newContext({ baseURL });
    expect((await visitor.post(resolveUrl, options)).status()).toBe(401);
    await createOnboardedUser(visitor, newUser('bystander'));
    expect((await visitor.post(resolveUrl, options)).status()).toBe(404);
    expect(await (await visitor.get('/api/v1/imports/latest')).json()).toEqual({ job: null });
    await visitor.dispose();

    await page.getByRole('button', { name: 'Import another file' }).click();
    await expect(heading(page, 'Bring your Goodreads library')).toBeVisible();
  });

  test('a visitor without a session is sent to sign in', async ({ page }) => {
    await page.goto('/import');
    await expect(page).toHaveURL(/\/sign-in/);
  });
});
