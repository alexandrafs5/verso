import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { mutate } from '../support/http';
import { searchUsers } from '../support/profile-api';
import { otherReader, uniqueLabel } from '../support/readers';

const field = (page: Page) => page.getByRole('combobox', { name: /Search books|Buscar libros/ });

test.describe('user search (M8.5)', () => {
  test('the quick results list users under the books and open a profile', async ({
    page,
    user,
    browser,
  }) => {
    void user;
    const label = uniqueLabel();
    const ana = await otherReader(browser, label);
    await page.goto('/home');
    await field(page).fill(ana.user.username);

    const group = page.getByRole('group', { name: 'Users' });
    await expect(group).toBeVisible();
    await expect(group.getByRole('option')).toHaveCount(1);
    await expect(group.getByText(`@${ana.user.username}`)).toBeVisible();
    await group.getByRole('option').click();
    await expect(page).toHaveURL(new RegExp(`/u/${ana.user.username}$`));
    await expect(page.getByRole('heading', { level: 1, name: ana.user.name })).toBeVisible();
    await ana.close();
  });

  test('the arrow keys reach a user and Enter opens the profile', async ({
    page,
    user,
    browser,
  }) => {
    void user;
    const ana = await otherReader(browser, uniqueLabel());
    await page.goto('/home');
    const box = field(page);
    await box.fill(ana.user.username);
    await expect(page.getByRole('option', { name: new RegExp(ana.user.name) })).toBeVisible();
    // No book matches a username, so the user is the first option.
    await box.press('ArrowDown');
    await box.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/u/${ana.user.username}$`));
    await ana.close();
  });

  test('finds by display name, ignores case, leaves out the caller and shows the lock', async ({
    page,
    user,
    browser,
  }) => {
    const label = uniqueLabel();
    const open = await otherReader(browser, label);
    const closed = await otherReader(browser, label);
    await mutate(closed.request, 'PATCH', '/api/v1/me/settings', { profileVisibility: 'PRIVATE' });

    await page.goto(`/search?q=${label.toUpperCase()}_&tab=users`);
    const list = page.getByRole('list', { name: 'Users' });
    await expect(list.getByRole('link')).toHaveCount(2);
    await expect(page.getByRole('tab', { name: 'Users (2)' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(list.getByRole('link', { name: new RegExp(closed.user.username) })).toContainText(
      'Private',
    );
    await expect(
      list.getByRole('link', { name: new RegExp(open.user.username) }),
    ).not.toContainText('Private');

    // The caller never appears, even searching their own username.
    await page.goto(`/search?q=${user.username}&tab=users`);
    await expect(page.getByText(`No users match ‘${user.username}’`)).toBeVisible();

    // A private profile opens to its lock, not to its content.
    await page.goto(`/search?q=${closed.user.username}&tab=users`);
    await page.getByRole('link', { name: new RegExp(closed.user.username) }).click();
    await expect(page.getByText('This account is private')).toBeVisible();
    await open.close();
    await closed.close();
  });

  test('tabs: the count shows on Books too, the URL keeps the tab and the arrow keys switch', async ({
    page,
    user,
    browser,
  }) => {
    void user;
    const label = uniqueLabel();
    const a = await otherReader(browser, label);
    const b = await otherReader(browser, label);
    await page.goto(`/search?q=${label}_`);
    const users = page.getByRole('tab', { name: 'Users (2)' });
    await expect(users).toHaveAttribute('aria-selected', 'false');
    await expect(page.getByRole('tab', { name: /^Books/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await users.click();
    await expect(page).toHaveURL(/tab=users/);
    await expect(page.getByRole('list', { name: 'Users' }).getByRole('link')).toHaveCount(2);
    await page.reload();
    await expect(page.getByRole('tab', { name: 'Users (2)' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await page.getByRole('tab', { name: 'Users (2)' }).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page).not.toHaveURL(/tab=users/);
    await expect(page.getByRole('tab', { name: /^Books/ })).toBeFocused();
    await a.close();
    await b.close();
  });

  test('a genre search shows no tabs', async ({ page, user }) => {
    void user;
    await page.goto('/search?genre=Fiction');
    await expect(page.getByRole('tab')).toHaveCount(0);
  });

  test('empty state, and one character asks for two without a request', async ({ page, user }) => {
    void user;
    let requests = 0;
    await page.route('**/api/v1/search/users*', (route) => {
      requests += 1;
      return route.continue();
    });
    await page.goto('/search?q=zzqqxx&tab=users');
    await expect(page.getByText('No users match ‘zzqqxx’')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Users (0)' })).toBeVisible();

    requests = 0;
    await page.goto('/search?q=z&tab=users');
    await expect(page.getByText('Type at least 2 characters to search users')).toBeVisible();
    expect(requests).toBe(0);
  });

  test('an error offers Retry, and Load more loads the next page', async ({ page, user }) => {
    void user;
    const item = (n: number) => ({
      id: `fake${n}`,
      username: `fake_${n}`,
      name: `Fake ${n}`,
      image: null,
      profileVisibility: 'PUBLIC',
    });
    let failing = true;
    // Paging needs more than a page of accounts: the second page is answered here.
    await page.route('**/api/v1/search/users*', (route) => {
      if (failing) return route.fulfill({ status: 500, json: { code: 'INTERNAL' } });
      const next = route.request().url().includes('cursor=');
      return route.fulfill({
        json: next
          ? { items: [item(3)], nextCursor: null, total: 3 }
          : { items: [item(1), item(2)], nextCursor: 'c1', total: 3 },
      });
    });
    await page.goto('/search?q=fake&tab=users');
    await expect(page.getByText('We couldn’t load the users')).toBeVisible();
    failing = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('link', { name: /Fake 1/ })).toBeVisible();
    await page.getByRole('button', { name: 'Load more' }).click();
    await expect(page.getByRole('link', { name: /Fake 3/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);
  });

  test('API: anonymous is 401, the caller is left out, a 1-character query is 400', async ({
    page,
    user,
    browser,
    request,
  }) => {
    const ana = await otherReader(browser, uniqueLabel());
    expect((await request.get('/api/v1/search/users?q=ana')).status()).toBe(401);
    expect((await page.request.get('/api/v1/search/users?q=a')).status()).toBe(400);
    const found = await searchUsers(page.request, ana.user.username);
    expect(found.items.map((i) => i.username)).toEqual([ana.user.username]);
    expect((await searchUsers(page.request, user.username)).items).toEqual([]);
    await ana.close();
  });
});

test.describe('user search in Spanish', () => {
  test.use({ locale: 'es-ES' });

  test('the group, the tab, the badge and the empty state are translated', async ({
    page,
    user,
    browser,
  }) => {
    void user;
    const label = uniqueLabel();
    const closed = await otherReader(browser, label);
    await mutate(closed.request, 'PATCH', '/api/v1/me/settings', { profileVisibility: 'PRIVATE' });

    await page.goto('/home');
    await field(page).fill(closed.user.username);
    await expect(page.getByRole('group', { name: 'Usuarios' })).toBeVisible();

    await page.goto(`/search?q=${closed.user.username}&tab=users`);
    await expect(page.getByRole('tab', { name: 'Usuarios (1)' })).toBeVisible();
    await expect(page.getByRole('link', { name: new RegExp(closed.user.username) })).toContainText(
      'Privado',
    );
    await page.goto('/search?q=zzqqxx&tab=users');
    await expect(page.getByText('Ningún usuario coincide con ‘zzqqxx’')).toBeVisible();
    await closed.close();
  });
});
