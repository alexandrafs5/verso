import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { csvFixture } from '../support/imports-api';

const fits = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()?.width ?? 0,
  );

test.describe('Goodreads import on a phone', () => {
  test.use({ locale: 'es-ES' });
  test.setTimeout(240_000);

  test('goes through the steps without horizontal scroll, in Spanish', async ({ page, user }) => {
    void user;
    await page.goto('/import');
    await expect(
      page.getByRole('heading', { name: 'Trae tu biblioteca de Goodreads' }),
    ).toBeVisible();
    await fits(page);

    await page.getByLabel('Suelta aquí tu CSV de Goodreads').setInputFiles({
      name: 'goodreads.csv',
      mimeType: 'text/csv',
      buffer: csvFixture('goodreads-fake-catalog.csv'),
    });
    await expect(page.getByRole('heading', { name: 'Asigna tus estanterías' })).toBeVisible();
    await fits(page);

    await page.getByRole('button', { name: 'Empezar importación' }).click();
    await expect(page.getByRole('heading', { name: 'Importación terminada' })).toBeVisible({
      timeout: 200_000,
    });
    await expect(
      page.getByRole('button', { name: 'Guardar como libro manual: Dracula Untold' }),
    ).toBeVisible();
    await fits(page);
  });
});
