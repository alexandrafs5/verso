import { devices } from '@playwright/test';
import { test, expect } from '../fixtures';

test.describe('public profile on a phone (M8.7)', () => {
  test('the visitor bar fits and nothing scrolls sideways', async ({ user, browser }) => {
    const guest = await (await browser.newContext({ ...devices['Pixel 7'] })).newPage();
    await guest.goto(`/u/${user.username}`);
    const bar = guest.getByRole('navigation', { name: 'Visitor navigation' });
    await expect(bar.getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(bar.getByRole('link', { name: 'Sign up' })).toBeVisible();
    await expect(guest.getByRole('heading', { level: 1, name: user.name })).toBeVisible();
    expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      guest.viewportSize()?.width ?? 0,
    );
  });
});
