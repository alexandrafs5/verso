import type { Page } from '@playwright/test';
import { test, expect, signInViaUi } from '../fixtures';

const settings = async (page: Page) =>
  ((await (await page.request.get('/api/v1/me')).json()) as { settings: Record<string, string> })
    .settings;

/** The radio is hidden and controlled, so a click goes to its card. */
const pick = (page: Page, group: string, option: RegExp) =>
  page
    .getByRole('radiogroup', { name: group })
    .locator('label')
    .filter({ hasText: option })
    .click();

test.describe('Settings → Preferences (M12.2)', () => {
  test('rating, progress and time zone save at once', async ({ page, user }) => {
    void user;
    await page.goto('/settings/preferences');
    await pick(page, 'Rating style', /^1 to 100/);
    await expect.poll(async () => (await settings(page)).ratingStyle).toBe('HUNDRED');
    await pick(page, 'Progress style', /^Percentage/);
    await expect.poll(async () => (await settings(page)).progressStyle).toBe('PERCENT');
    await page.getByLabel('Time zone').selectOption('America/Hermosillo');
    await expect.poll(async () => (await settings(page)).timeZone).toBe('America/Hermosillo');
    await expect(page.getByText('Preferences updated').first()).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Time zone')).toHaveValue('America/Hermosillo');
  });

  test('language and theme apply at once, survive a reload and follow the account', async ({
    page,
    user,
    browser,
  }) => {
    const html = page.locator('html');
    await page.goto('/settings/preferences');
    await pick(page, 'Theme', /^Dark/);
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await pick(page, 'Language', /^Español/);
    await expect(page.getByRole('heading', { level: 2, name: 'Preferencias' })).toBeVisible();
    await expect(html).toHaveAttribute('lang', 'es');

    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByRole('heading', { level: 2, name: 'Preferencias' })).toBeVisible();

    const context = await browser.newContext({ locale: 'en-US', colorScheme: 'light' });
    const second = await context.newPage();
    await signInViaUi(second, user);
    await expect(second.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(second.locator('html')).toHaveAttribute('lang', 'es');
    await context.close();
  });

  test('a failed save keeps the old value and says so', async ({ page, user }) => {
    void user;
    await page.goto('/settings/preferences');
    await page.route('**/api/v1/me/settings', (route) =>
      route.fulfill({ status: 500, json: { type: 'about:blank', title: 'x', status: 500 } }),
    );
    await pick(page, 'Theme', /^Dark/);
    await expect(page.getByText('We could not save that. Try again.')).toBeVisible();
    await expect(
      page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: /^System/ }),
    ).toBeChecked();
    expect((await settings(page)).theme).toBe('SYSTEM');
  });
});
