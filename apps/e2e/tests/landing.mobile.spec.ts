import { test, expect } from '../fixtures';

test.describe('landing page on a phone', () => {
  test('has no sideways scroll and shows one screenshot', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    await expect(page.getByRole('img', { name: /The Library screen/ })).toBeVisible();
    await expect(page.getByRole('img', { name: /A book page/ })).toHaveCount(0);
  });
});
