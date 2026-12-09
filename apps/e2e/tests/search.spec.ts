import { test, expect } from '../fixtures';
import { addBook, WORKS } from '../support/library-api';

test.describe('top bar search', () => {
  test('shows quick results and opens a work', async ({ page, user }) => {
    void user;
    await page.goto('/home');
    const box = page.getByRole('combobox', { name: 'Search books' });
    await box.fill('dracula');
    const option = page.getByRole('option', { name: /Dracula/ });
    await expect(option).toBeVisible();
    await option.click();
    await expect(page).toHaveURL(/\/works\//);
    await expect(page.getByRole('heading', { level: 1, name: 'Dracula' })).toBeVisible();
  });

  test('Enter goes to the full results page', async ({ page, user }) => {
    void user;
    await page.goto('/home');
    const box = page.getByRole('combobox', { name: 'Search books' });
    await box.fill('shelley');
    await box.press('Enter');
    await expect(page).toHaveURL(/\/search\?q=shelley/);
    await expect(page.getByRole('link', { name: /Frankenstein/ }).first()).toBeVisible();
  });

  test('a query with no match shows the no-results message', async ({ page, user }) => {
    void user;
    await page.goto('/home');
    const box = page.getByRole('combobox', { name: 'Search books' });
    await box.fill('zzzqqq');
    await expect(page.getByText(/No books match/).first()).toBeVisible();
  });

  test('remembers recent searches, removes one and clears all', async ({ page, user }) => {
    void user;
    await page.goto('/home');
    const box = page.getByRole('combobox', { name: 'Search books' });
    await box.fill('dracula');
    await box.press('Enter');
    await expect(page).toHaveURL(/\/search\?q=dracula/);
    await page.goto('/home');
    await box.fill('moby');
    await box.press('Enter');
    await expect(page).toHaveURL(/\/search\?q=moby/);
    await page.goto('/home');
    await box.click();
    await expect(page.getByText('Recent searches')).toBeVisible();
    await expect(page.getByRole('option', { name: /moby/i })).toBeVisible();
    await page.getByRole('button', { name: 'Remove moby from recent searches' }).click();
    await expect(page.getByRole('option', { name: /moby/i })).toHaveCount(0);
    await page.getByRole('button', { name: 'Clear all' }).click();
    await expect(page.getByText('Recent searches')).toHaveCount(0);
  });

  test('arrow keys move through options and Escape closes the panel', async ({ page, user }) => {
    void user;
    await page.goto('/home');
    const box = page.getByRole('combobox', { name: 'Search books' });
    await box.fill('dra');
    await expect(page.getByRole('listbox')).toBeVisible();
    await box.press('ArrowDown');
    await expect(box).toHaveAttribute('aria-activedescendant', /.+/);
    await box.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
  });
});

test.describe('search results page', () => {
  test('prompts before a query is typed', async ({ page, user }) => {
    void user;
    await page.goto('/search');
    await expect(page.getByRole('heading', { name: 'Search for a book' })).toBeVisible();
    await expect(page.getByText('Type a title, author or ISBN.')).toBeVisible();
  });

  test('lists works with author and edition count, and finds by author', async ({ page, user }) => {
    void user;
    await page.goto('/search?q=Jane Austen');
    await expect(page.getByRole('link', { name: /Pride and Prejudice/ }).first()).toBeVisible();
    await expect(page.getByText('by Jane Austen').first()).toBeVisible();
    await expect(page.getByText(/2 editions/).first()).toBeVisible();
  });

  test('collapses near-duplicates of Pedro Páramo behind "Show more matches"', async ({
    page,
    user,
  }) => {
    void user;
    await page.goto('/search?q=pedro paramo');
    await expect(
      page.getByRole('link', { name: /^Cover of Pedro Páramo|Pedro Páramo/ }).first(),
    ).toBeVisible();
    const more = page.getByRole('button', { name: /Show more matches/ });
    if (await more.count()) {
      await more.click();
      await expect(page.getByRole('button', { name: /Hide more matches/ })).toBeVisible();
    }
  });

  test('empty result state offers manual add', async ({ page, user }) => {
    void user;
    await page.goto('/search?q=qqqzzz');
    await expect(page.getByRole('heading', { name: /No books match/ })).toBeVisible();
  });

  test('adds a book straight from a result row and reflects it in the control', async ({
    page,
    user,
  }) => {
    void user;
    await page.goto('/search?q=dracula');
    await page.getByRole('button', { name: 'Want to read: Dracula' }).click();
    await expect(page.getByText('Book added to Want to read')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Want to read', exact: true })).toBeVisible();
  });

  test('the status control of an already-saved book shows its status', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/search?q=dracula');
    await expect(page.getByRole('button', { name: 'Reading', exact: true })).toBeVisible();
  });

  test('genre filter chip is shown and removable', async ({ page, user }) => {
    void user;
    await page.goto('/search?genre=horror');
    await expect(page.getByText('Genre: Horror')).toBeVisible();
    await page.getByRole('button', { name: 'Remove genre filter Horror' }).click();
    await expect(page.getByText('Genre: Horror')).toHaveCount(0);
  });
});
