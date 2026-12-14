import { test, expect } from '../fixtures';

test.describe('manual book on a phone (S14)', () => {
  test('the form and the success card fit without horizontal scroll', async ({ page, user }) => {
    void user;
    const noScroll = async () =>
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        page.viewportSize()?.width ?? 0,
      );

    await page.goto('/books/new');
    await expect(page.getByRole('heading', { name: 'Add a book manually' })).toBeVisible();
    await noScroll();

    await page
      .getByRole('textbox', { name: 'Title' })
      .fill('A Rather Long Title For A Narrow Phone Screen');
    await page.getByRole('textbox', { name: 'Author 1' }).fill('Someone With A Long Name');
    await page.getByRole('button', { name: 'Add author' }).click();
    await noScroll();

    await page.getByRole('button', { name: 'Save book' }).click();
    await expect(page.getByRole('heading', { name: 'Book saved' })).toBeVisible();
    await noScroll();
  });
});
