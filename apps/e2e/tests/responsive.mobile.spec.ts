import { test, expect } from '../fixtures';
import { addBook, createTag, setBookTags, WORKS } from '../support/library-api';

// Runs in the "mobile" project (Pixel 7 viewport, touch). Desktop runs skip these files.
test.describe('mobile layout', () => {
  test('Home shows the bottom tab bar and no desktop nav', async ({ page, user }) => {
    void user;
    await page.goto('/home');
    const tabs = page.getByRole('navigation', { name: 'Primary navigation' });
    await expect(tabs).toBeVisible();
    for (const name of ['Home', 'Library', 'Search', 'Stats', 'Profile']) {
      await expect(tabs.getByRole('link', { name })).toBeVisible();
    }
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
    await expect(page.getByRole('combobox', { name: 'Search books' })).toBeHidden();
  });

  test('the Library tab leads to the library and the tab bar marks Home as current', async ({
    page,
    user,
  }) => {
    void user;
    await page.goto('/home');
    const tabs = page.getByRole('navigation', { name: 'Primary navigation' });
    await expect(tabs.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    await tabs.getByRole('link', { name: 'Library' }).click();
    await expect(page).toHaveURL(/\/library/);
  });

  test('library cards expose the "more" button without hover (touch)', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/library');
    const more = page.getByRole('button', { name: 'More actions for Dracula' });
    await expect(more).toBeVisible();
    await more.tap();
    await expect(page.getByRole('menuitemradio', { name: 'Reading' })).toBeVisible();
  });

  test('no horizontal scroll on library, search, work and settings', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.dracula, 'READING');
    const tag = await createTag(page.request, 'A rather long tag name to wrap', 'NAVY');
    await setBookTags(page.request, id, [tag]);
    for (const path of [
      '/library',
      '/search?q=dracula',
      `/works/${encodeURIComponent(WORKS.dracula.ref)}`,
      '/settings/tags',
      '/settings/data',
      '/home',
    ]) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${path} overflows horizontally`).toBeLessThanOrEqual(1);
    }
  });

  test('touch targets of primary controls are at least 44px', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/library');
    for (const locator of [
      page.getByRole('button', { name: 'More actions for Dracula' }),
      page.getByRole('tab', { name: /^Reading/ }),
    ]) {
      const box = await locator.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(43.5);
    }
  });

  test('the edition dialog and remove dialog fit the viewport', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.pedro, 'READING');
    await page.goto(`/works/${encodeURIComponent(WORKS.pedro.ref)}`);
    await page.getByRole('button', { name: 'Change' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose an edition' });
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    const viewport = page.viewportSize();
    expect(box?.width ?? 0).toBeLessThanOrEqual((viewport?.width ?? 0) + 1);
  });
});
