import { expect, test } from '../fixtures';
import { addBook, EDITIONS, WORKS } from '../support/library-api';

test('pages send the security headers and break none of their own policy', async ({
  page,
  user,
}) => {
  void user;
  const violations: string[] = [];
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) violations.push(message.text());
  });

  await addBook(page.request, WORKS.pride, 'READING', { editionRef: EDITIONS.prideNoPages });
  const response = await page.goto('/library');
  expect(response?.headers()['content-security-policy']).toContain("default-src 'self'");
  expect(response?.headers()['x-frame-options']).toBe('DENY');

  for (const path of ['/home', '/stats', '/search?q=pride', '/settings/profile']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  }
  expect(violations).toEqual([]);
});
