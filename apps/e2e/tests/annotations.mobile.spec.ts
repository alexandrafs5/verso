import { test, expect } from '../fixtures';
import { addAnnotation, addBook, EDITIONS, WORKS } from '../support/library-api';

test.describe('Book privacy on a phone (M6.3)', () => {
  test('the menu fits and hides the book', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await page.goto(`/library/${id}`);
    await page.getByRole('button', { name: 'More actions for Frankenstein' }).tap();
    const menu = page.getByRole('menu');
    await expect(menu).toBeInViewport({ ratio: 1 });
    await page.getByRole('menuitem', { name: 'Hide from my profile' }).tap();
    await expect(page.getByText('Hidden from your profile')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });
});

test.describe('S8 Annotations tab on a phone (M6.2)', () => {
  test('the forms are full screen and nothing scrolls sideways', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await addAnnotation(page.request, id, {
      type: 'HIGHLIGHT',
      text: 'A very long unbroken word: '.padEnd(200, 'a'),
      page: 10,
    });
    await page.goto(`/library/${id}`);
    await expect(page.getByText('p. 10')).toBeVisible();
    const fits = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(await fits()).toBe(true);

    await page.getByRole('button', { name: 'Add highlight' }).tap();
    const dialog = page.getByRole('dialog', { name: 'Add highlight' });
    await expect(dialog).toBeVisible();
    const viewport = page.viewportSize();
    await expect
      .poll(async () => {
        const box = await dialog.boundingBox();
        return box && [Math.round(box.width), Math.round(box.height)];
      })
      .toEqual([viewport?.width, viewport?.height]);
    expect(await fits()).toBe(true);
  });
});
