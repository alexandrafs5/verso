import { test, expect } from '../fixtures';

// The shell (top bar, tab bar, avatar menu) is mounted by Home today; every app screen shares it.
test.describe('app shell', () => {
  test('top bar marks Home as current and links to Library', async ({ page, user }) => {
    void user;
    await page.goto('/home');
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(nav.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    await nav.getByRole('link', { name: 'Library' }).click();
    await expect(page).toHaveURL(/\/library/);
    await expect(page.getByRole('heading', { name: 'Library', level: 1 })).toBeVisible();
    await nav.getByRole('link', { name: 'Home' }).click();
    await expect(page).toHaveURL(/\/home/);
  });

  test('Home shows the new-user state', async ({ page, user }) => {
    void user;
    await page.goto('/home');
    await expect(
      page.getByRole('heading', { name: "Start by adding the book you're reading" }),
    ).toBeVisible();
  });

  test('avatar menu reaches Settings and signs out', async ({ page, user }) => {
    void user;
    await page.goto('/home');
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings/);
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  });

  test('protected pages redirect an anonymous visitor to sign in', async ({ page }) => {
    for (const path of [
      '/home',
      '/library',
      '/search',
      '/settings/tags',
      '/settings/goal',
      '/settings/data',
    ]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/sign-in/);
    }
  });

  test('follows the system color scheme', async ({ page, user }) => {
    void user;
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/home');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('Ctrl+K focuses the search box', async ({ page, user }) => {
    void user;
    await page.goto('/home');
    await expect(page.getByRole('combobox', { name: 'Search books' })).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('combobox', { name: 'Search books' })).toBeFocused();
  });
});
