import { test, expect } from '../fixtures';
import { addBook, WORKS } from '../support/library-api';

const workUrl = (w: { ref: string }) => `/works/${encodeURIComponent(w.ref)}`;

test.describe('author page (S5)', () => {
  test('shows the author, biography and their books, and a book links back to its work', async ({
    page,
    user,
  }) => {
    void user;
    await page.goto(workUrl(WORKS.pedro));
    await page.getByRole('link', { name: 'Juan Rulfo' }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Juan Rulfo' })).toBeVisible();
    await expect(page.getByText('1917–1986')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Biography' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Books', exact: true })).toBeVisible();
    await page
      .getByRole('link', { name: /Pedro Páramo/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/works\//);
  });

  test('an author without a photo shows initials as the image', async ({ page, user }) => {
    void user;
    await page.goto(workUrl(WORKS.dracula));
    await page.getByRole('link', { name: 'Bram Stoker' }).click();
    await expect(page.getByRole('img', { name: 'Photo of Bram Stoker' })).toBeVisible();
  });

  test('an unknown author shows the not-found state', async ({ page, user }) => {
    void user;
    await page.goto('/authors/ol%3AOL1A');
    await expect(page.getByRole('heading', { name: 'Author not found' })).toBeVisible();
  });
});

test.describe('series page (S6)', () => {
  test('a work in a series links to it, and the page lists its books', async ({ page, user }) => {
    void user;
    await page.goto(workUrl(WORKS.pride));
    await page.getByRole('link', { name: /Jane Austen Novels/ }).click();
    await expect(page).toHaveURL(/\/series\//);
    await expect(page.getByRole('heading', { level: 1, name: 'Jane Austen Novels' })).toBeVisible();
    const list = page.getByRole('region', { name: 'Books in this series' });
    await expect(list.getByRole('link', { name: /Pride and Prejudice/ })).toBeVisible();
    await expect(list.getByRole('link', { name: /Emma/ })).toBeVisible();
  });

  test('shows how many of the series the reader has read', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.pride, 'READ');
    await page.goto(workUrl(WORKS.pride));
    await page.getByRole('link', { name: /Jane Austen Novels/ }).click();
    await expect(page.getByText('You’ve read 1 of 2')).toBeVisible();
  });

  test('an unknown series shows the not-found state', async ({ page, user }) => {
    void user;
    await page.goto('/series/not-a-series');
    await expect(page.getByRole('heading', { name: 'Series not found' })).toBeVisible();
  });
});

test.describe('catalog outage', () => {
  test('a failing catalog shows the error state with a working retry', async ({ page, user }) => {
    void user;
    let failing = true;
    await page.route('**/api/v1/works/**', async (route) => {
      if (failing && !route.request().url().includes('/editions')) {
        await route.fulfill({
          status: 500,
          contentType: 'application/problem+json',
          body: JSON.stringify({
            type: 'about:blank',
            title: 'Unavailable',
            status: 500,
            code: 'CATALOG_UNAVAILABLE',
          }),
        });
        return;
      }
      await route.continue();
    });
    await page.goto(workUrl(WORKS.dracula));
    await expect(page.getByRole('heading', { name: 'We couldn’t load this book' })).toBeVisible();
    failing = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Dracula' })).toBeVisible();
  });

  test('a failing search shows the error state', async ({ page, user }) => {
    void user;
    await page.route('**/api/v1/search/books**', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/problem+json',
        body: JSON.stringify({
          type: 'about:blank',
          title: 'Unavailable',
          status: 500,
          code: 'CATALOG_UNAVAILABLE',
        }),
      }),
    );
    await page.goto('/search?q=dracula');
    await expect(page.getByRole('heading', { name: 'We couldn’t load the results' })).toBeVisible();
  });
});
