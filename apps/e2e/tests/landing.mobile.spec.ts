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

  test('keeps the Spanish header buttons on a 320px screen', async ({ browser }) => {
    const context = await browser.newContext({
      locale: 'es-ES',
      viewport: { width: 320, height: 640 },
    });
    const page = await context.newPage();
    await page.goto('/');
    const create = page.getByRole('link', { name: 'Crear cuenta' }).first();
    await expect(create).toBeInViewport({ ratio: 1 });
    await context.close();
  });
});
