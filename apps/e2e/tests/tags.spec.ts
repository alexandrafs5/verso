import { test, expect } from '../fixtures';
import { addBook, createTag, setBookTags, WORKS } from '../support/library-api';

test.describe('Settings → Tags (S13)', () => {
  test('shows the empty state, then creates tags', async ({ page, user }) => {
    void user;
    await page.goto('/settings/tags');
    await expect(page.getByRole('heading', { name: 'No tags yet' })).toBeVisible();

    const input = page.getByLabel('New tag name');
    await input.fill('Favourites 2026');
    await page.getByRole('button', { name: 'Create tag' }).click();
    await expect(page.getByText('Tag created')).toBeVisible();
    await expect(page.getByLabel('Name of Favourites 2026')).toBeVisible();
    await input.fill('Gothic');
    await input.press('Enter');
    await expect(page.getByLabel('Name of Gothic')).toBeVisible();
  });

  test('Enter in the name field creates a tag and keeps the focus there', async ({
    page,
    user,
  }) => {
    void user;
    await page.goto('/settings/tags');
    const input = page.getByLabel('New tag name');
    await input.fill('Keyboard');
    await input.press('Enter');
    await expect(page.getByLabel('Name of Keyboard')).toBeVisible();
    await expect(input).toBeFocused();
  });

  // Known defect: after creating a tag with the button, the focus ends on <body> instead of the
  // name field (CreateTagForm calls setFocus, but the disabled button drops focus first). The
  // keyboard path above works. Remove test.fail() once fixed.
  test('clicking "Create tag" returns the focus to the name field', async ({ page, user }) => {
    test.fail();
    void user;
    await page.goto('/settings/tags');
    await page.getByLabel('New tag name').fill('Mouse');
    await page.getByRole('button', { name: 'Create tag' }).click();
    await expect(page.getByLabel('Name of Mouse')).toBeVisible();
    await expect(page.getByLabel('New tag name')).toBeFocused({ timeout: 2000 });
  });

  test('validates the name: required, too long and duplicate', async ({ page, user }) => {
    void user;
    await createTag(page.request, 'Taken', 'WINE');
    await page.goto('/settings/tags');
    await page.getByRole('button', { name: 'Create tag' }).click();
    await expect(page.getByText('Name the tag')).toBeVisible();
    await page.getByLabel('New tag name').fill('x'.repeat(31));
    await page.getByRole('button', { name: 'Create tag' }).click();
    await expect(page.getByText('Use at most 30 characters')).toBeVisible();
    await page.getByLabel('New tag name').fill('taken');
    await page.getByRole('button', { name: 'Create tag' }).click();
    await expect(page.getByText('A tag with this name already exists')).toBeVisible();
  });

  test('renames a tag with Enter, and Escape cancels an edit', async ({ page, user }) => {
    void user;
    await createTag(page.request, 'Old name', 'WINE');
    await page.goto('/settings/tags');
    const name = page.getByLabel('Name of Old name');
    await name.fill('New name');
    await name.press('Enter');
    await expect(page.getByLabel('Name of New name')).toBeVisible();
    const again = page.getByLabel('Name of New name');
    await again.fill('Discarded');
    await again.press('Escape');
    await expect(page.getByLabel('Name of New name')).toHaveValue('New name');
    await page.reload();
    await expect(page.getByLabel('Name of New name')).toBeVisible();
  });

  test('changes a tag color and it persists', async ({ page, user }) => {
    void user;
    await createTag(page.request, 'Colorful', 'WINE');
    await page.goto('/settings/tags');
    await page.getByRole('button', { name: 'Change color of Colorful' }).click();
    const palette = page.getByRole('radiogroup', { name: 'Color of Colorful' });
    await expect(palette.getByRole('radio', { name: 'Wine' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await palette.getByRole('radio', { name: 'Forest green' }).click();
    await page.reload();
    await page.getByRole('button', { name: 'Change color of Colorful' }).click();
    await expect(
      page
        .getByRole('radiogroup', { name: 'Color of Colorful' })
        .getByRole('radio', { name: 'Forest green' }),
    ).toHaveAttribute('aria-checked', 'true');
  });

  test('deleting asks for confirmation and says how many books use the tag', async ({
    page,
    user,
  }) => {
    void user;
    const book = await addBook(page.request, WORKS.dracula, 'READING');
    const tag = await createTag(page.request, 'Doomed', 'SLATE');
    await setBookTags(page.request, book, [tag]);
    await page.goto('/settings/tags');
    await page.getByRole('button', { name: 'Delete Doomed' }).click();
    await expect(page.getByText('Delete "Doomed"? It is on 1 book.')).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByLabel('Name of Doomed')).toBeVisible();

    await page.getByRole('button', { name: 'Delete Doomed' }).click();
    await page.getByRole('button', { name: 'Delete tag' }).click();
    await expect(page.getByText('Tag deleted')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'No tags yet' })).toBeVisible();
    // The book keeps existing, without the tag.
    await page.goto('/library');
    await expect(page.getByRole('button', { name: 'More actions for Dracula' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Filter by tag' })).toHaveCount(0);
  });

  test('tags are private to their owner', async ({ page, user, browser }) => {
    void user;
    await createTag(page.request, 'Mine only', 'BRASS');
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    const { createOnboardedUser, newUser } = await import('../support/users');
    await createOnboardedUser(otherPage.request, newUser('other'));
    await otherPage.goto('/settings/tags');
    await expect(otherPage.getByRole('heading', { name: 'No tags yet' })).toBeVisible();
    await other.close();
  });

  test('settings sub-navigation switches between Tags and Data', async ({ page, user }) => {
    void user;
    await page.goto('/settings/tags');
    const nav = page.getByRole('navigation', { name: 'Settings sections' });
    await expect(nav.getByRole('link', { name: 'Tags' })).toHaveAttribute('aria-current', 'page');
    await nav.getByRole('link', { name: 'Data' }).click();
    await expect(page).toHaveURL(/\/settings\/data/);
    await expect(nav.getByRole('link', { name: 'Data' })).toHaveAttribute('aria-current', 'page');
  });
});
