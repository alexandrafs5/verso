import { type Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { addBook, archiveBook, createTag, setBookTags, WORKS } from '../support/library-api';

/** Titles in display order, read from the "More actions for <title>" buttons of the cards. */
async function titles(page: Page): Promise<string[]> {
  const buttons = page.getByRole('button', { name: /^More actions for / });
  await expect(buttons.first()).toBeVisible();
  const labels = await buttons.evaluateAll((els) =>
    els.map((el) => el.getAttribute('aria-label') ?? ''),
  );
  return labels.map((label) => label.replace(/^More actions for /, ''));
}

test.describe('library (S7)', () => {
  test('empty library shows the empty state with a way to add a book', async ({ page, user }) => {
    void user;
    await page.goto('/library');
    await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();
    await page.getByRole('button', { name: 'Add book' }).click();
    await expect(page).toHaveURL(/\/search/);
  });

  test('tabs show counts per status and filter the grid', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await addBook(page.request, WORKS.frankenstein, 'READ');
    await addBook(page.request, WORKS.moby, 'WANT_TO_READ');
    await addBook(page.request, WORKS.pride, 'WANT_TO_READ');
    await page.goto('/library');

    const tabs = page.getByRole('tablist', { name: 'Status' });
    await expect(tabs.getByRole('tab', { name: 'All 4' })).toBeVisible();
    await expect(tabs.getByRole('tab', { name: 'Reading 1' })).toBeVisible();
    await expect(tabs.getByRole('tab', { name: 'Read 1' })).toBeVisible();
    await expect(tabs.getByRole('tab', { name: 'Want to read 2' })).toBeVisible();
    await expect(tabs.getByRole('tab', { name: 'Abandoned 0' })).toBeVisible();
    await expect(page.getByText('4 books', { exact: true }).first()).toBeVisible();

    await tabs.getByRole('tab', { name: /^Want to read/ }).click();
    await expect(page).toHaveURL(/status=WANT_TO_READ/);
    await expect(page.getByRole('list', { name: 'Books' }).getByRole('listitem')).toHaveCount(2);

    await tabs.getByRole('tab', { name: /^Abandoned/ }).click();
    await expect(page.getByRole('heading', { name: 'No books in Abandoned' })).toBeVisible();
  });

  test('the status tab lives in the URL and survives a reload', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await addBook(page.request, WORKS.moby, 'READ');
    await page.goto('/library?status=READ');
    await expect(page.getByRole('tab', { name: /^Read/, selected: true })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Books' }).getByRole('listitem')).toHaveCount(1);
    await page.reload();
    await expect(page.getByRole('list', { name: 'Books' }).getByRole('listitem')).toHaveCount(1);
  });

  test('sorts by title and by author', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.moby, 'READ'); // Melville
    await addBook(page.request, WORKS.dracula, 'READ'); // Stoker
    await addBook(page.request, WORKS.pride, 'READ'); // Austen
    await page.goto('/library');

    await page.getByRole('combobox', { name: 'Sort by' }).click();
    await page.getByRole('option', { name: 'Title' }).click();
    await expect(page).toHaveURL(/sort=title/);
    const byTitle = await titles(page);
    expect(byTitle).toEqual(['Dracula', 'Moby-Dick', 'Pride and Prejudice']);

    await page.getByRole('combobox', { name: 'Sort by' }).click();
    await page.getByRole('option', { name: 'Author' }).click();
    await expect(page).toHaveURL(/sort=author/);
    await expect
      .poll(async () => await titles(page))
      .toEqual(['Pride and Prejudice', 'Moby-Dick', 'Dracula']);
  });

  test('default sort is date added, newest first', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.moby, 'READ');
    await addBook(page.request, WORKS.dracula, 'READ');
    await page.goto('/library');
    const order = await titles(page);
    expect(order).toEqual(['Dracula', 'Moby-Dick']);
  });

  test('switches between grid and list and keeps the choice on reload', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/library');
    const view = page.getByRole('group', { name: 'View' });
    await expect(view.getByRole('button', { name: 'Grid' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await view.getByRole('button', { name: 'List' }).click();
    await expect(view.getByRole('button', { name: 'List' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByText('Reading', { exact: true }).first()).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'List' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  test('a card links to its book detail', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/library');
    await page.getByRole('link', { name: /Cover of Dracula/ }).click();
    await expect(page).toHaveURL(/\/library\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Dracula' })).toBeVisible();
  });

  test('a book in progress shows a progress bar', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/library');
    await expect(page.getByRole('progressbar', { name: 'Progress in Dracula' })).toBeVisible();
  });
});

test.describe('library quick menu (S7 card)', () => {
  test('changes status from the card menu and the counts move', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'WANT_TO_READ');
    await page.goto('/library');
    await page.getByRole('button', { name: 'More actions for Dracula' }).click();
    await page.getByRole('menuitemradio', { name: 'Reading' }).click();
    await expect(page.getByText('Status changed to Reading')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Reading 1' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Want to read 0' })).toBeVisible();
  });

  test('a book that leaves the active tab disappears from it', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'WANT_TO_READ');
    await addBook(page.request, WORKS.moby, 'WANT_TO_READ');
    await page.goto('/library?status=WANT_TO_READ');
    await page.getByRole('button', { name: 'More actions for Dracula' }).click();
    await page.getByRole('menuitemradio', { name: 'Read', exact: true }).click();
    await expect(page.getByRole('list', { name: 'Books' }).getByRole('listitem')).toHaveCount(1);
  });

  test('"Manage tags" goes to the tags settings', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/library');
    await page.getByRole('button', { name: 'More actions for Dracula' }).click();
    await page.getByRole('menuitem', { name: 'Manage tags' }).click();
    await expect(page).toHaveURL(/\/settings\/tags/);
  });
});

test.describe('library tag filter and assignment', () => {
  test('filters by tag chips: any selected tag matches, and deselecting restores all', async ({
    page,
    user,
  }) => {
    void user;
    const dracula = await addBook(page.request, WORKS.dracula, 'READ');
    const moby = await addBook(page.request, WORKS.moby, 'READ');
    await addBook(page.request, WORKS.pride, 'READ');
    const gothic = await createTag(page.request, 'Gothic', 'WINE');
    const sea = await createTag(page.request, 'Sea', 'NAVY');
    await setBookTags(page.request, dracula, [gothic]);
    await setBookTags(page.request, moby, [sea]);
    await page.goto('/library');

    const books = page.getByRole('list', { name: 'Books' }).getByRole('listitem');
    const gothicChip = page
      .getByRole('group', { name: 'Filter by tag' })
      .getByRole('button', { name: 'Gothic' });
    const seaChip = page
      .getByRole('group', { name: 'Filter by tag' })
      .getByRole('button', { name: 'Sea' });

    await gothicChip.click();
    await expect(gothicChip).toHaveAttribute('aria-pressed', 'true');
    await expect(books).toHaveCount(1);
    await seaChip.click();
    await expect(seaChip).toHaveAttribute('aria-pressed', 'true');
    await expect(books).toHaveCount(2);
    await gothicChip.click();
    await expect(gothicChip).toHaveAttribute('aria-pressed', 'false');
    await expect(books).toHaveCount(1);
    await seaChip.click();
    await expect(seaChip).toHaveAttribute('aria-pressed', 'false');
    await expect(books).toHaveCount(3);
  });

  test('a tag filter with no match shows the empty state and "Clear tags" resets it', async ({
    page,
    user,
  }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await createTag(page.request, 'Empty tag', 'SAND');
    await page.goto('/library');
    await page
      .getByRole('group', { name: 'Filter by tag' })
      .getByRole('button', { name: 'Empty tag' })
      .click();
    await expect(page.getByRole('heading', { name: 'No books match these tags' })).toBeVisible();
    await page.getByRole('button', { name: 'Clear tags' }).click();
    await expect(page.getByRole('list', { name: 'Books' }).getByRole('listitem')).toHaveCount(1);
  });

  test('assigns a tag from the card menu and it persists', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await createTag(page.request, 'Favourites', 'BRASS');
    await page.goto('/library');
    await page.getByRole('button', { name: 'More actions for Dracula' }).click();
    const item = page.getByRole('menuitemcheckbox', { name: 'Favourites' });
    await item.click();
    await expect(item).toBeChecked();
    await page.keyboard.press('Escape');
    await page.reload();
    await page
      .getByRole('group', { name: 'Filter by tag' })
      .getByRole('button', { name: 'Favourites' })
      .click();
    await expect(page.getByRole('list', { name: 'Books' }).getByRole('listitem')).toHaveCount(1);
  });

  test('removing the filtered tag in the menu makes the book leave when the menu closes', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.dracula, 'READING');
    await addBook(page.request, WORKS.moby, 'READING');
    const tag = await createTag(page.request, 'Favourites', 'BRASS');
    await setBookTags(page.request, id, [tag]);
    await page.goto('/library');
    await page
      .getByRole('group', { name: 'Filter by tag' })
      .getByRole('button', { name: 'Favourites' })
      .click();
    const books = page.getByRole('list', { name: 'Books' }).getByRole('listitem');
    await expect(books).toHaveCount(1);
    await page.getByRole('button', { name: 'More actions for Dracula' }).click();
    const item = page.getByRole('menuitemcheckbox', { name: 'Favourites' });
    await expect(item).toBeChecked();
    await item.click();
    await expect(item).not.toBeChecked();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'No books match these tags' })).toBeVisible();
  });
});

test.describe('library isolation', () => {
  test('archived books are not listed', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.dracula, 'READING');
    await addBook(page.request, WORKS.moby, 'READING');
    await archiveBook(page.request, id);
    await page.goto('/library');
    await expect(page.getByRole('list', { name: 'Books' }).getByRole('listitem')).toHaveCount(1);
    await expect(page.getByRole('tab', { name: 'All 1' })).toBeVisible();
  });

  test("a user never sees another user's books", async ({ page, user, browser }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    const { createOnboardedUser, newUser } = await import('../support/users');
    await createOnboardedUser(otherPage.request, newUser('other'));
    await otherPage.goto('/library');
    await expect(otherPage.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();
    await other.close();
  });

  test('the library API rejects anonymous callers', async ({ request }) => {
    const res = await request.get('/api/v1/library');
    expect(res.status()).toBe(401);
  });
});
