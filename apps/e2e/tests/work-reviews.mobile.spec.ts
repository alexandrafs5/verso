import { test, expect } from '../fixtures';
import { publishReview, WORKS } from '../support/library-api';
import { otherReader } from '../support/readers';

test.describe('S3 reviews of a work on a phone (M8.6)', () => {
  test('fits without horizontal scroll, with a long review and a long word', async ({
    page,
    user,
    browser,
  }) => {
    void user;
    const reader = await otherReader(browser, 'phone');
    await publishReview(reader.request, WORKS.pride, {
      body: `${'A long review sentence. '.repeat(60)} ${'x'.repeat(80)}`,
      rating: 70,
    });

    await page.goto(`/works/${encodeURIComponent(WORKS.pride.ref)}`);
    const section = page.getByRole('region', { name: 'Reviews' });
    await expect(
      section.getByRole('article', { name: `Review by ${reader.user.name}` }),
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()?.width ?? 0,
    );
    await reader.close();
  });
});
