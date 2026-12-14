import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { pendingRequests } from '../support/follows';
import { mutate } from '../support/http';
import { addBook, hideBook, WORKS } from '../support/library-api';
import { followUser } from '../support/profile-api';
import { otherReader } from '../support/readers';

const group = (page: Page, name: string) => page.getByRole('radiogroup', { name });
const choose = (page: Page, groupName: string, option: RegExp) =>
  group(page, groupName).getByRole('radio', { name: option });

/** The radio is hidden and controlled, so a click goes to its card. */
const pick = (page: Page, groupName: string, option: RegExp) =>
  group(page, groupName).locator('label').filter({ hasText: option }).click();

const settings = async (page: Page) =>
  ((await (await page.request.get('/api/v1/me')).json()) as { settings: Record<string, string> })
    .settings;

test.describe('Settings → Privacy (M8.5)', () => {
  test('is listed after Preferences and shows the saved values', async ({ page, user }) => {
    void user;
    await page.goto('/settings/privacy');
    const nav = page.getByRole('navigation', { name: 'Settings sections' });
    await expect(nav.getByRole('link')).toHaveText([
      'Profile',
      'Account',
      'Preferences',
      'Privacy',
      'Tags',
      'Yearly goal',
      'Data',
      'Delete account',
    ]);
    await expect(nav.getByRole('link', { name: 'Privacy' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByRole('heading', { level: 2, name: 'Privacy' })).toBeVisible();
    await expect(choose(page, 'Profile visibility', /^Public/)).toBeChecked();
    await expect(choose(page, 'Default visibility of annotations', /^Private/)).toBeChecked();
    await expect(
      page.getByText('Switching to Public accepts all pending follow requests.'),
    ).toBeVisible();
  });

  test('profile visibility saves at once, survives a reload and closes the profile to others', async ({
    page,
    user,
    browser,
  }) => {
    const visitor = await otherReader(browser, 'visitor');
    await page.goto('/settings/privacy');
    await pick(page, 'Profile visibility', /^Private/);
    await expect(page.getByText('Privacy updated')).toBeVisible();
    expect((await settings(page)).profileVisibility).toBe('PRIVATE');

    await page.reload();
    await expect(choose(page, 'Profile visibility', /^Private/)).toBeChecked();
    const header = (await (await visitor.request.get(`/api/v1/users/${user.username}`)).json()) as {
      canViewContent: boolean;
    };
    expect(header.canViewContent).toBe(false);

    await pick(page, 'Profile visibility', /^Public/);
    await expect(page.getByText('Privacy updated').first()).toBeVisible();
    await expect.poll(async () => (await settings(page)).profileVisibility).toBe('PUBLIC');
    await visitor.close();
  });

  test('the default annotation visibility saves and persists', async ({ page, user }) => {
    void user;
    await page.goto('/settings/privacy');
    await pick(page, 'Default visibility of annotations', /^Public/);
    await expect(page.getByText('Privacy updated')).toBeVisible();
    expect((await settings(page)).defaultAnnotationVisibility).toBe('PUBLIC');
    await page.reload();
    await expect(choose(page, 'Default visibility of annotations', /^Public/)).toBeChecked();
  });

  test('can be changed with the keyboard alone', async ({ page, user }) => {
    void user;
    await page.goto('/settings/privacy');
    await choose(page, 'Profile visibility', /^Public/).focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByText('Privacy updated')).toBeVisible();
    expect((await settings(page)).profileVisibility).toBe('PRIVATE');
  });

  test('switching a private profile to public accepts the pending requests', async ({
    page,
    user,
    browser,
  }) => {
    await mutate(page.request, 'PATCH', '/api/v1/me/settings', { profileVisibility: 'PRIVATE' });
    const asker = await otherReader(browser, 'asker');
    expect((await followUser(asker.request, user.username)).relationship).toBe('REQUESTED');
    expect(await pendingRequests(page.request)).toHaveLength(1);

    await page.goto('/settings/privacy');
    await pick(page, 'Profile visibility', /^Public/);
    await expect(page.getByText('Privacy updated')).toBeVisible();

    await expect.poll(async () => (await pendingRequests(page.request)).length).toBe(0);
    await page.goto(`/u/${user.username}`);
    await expect(page.getByRole('button', { name: '1 follower' })).toBeVisible();
    await asker.close();
  });

  test('a failed save keeps the old value and says so', async ({ page, user }) => {
    void user;
    await page.goto('/settings/privacy');
    await page.route('**/api/v1/me/settings', (route) =>
      route.fulfill({ status: 500, json: { type: 'about:blank', title: 'x', status: 500 } }),
    );
    await pick(page, 'Profile visibility', /^Private/);
    await expect(
      page.getByText('We could not save your privacy settings. Try again.'),
    ).toBeVisible();
    await expect(choose(page, 'Profile visibility', /^Public/)).toBeChecked();
    expect((await settings(page)).profileVisibility).toBe('PUBLIC');
  });
});

test.describe('Settings → Privacy: hidden books (M8.5)', () => {
  test('lists hidden books only, and Show on profile brings one back for everyone', async ({
    page,
    user,
    browser,
  }) => {
    const visitor = await otherReader(browser, 'visitor');
    const hidden = await addBook(page.request, WORKS.dracula, 'READ');
    const shown = await addBook(page.request, WORKS.pride, 'READ');
    const archived = await addBook(page.request, WORKS.moby, 'READ');
    await hideBook(page.request, hidden);
    await hideBook(page.request, archived);
    await mutate(page.request, 'POST', `/api/v1/library/${archived}/archive`);
    void shown;

    await page.goto('/settings/privacy');
    const list = page.getByRole('list', { name: 'Hidden books' });
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect(list.getByText('Dracula').first()).toBeVisible();

    const titles = async () =>
      (
        (await (await visitor.request.get(`/api/v1/users/${user.username}/library`)).json()) as {
          items: { title: string }[];
        }
      ).items.map((i) => i.title);
    expect(await titles()).toEqual(['Pride and Prejudice']);

    await list.getByRole('button', { name: 'Show Dracula on your profile' }).click();
    await expect(page.getByText('Book shown on your profile')).toBeVisible();
    await expect(page.getByText('No hidden books')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Hidden from your profile' })).toBeFocused();
    expect((await titles()).sort()).toEqual(['Dracula', 'Pride and Prejudice']);

    await page.goto(`/library/${hidden}`);
    await expect(page.getByText('Hidden from your profile')).toHaveCount(0);
    await visitor.close();
  });

  test('hiding from the book page adds it to the list without a reload', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.emma, 'READ');
    await page.goto('/settings/privacy');
    await expect(page.getByText('No hidden books')).toBeVisible();
    await hideBook(page.request, id);
    await page.goto('/settings/privacy');
    await expect(page.getByRole('button', { name: 'Show Emma on your profile' })).toBeVisible();
  });

  test('empty state', async ({ page, user }) => {
    void user;
    await page.goto('/settings/privacy');
    await expect(page.getByText('No hidden books')).toBeVisible();
    await expect(page.getByText('Hide a book from its menu on the book page.')).toBeVisible();
  });

  test('a failed Show keeps the row and says so', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.emma, 'READ');
    await hideBook(page.request, id);
    await page.goto('/settings/privacy');
    await page.route(`**/api/v1/library/${id}`, (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({ status: 500, json: { type: 'about:blank', title: 'x', status: 500 } })
        : route.continue(),
    );
    await page.getByRole('button', { name: 'Show Emma on your profile' }).click();
    await expect(page.getByText('We could not show this book. Try again.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show Emma on your profile' })).toBeVisible();
  });

  test('the list failing to load offers Retry', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.emma, 'READ');
    await hideBook(page.request, id);
    let failing = true;
    await page.route('**/api/v1/library/hidden*', (route) =>
      failing
        ? route.fulfill({ status: 500, json: { type: 'about:blank', title: 'x', status: 500 } })
        : route.continue(),
    );
    await page.goto('/settings/privacy');
    await expect(page.getByText('We couldn’t load your hidden books')).toBeVisible();
    failing = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('button', { name: 'Show Emma on your profile' })).toBeVisible();
  });

  test('API: anonymous is 401 and a user only ever gets their own hidden books', async ({
    page,
    user,
    browser,
    request,
  }) => {
    void user;
    const other = await otherReader(browser, 'other');
    const theirs = await addBook(other.request, WORKS.frankenstein, 'READ');
    await hideBook(other.request, theirs);
    const mine = await addBook(page.request, WORKS.emma, 'READ');
    await hideBook(page.request, mine);

    expect((await request.get('/api/v1/library/hidden')).status()).toBe(401);
    const body = (await (await page.request.get('/api/v1/library/hidden')).json()) as {
      items: { userBookId: string }[];
    };
    expect(body.items.map((i) => i.userBookId)).toEqual([mine]);
    await other.close();
  });
});

test.describe('Settings → Privacy in Spanish', () => {
  test.use({ locale: 'es-ES' });

  test('the section, the choices, the toast and the hidden list are translated', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.emma, 'READ');
    await hideBook(page.request, id);
    await page.goto('/settings/privacy');
    await expect(page.getByRole('heading', { level: 2, name: 'Privacidad' })).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Visibilidad del perfil' })).toBeVisible();
    await expect(
      page.getByText('Cambiar a Público acepta todas las solicitudes de seguimiento pendientes.'),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Ocultos en tu perfil' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mostrar Emma en tu perfil' })).toBeVisible();
    await pick(page, 'Visibilidad del perfil', /^Privado/);
    await expect(page.getByText('Privacidad actualizada')).toBeVisible();
  });
});
