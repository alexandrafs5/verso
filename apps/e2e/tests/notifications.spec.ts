import type { Locator, Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { mutate } from '../support/http';
import { addBook, WORKS } from '../support/library-api';
import { insertNotifications, notificationsOf, unreadCountOf } from '../support/notifications';
import { followUser, profile, workIdOf } from '../support/profile-api';
import { otherReader } from '../support/readers';

const makePrivate = (page: Page) =>
  mutate(page.request, 'PATCH', '/api/v1/me/settings', { profileVisibility: 'PRIVATE' });

const bell = (page: Page, unread: number) =>
  page.getByRole('button', {
    name: unread > 0 ? `Notifications, ${unread} unread` : 'Notifications',
  });
const rows = (scope: Page | Locator) =>
  scope.getByRole('list', { name: 'Notifications' }).getByRole('listitem');
const dropdown = (page: Page) => page.getByRole('dialog', { name: 'Notifications' });

test.describe('S12 notifications (M9.2)', () => {
  test('a follow request: the bell counts it, Accept clears it and tells the requester', async ({
    page,
    user,
    browser,
  }) => {
    await makePrivate(page);
    const fan = await otherReader(browser, 'fan');
    await followUser(fan.request, user.username);

    await page.goto('/home');
    await bell(page, 1).click();
    const row = dropdown(page)
      .getByRole('listitem')
      .filter({
        hasText: `${fan.user.name} requested to follow you`,
      });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: `Accept the request of ${fan.user.name}` }).click();

    await expect(dropdown(page).getByText('You’re all caught up')).toBeVisible();
    await expect(bell(page, 0)).toBeVisible();
    expect(await profile(fan.request, user.username)).toMatchObject({ relationship: 'FOLLOWING' });
    expect((await notificationsOf(fan.request)).map((n) => n.type)).toEqual(['FOLLOW_ACCEPTED']);
    expect((await notificationsOf(page.request)).map((n) => n.type)).toEqual([]);
    await fan.close();
  });

  test('Decline clears the request and tells the requester nothing', async ({
    page,
    user,
    browser,
  }) => {
    await makePrivate(page);
    const fan = await otherReader(browser, 'fan');
    await followUser(fan.request, user.username);

    await page.goto('/notifications');
    await page.getByRole('button', { name: `Decline the request of ${fan.user.name}` }).click();
    await expect(page.getByText('You’re all caught up')).toBeVisible();
    expect(await profile(fan.request, user.username)).toMatchObject({ relationship: 'NONE' });
    expect(await notificationsOf(fan.request)).toEqual([]);
    await fan.close();
  });

  test('a request answered elsewhere shows an error toast and the row goes', async ({
    page,
    user,
    browser,
  }) => {
    await makePrivate(page);
    const fan = await otherReader(browser, 'fan');
    await followUser(fan.request, user.username);
    await page.goto('/notifications');
    await expect(page.getByText(`${fan.user.name} requested to follow you`)).toBeVisible();

    // The owner answers in another tab, so this row is stale.
    const { answerRequest } = await import('../support/follows');
    await answerRequest(page.request, fan.user.username, 'decline');
    await page.getByRole('button', { name: `Accept the request of ${fan.user.name}` }).click();
    await expect(page.getByText('We could not answer that request. Try again.')).toBeVisible();
    await expect(page.getByText('You’re all caught up')).toBeVisible();
    await fan.close();
  });

  test('a new follower: the row marks read on click and opens the profile', async ({
    page,
    user,
    browser,
  }) => {
    const fan = await otherReader(browser, 'fan');
    await followUser(fan.request, user.username);

    await page.goto('/notifications');
    await expect(page.getByText('Unread', { exact: true })).toHaveCount(1);
    await page
      .getByRole('link', { name: new RegExp(`${fan.user.name} started following you`) })
      .click();
    await expect(page).toHaveURL(new RegExp(`/u/${fan.user.username}`));
    expect(await unreadCountOf(page.request)).toBe(0);
    await page.goBack();
    await expect(page.getByText('Unread', { exact: true })).toHaveCount(0);
    await fan.close();
  });

  test('opening the dropdown or the page marks nothing as read', async ({
    page,
    user,
    browser,
  }) => {
    const fan = await otherReader(browser, 'fan');
    await followUser(fan.request, user.username);
    await page.goto('/home');
    await bell(page, 1).click();
    await expect(dropdown(page).getByText('Unread', { exact: true })).toHaveCount(1);
    await dropdown(page).getByRole('link', { name: 'See all' }).click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(page.getByText('Unread', { exact: true })).toHaveCount(1);
    expect(await unreadCountOf(page.request)).toBe(1);
    await fan.close();
  });

  test('Mark all as read clears the dots and the badge, and the row stays listed', async ({
    page,
    user,
    browser,
  }) => {
    const a = await otherReader(browser, 'a');
    const b = await otherReader(browser, 'b');
    await followUser(a.request, user.username);
    await followUser(b.request, user.username);

    await page.goto('/notifications');
    await expect(page.getByText('Unread', { exact: true })).toHaveCount(2);
    await expect(bell(page, 2)).toBeVisible();
    await page.getByRole('button', { name: 'Mark all as read' }).click();
    await expect(page.getByText('Unread', { exact: true })).toHaveCount(0);
    await expect(bell(page, 0)).toBeVisible();
    await expect(rows(page)).toHaveCount(2);
    await a.close();
    await b.close();
  });

  test('the dropdown lists the latest 10 and the page pages by 20', async ({ page, user }) => {
    await insertNotifications(
      user.username,
      Array.from({ length: 25 }, (_, i) => ({
        type: 'IMPORT_FINISHED' as const,
        data: { importId: `i${i}` },
        ageSeconds: i,
      })),
    );

    await page.goto('/home');
    await bell(page, 25).click();
    await expect(rows(dropdown(page))).toHaveCount(10);

    await page.goto('/notifications');
    await expect(rows(page)).toHaveCount(20);
    await page.getByRole('button', { name: 'Load more' }).click();
    await expect(rows(page)).toHaveCount(25);
    await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);
  });

  test('the two system types render and open their targets', async ({ page, user }) => {
    const bookId = await addBook(page.request, WORKS.dracula, 'READING');
    const workId = await workIdOf(page.request, bookId);
    await insertNotifications(user.username, [
      { type: 'IMPORT_FINISHED', data: { importId: 'i1' }, ageSeconds: 5 },
      { type: 'MANUAL_BOOK_APPROVED', data: { workId, title: 'My Manual Book' }, ageSeconds: 1 },
    ]);

    await page.goto('/notifications');
    await expect(page.getByText('Your Goodreads import finished')).toBeVisible();
    await page.getByRole('link', { name: /Your book “My Manual Book” was approved/ }).click();
    await expect(page).toHaveURL(new RegExp(`/works/${workId}`));
    await page.goto('/notifications');
    await page.getByRole('link', { name: /Your Goodreads import finished/ }).click();
    await expect(page).toHaveURL(/\/import$/);
  });

  test('shows how long ago a row arrived, with no console error', async ({ page, user }) => {
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await insertNotifications(user.username, [
      { type: 'IMPORT_FINISHED', data: { importId: 'i1' }, ageSeconds: 2 * 60 * 60 },
    ]);

    await page.goto('/notifications');
    await expect(page.getByText('2 hours ago')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('says when everything is read', async ({ page, user }) => {
    void user;
    await page.goto('/notifications');
    await expect(page.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible();
    await expect(page.getByText('You’re all caught up')).toBeVisible();
    await bell(page, 0).click();
    await expect(dropdown(page).getByText('You’re all caught up')).toBeVisible();
  });

  test('shows an error and loads again on Retry', async ({ page, user }) => {
    void user;
    await page.route('**/api/v1/notifications?*', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/problem+json',
        body: JSON.stringify({
          type: 'about:blank',
          title: 'Error',
          status: 500,
          code: 'INTERNAL_ERROR',
        }),
      }),
    );
    await page.goto('/notifications');
    await expect(page.getByText('We couldn’t load your notifications')).toBeVisible();
    await page.unroute('**/api/v1/notifications?*');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('You’re all caught up')).toBeVisible();
  });

  test('a failed count hides the badge and the bell still works', async ({ page, user }) => {
    void user;
    await page.route('**/api/v1/notifications/unread-count', (route) =>
      route.fulfill({ status: 500, contentType: 'application/problem+json', body: '{}' }),
    );
    await page.goto('/home');
    await bell(page, 0).click();
    await expect(dropdown(page)).toBeVisible();
  });

  test('the count refreshes when the tab comes back to the front', async ({
    page,
    user,
    browser,
  }) => {
    await page.goto('/home');
    await expect(bell(page, 0)).toBeVisible();
    const fan = await otherReader(browser, 'fan');
    await followUser(fan.request, user.username);

    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
    await expect(bell(page, 1)).toBeVisible();
    await fan.close();
  });

  test('a signed-out visitor is sent to sign in', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto('/notifications');
    await expect(page).toHaveURL(/\/sign-in/);
    await context.close();
  });

  test('another reader never sees these rows', async ({ page, user, browser }) => {
    const fan = await otherReader(browser, 'fan');
    await followUser(fan.request, user.username);
    await expect(async () => expect(await unreadCountOf(page.request)).toBe(1)).toPass();
    expect(await unreadCountOf(fan.request)).toBe(0);
    const stranger = await otherReader(browser, 'stranger');
    const id = (await notificationsOf(page.request))[0]?.id;
    const res = await stranger.request.post(`/api/v1/notifications/${id}/read`, {
      headers: { Origin: 'http://localhost:3100' },
    });
    expect(res.status()).toBe(404);
    expect(await unreadCountOf(page.request)).toBe(1);
    await fan.close();
    await stranger.close();
  });
});

test.describe('notifications in Spanish', () => {
  test.use({ locale: 'es-ES' });

  test('the bell, the sentences and the actions are translated', async ({
    page,
    user,
    browser,
  }) => {
    await makePrivate(page);
    const fan = await otherReader(browser, 'fan');
    await followUser(fan.request, user.username);

    await page.goto('/home');
    await page.getByRole('button', { name: 'Notificaciones, 1 sin leer' }).click();
    const panel = page.getByRole('dialog', { name: 'Notificaciones' });
    await expect(panel.getByText(`${fan.user.name} solicitó seguirte`)).toBeVisible();
    await expect(
      panel.getByRole('button', { name: `Aceptar la solicitud de ${fan.user.name}` }),
    ).toBeVisible();
    await expect(
      panel.getByRole('button', { name: `Rechazar la solicitud de ${fan.user.name}` }),
    ).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Marcar todo como leído' })).toBeVisible();
    await panel.getByRole('link', { name: 'Ver todo' }).click();
    await expect(page.getByRole('heading', { name: 'Notificaciones', level: 1 })).toBeVisible();
    await panel.waitFor({ state: 'detached' });
    await fan.close();
  });

  test('says "Estás al día" when empty', async ({ page, user }) => {
    void user;
    await page.goto('/notifications');
    await expect(page.getByText('Estás al día')).toBeVisible();
  });
});
