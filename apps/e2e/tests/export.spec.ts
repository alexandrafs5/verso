import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { mutate } from '../support/http';
import { addBook, archiveBook, createTag, setBookTags, WORKS } from '../support/library-api';
import { createOnboardedUser, newUser } from '../support/users';

/** Presses a button and returns the saved file. */
async function download(page: Page, button: string) {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: button }).click(),
  ]);
  return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf8') };
}

test.describe('library export (M11.5)', () => {
  test('downloads the library as CSV and as JSON', async ({ page, user }) => {
    void user;
    const dracula = await addBook(page.request, WORKS.dracula, 'READ');
    const tag = await createTag(page.request, 'Keepers', 'FOREST');
    await setBookTags(page.request, dracula, [tag]);
    await mutate(page.request, 'PUT', `/api/v1/library/${dracula}/review`, {
      body: 'Still bites.',
      visibility: 'PRIVATE',
      containsSpoilers: null,
    });
    await mutate(page.request, 'POST', `/api/v1/library/${dracula}/annotations`, {
      type: 'HIGHLIGHT',
      text: 'Listen to them',
      percentBp: 1000,
    });
    const emma = await addBook(page.request, WORKS.emma, 'WANT_TO_READ');
    await archiveBook(page.request, emma);

    await page.goto('/settings/data');
    await expect(page.getByRole('heading', { name: 'Export your library' })).toBeVisible();

    const csv = await download(page, 'Download CSV');
    expect(csv.name).toMatch(/^verso-library-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(csv.text).toContain('Title,Author,Additional Authors,ISBN');
    expect(csv.text).toContain('Dracula');
    expect(csv.text).toContain('Keepers');
    expect(csv.text).toContain('Still bites.');
    // Archived books leave the library, not the file.
    expect(csv.text).toContain('Emma');

    const json = await download(page, 'Download JSON');
    expect(json.name).toMatch(/^verso-library-\d{4}-\d{2}-\d{2}\.json$/);
    const file = JSON.parse(json.text) as {
      books: { title: string; annotations: { text: string }[] }[];
    };
    expect(file.books.map((book) => book.title)).toEqual(['Dracula', 'Emma']);
    expect(file.books[0]?.annotations).toMatchObject([{ text: 'Listen to them' }]);
    await expect(page.getByRole('button', { name: 'Download JSON' })).toBeEnabled();
  });

  test('an empty library still downloads a file', async ({ page, user }) => {
    void user;
    await page.goto('/settings/data');
    const csv = await download(page, 'Download CSV');
    expect(csv.text.trimEnd().split('\r\n')).toHaveLength(1);
  });

  test('a failure shows a toast and the button works again', async ({ page, user }) => {
    void user;
    await page.route('**/api/v1/me/export*', (route) =>
      route.fulfill({ status: 500, contentType: 'application/problem+json', body: '{}' }),
    );
    await page.goto('/settings/data');
    await page.getByRole('button', { name: 'Download CSV' }).click();
    await expect(page.getByText('We could not export your library. Try again.')).toBeVisible();

    await page.unroute('**/api/v1/me/export*');
    const csv = await download(page, 'Download CSV');
    expect(csv.name).toContain('.csv');
  });

  test('gives each reader only their own books, and a visitor nothing', async ({
    page,
    user,
    playwright,
    baseURL,
  }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');

    const other = await playwright.request.newContext({ baseURL });
    await createOnboardedUser(other, newUser('exporter'));
    const theirs = await other.get('/api/v1/me/export?format=json');
    expect(theirs.status()).toBe(200);
    expect(await theirs.text()).not.toContain('Dracula');
    await other.dispose();

    const visitor = await playwright.request.newContext({ baseURL });
    expect((await visitor.get('/api/v1/me/export?format=csv')).status()).toBe(401);
    await visitor.dispose();
  });
});

test.describe('library export in Spanish', () => {
  test.use({ locale: 'es-ES' });

  test('the block is translated', async ({ page, user }) => {
    void user;
    await page.goto('/settings/data');
    await expect(page.getByRole('heading', { name: 'Exporta tu biblioteca' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Descargar CSV' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Descargar JSON' })).toBeVisible();
  });
});
