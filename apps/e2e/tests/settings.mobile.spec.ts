import { test, expect } from '../fixtures';

test.describe('Settings on a phone (M12.2)', () => {
  test('the new sections have top tabs and no sideways scroll', async ({ page, user }) => {
    void user;
    const sections: Array<[string, string]> = [
      ['profile', 'Profile'],
      ['account', 'Account'],
      ['preferences', 'Preferences'],
      ['delete', 'Delete account'],
    ];
    for (const [path, heading] of sections) {
      await page.goto(`/settings/${path}`);
      await expect(page.getByRole('heading', { level: 2, name: heading })).toBeVisible();
      await expect(
        page.getByRole('navigation', { name: 'Settings sections' }).getByRole('link', {
          name: heading,
          exact: true,
        }),
      ).toHaveAttribute('aria-current', 'page');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
});
