import { test, expect } from '../fixtures';
import { addBook, EDITIONS, putReview, WORKS } from '../support/library-api';

test.describe('S8 Review tab on a phone (M6.4)', () => {
  test('the tabs, the review and the editor do not scroll sideways', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READ', {
      editionRef: EDITIONS.frankenstein280,
    });
    await putReview(page.request, id, {
      body: 'A very long unbroken word: '.padEnd(200, 'a'),
      visibility: 'PUBLIC',
      containsSpoilers: true,
    });
    await page.goto(`/library/${id}`);
    await page.getByRole('tab', { name: 'Review' }).tap();
    await expect(page.getByText('Contains spoilers')).toBeVisible();
    const fits = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(await fits()).toBe(true);

    await page.getByRole('button', { name: 'Edit' }).tap();
    await expect(page.getByRole('textbox', { name: 'Your review' })).toBeVisible();
    expect(await fits()).toBe(true);
  });
});
