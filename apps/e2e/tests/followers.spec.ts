import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { answerRequest } from '../support/follows';
import { mutate } from '../support/http';
import { followUser, profile } from '../support/profile-api';
import { createOnboardedUser, newUser, type TestUser } from '../support/users';

type Reader = { request: APIRequestContext; user: TestUser; close: () => Promise<void> };

/** Another signed-in reader, in a context of their own. */
async function otherReader(browser: Browser, label: string): Promise<Reader> {
  const context = await browser.newContext();
  const request = (await context.newPage()).request;
  const user = newUser(label);
  await createOnboardedUser(request, user);
  return { request, user, close: () => context.close() };
}

const makePrivate = (request: APIRequestContext) =>
  mutate(request, 'PATCH', '/api/v1/me/settings', { profileVisibility: 'PRIVATE' });

const dialog = (page: Page, name: 'Followers' | 'Following' | 'Seguidores' | 'Seguidos') =>
  page.getByRole('dialog', { name });

test.describe('S11 followers and following (M8.4)', () => {
  test('opens from the count, keeps the URL, closes with Esc and returns the focus', async ({
    page,
    user,
    browser,
  }) => {
    const fan = await otherReader(browser, 'fan');
    await followUser(fan.request, user.username);

    await page.goto(`/u/${user.username}`);
    const count = page.getByRole('button', { name: '1 follower' });
    await count.click();
    await expect(page).toHaveURL(/\?list=followers$/);
    const modal = dialog(page, 'Followers');
    await expect(
      modal.getByRole('link', { name: `Open the profile of ${fan.user.name}` }),
    ).toBeVisible();
    await expect(modal.getByText(`@${fan.user.username}`)).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);
    await expect(page).not.toHaveURL(/list=/);
    await expect(count).toBeFocused();

    // The URL alone brings the modal back.
    await count.click();
    await expect(page).toHaveURL(/\?list=followers$/);
    await page.reload();
    await expect(dialog(page, 'Followers')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page, 'Followers')).toHaveCount(0);

    await page.getByRole('button', { name: '0 following' }).click();
    await expect(page).toHaveURL(/\?list=following$/);
    await expect(dialog(page, 'Following').getByText('Not following anyone yet')).toBeVisible();
    await fan.close();
  });

  test('says when there are no followers', async ({ page, user }) => {
    await page.goto(`/u/${user.username}?list=followers`);
    await expect(dialog(page, 'Followers').getByText('No followers yet')).toBeVisible();
  });

  test("another reader's lists have no actions and the rows open the profile", async ({
    page,
    user,
    browser,
  }) => {
    void user;
    const owner = await otherReader(browser, 'owner');
    const fan = await otherReader(browser, 'fan');
    await followUser(fan.request, owner.user.username);

    await page.goto(`/u/${owner.user.username}`);
    await page.getByRole('button', { name: '1 follower' }).click();
    const modal = dialog(page, 'Followers');
    await expect(modal.getByRole('link')).toHaveCount(1);
    await expect(modal.getByRole('button', { name: /Remove|Accept|Decline/ })).toHaveCount(0);

    await modal.getByRole('link', { name: `Open the profile of ${fan.user.name}` }).click();
    await expect(page).toHaveURL(new RegExp(`/u/${fan.user.username}$`));
    await expect(page.getByRole('heading', { level: 1, name: fan.user.name })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await owner.close();
    await fan.close();
  });

  test('loads more with the cursor', async ({ page, user, browser }) => {
    void user;
    const owner = await otherReader(browser, 'owner');
    const fans = [await otherReader(browser, 'fa'), await otherReader(browser, 'fb')];
    for (const fan of fans) await followUser(fan.request, owner.user.username);

    // Two real followers, served one per page. The first answer is real; the second reuses it.
    let items: unknown[] = [];
    await page.route(`**/api/v1/users/${owner.user.username}/followers*`, async (route) => {
      if (new URL(route.request().url()).searchParams.has('cursor')) {
        await route.fulfill({ json: { items: items.slice(1), nextCursor: null } });
        return;
      }
      const response = await route.fetch();
      items = ((await response.json()) as { items: unknown[] }).items;
      await route.fulfill({ response, json: { items: items.slice(0, 1), nextCursor: 'more' } });
    });

    await page.goto(`/u/${owner.user.username}?list=followers`);
    const modal = dialog(page, 'Followers');
    await expect(modal.getByRole('link')).toHaveCount(1);
    await modal.getByRole('button', { name: 'Load more' }).click();
    await expect(modal.getByRole('link')).toHaveCount(2);
    await expect(modal.getByRole('button', { name: 'Load more' })).toHaveCount(0);
    await owner.close();
    for (const fan of fans) await fan.close();
  });

  test('shows an error with Retry when the list cannot load', async ({ page, user }) => {
    let fail = true;
    await page.route(`**/api/v1/users/${user.username}/followers*`, (route) =>
      fail ? route.fulfill({ status: 500, json: {} }) : route.continue(),
    );
    await page.goto(`/u/${user.username}?list=followers`);
    const modal = dialog(page, 'Followers');
    await expect(modal.getByText('We could not load this list')).toBeVisible();
    fail = false;
    await modal.getByRole('button', { name: 'Try again' }).click();
    await expect(modal.getByText('No followers yet')).toBeVisible();
  });

  test('the owner accepts and declines requests, and the counts follow', async ({
    page,
    user,
    browser,
  }) => {
    await makePrivate(page.request);
    const accepted = await otherReader(browser, 'yes');
    const declined = await otherReader(browser, 'no');
    await followUser(accepted.request, user.username);
    await followUser(declined.request, user.username);

    await page.goto(`/u/${user.username}`);
    await page.getByRole('button', { name: '0 followers' }).click();
    const modal = dialog(page, 'Followers');
    const requests = modal.getByRole('region', { name: /^Requests/ });
    await expect(requests.getByRole('listitem')).toHaveCount(2);
    await expect(modal.getByText('No followers yet')).toBeVisible();

    await requests
      .getByRole('button', { name: `Accept the request of ${accepted.user.name}` })
      .click();
    await expect(requests.getByRole('listitem')).toHaveCount(1);
    await expect(
      modal.getByRole('link', { name: `Open the profile of ${accepted.user.name}` }),
    ).toBeVisible();

    await requests
      .getByRole('button', { name: `Decline the request of ${declined.user.name}` })
      .click();
    await expect(requests).toHaveCount(0);

    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: '1 follower' })).toBeVisible();
    expect(await profile(accepted.request, user.username)).toMatchObject({
      relationship: 'FOLLOWING',
      canViewContent: true,
    });
    expect(await profile(declined.request, user.username)).toMatchObject({
      relationship: 'NONE',
      canViewContent: false,
    });
    await accepted.close();
    await declined.close();
  });

  test('Remove asks first, Cancel changes nothing, and the follower can follow again', async ({
    page,
    user,
    browser,
  }) => {
    const fan = await otherReader(browser, 'fan');
    await followUser(fan.request, user.username);

    await page.goto(`/u/${user.username}?list=followers`);
    const modal = dialog(page, 'Followers');
    await modal
      .getByRole('button', { name: `Remove ${fan.user.name} from your followers` })
      .click();
    await expect(
      modal.getByText(`Remove ${fan.user.name}? They can follow you again.`),
    ).toBeVisible();
    await modal.getByRole('button', { name: 'Cancel' }).click();
    await expect(modal.getByText(/They can follow you again/)).toHaveCount(0);
    expect(await profile(fan.request, user.username)).toMatchObject({ relationship: 'FOLLOWING' });

    await modal
      .getByRole('button', { name: `Remove ${fan.user.name} from your followers` })
      .click();
    await modal.getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(modal.getByText('No followers yet')).toBeVisible();
    expect(await profile(fan.request, user.username)).toMatchObject({
      relationship: 'NONE',
      followerCount: 0,
    });

    expect(await followUser(fan.request, user.username)).toEqual({ relationship: 'FOLLOWING' });
    await fan.close();
  });

  test('a failed action shows a message and keeps the row', async ({ page, user, browser }) => {
    const fan = await otherReader(browser, 'fan');
    await followUser(fan.request, user.username);
    await page.route('**/api/v1/me/followers/*', (route) =>
      route.fulfill({ status: 500, json: {} }),
    );

    await page.goto(`/u/${user.username}?list=followers`);
    const modal = dialog(page, 'Followers');
    await modal
      .getByRole('button', { name: `Remove ${fan.user.name} from your followers` })
      .click();
    await modal.getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(page.getByText('We could not complete that. Try again.')).toBeVisible();
    await expect(
      modal.getByRole('link', { name: `Open the profile of ${fan.user.name}` }),
    ).toBeVisible();
    await fan.close();
  });

  test('a private profile lists its people only to the owner and approved followers', async ({
    page,
    user,
    browser,
  }) => {
    void user;
    const owner = await otherReader(browser, 'owner');
    await makePrivate(owner.request);
    await followUser(page.request, owner.user.username);

    await page.goto(`/u/${owner.user.username}`);
    await expect(page.getByRole('button', { name: /follower|following/i })).toHaveCount(0);
    const res = await page.request.get(`/api/v1/users/${owner.user.username}/followers`);
    expect(res.status()).toBe(403);

    await answerRequest(owner.request, user.username, 'accept');
    await page.reload();
    await page.getByRole('button', { name: '1 follower' }).click();
    await expect(
      dialog(page, 'Followers').getByRole('link', { name: `Open the profile of ${user.name}` }),
    ).toBeVisible();
    await owner.close();
  });

  test('turning the profile public accepts every pending request', async ({
    page,
    user,
    browser,
  }) => {
    await makePrivate(page.request);
    const a = await otherReader(browser, 'a');
    const b = await otherReader(browser, 'b');
    await followUser(a.request, user.username);
    await followUser(b.request, user.username);

    await page.goto(`/u/${user.username}?list=followers`);
    await expect(
      dialog(page, 'Followers')
        .getByRole('region', { name: /^Requests/ })
        .getByRole('listitem'),
    ).toHaveCount(2);

    await mutate(page.request, 'PATCH', '/api/v1/me/settings', { profileVisibility: 'PUBLIC' });
    await page.reload();
    const modal = dialog(page, 'Followers');
    await expect(modal.getByRole('link')).toHaveCount(2);
    await expect(modal.getByRole('region', { name: /^Requests/ })).toHaveCount(0);
    expect(await profile(a.request, user.username)).toMatchObject({ relationship: 'FOLLOWING' });
    expect(await profile(b.request, user.username)).toMatchObject({ relationship: 'FOLLOWING' });
    await a.close();
    await b.close();
  });
});

test.describe('followers in Spanish', () => {
  test.use({ locale: 'es-ES' });

  test('the modal, the requests and Remove are translated', async ({ page, user, browser }) => {
    await makePrivate(page.request);
    const asked = await otherReader(browser, 'asked');
    const member = await otherReader(browser, 'member');
    await followUser(member.request, user.username);
    await answerRequest(page.request, member.user.username, 'accept');
    await followUser(asked.request, user.username);

    await page.goto(`/u/${user.username}`);
    await page.getByRole('button', { name: '1 seguidor' }).click();
    const modal = dialog(page, 'Seguidores');
    await expect(modal.getByRole('region', { name: /^Solicitudes/ })).toBeVisible();
    await expect(
      modal.getByRole('button', { name: `Aceptar la solicitud de ${asked.user.name}` }),
    ).toBeVisible();
    await expect(
      modal.getByRole('button', { name: `Rechazar la solicitud de ${asked.user.name}` }),
    ).toBeVisible();
    await modal
      .getByRole('button', { name: `Quitar a ${member.user.name} de tus seguidores` })
      .click();
    await expect(
      modal.getByText(`¿Quitar a ${member.user.name}? Podrá volver a seguirte.`),
    ).toBeVisible();
    await asked.close();
    await member.close();
  });
});
