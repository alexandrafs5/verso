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
    // Polled: the dialog zooms in, so its first box is a little narrower.
    await expect
      .poll(async () => (await dialog.boundingBox())?.width)
      .toBe(page.viewportSize()?.width);
  });
});

test.describe('reading calendar on a phone', () => {
  test.use({ locale: 'es-ES' });

  test('opens at the latest day, starts weeks on Monday and answers a tap', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await logSession(page.request, id, { page: 140 });
    await page.goto('/stats?period=all');

    const calendar = page.getByRole('region', { name: 'Calendario de lectura' });
    const latest = calendar.getByRole('gridcell', { name: /140 páginas/ });
    // Scrolling the page down to the panel leaves the grid at its latest week.
    await calendar.getByTestId('calendar-day').scrollIntoViewIfNeeded();
    await expect(latest).toBeInViewport();
    await expect(calendar.getByText('sáb', { exact: true })).toBeVisible();
    // Every day of the top row is a Monday.
    const top = calendar.getByRole('row').first().getByRole('gridcell').last();
    const monday = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeZone: 'UTC' });
    const now = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    const back = (now.getUTCDay() + 6) % 7;
    await expect(top).toHaveAccessibleName(
      new RegExp(`^${monday.format(new Date(now.getTime() - back * 86_400_000))} · `),
    );

    await latest.tap();
    await expect(calendar.getByTestId('calendar-day')).toContainText('140 páginas');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()?.width ?? 0,
    );
  });
});
