import { test, expect } from '../fixtures';
import { addBook, EDITIONS, lifecycle, logSession, WORKS } from '../support/library-api';

test.describe('stats screen on a phone', () => {
  test.use({ locale: 'es-ES' });

  test('opens from the tab bar and fits without horizontal scroll, in Spanish', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await logSession(page.request, id, { page: 140 });
    await lifecycle(page.request, id, 'finish');

    await page.goto('/home');
    await page.getByRole('link', { name: 'Estadísticas' }).click();
    await expect(page.getByRole('heading', { name: 'Estadísticas', level: 1 })).toBeVisible();

    for (const name of ['Año', 'Mes', 'Rango', 'Siempre']) {
      await page.getByText(name, { exact: true }).first().click();
      await expect(page.getByRole('heading', { name: 'Récords' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        page.viewportSize()?.width ?? 0,
      );
    }

    // The list of an author takes the whole screen.
    await page
      .getByRole('region', { name: 'Autores más leídos' })
      .getByRole('button')
      .first()
      .click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('listitem')).toHaveCount(1);
    expect((await dialog.boundingBox())?.width).toBe(page.viewportSize()?.width);
  });
});
