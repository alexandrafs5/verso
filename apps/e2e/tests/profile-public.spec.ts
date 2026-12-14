import type { APIRequestContext } from '@playwright/test';
import { test, expect } from '../fixtures';
import { mutate } from '../support/http';
import { publishReview, WORKS } from '../support/library-api';
import { profile, setFavorites, setProfileVisibility, workIdOf } from '../support/profile-api';
import { createOnboardedUser, newUser, registerVerified, signInApi } from '../support/users';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

/** A visitor: no cookies at all. */
async function visitor(
  playwright: { request: { newContext: (o: object) => Promise<APIRequestContext> } },
  baseURL: string | undefined,
  headers: Record<string, string> = {},
) {
  return playwright.request.newContext({ baseURL, extraHTTPHeaders: headers });
}

/** A bio, one favorite and one public review; returns the favorite's title. */
async function fillProfile(request: APIRequestContext, username: string): Promise<string> {
  await mutate(request, 'PATCH', '/api/v1/me', { bio: 'Reads at night, mostly gothic.' });
  const book = await publishReview(request, WORKS.frankenstein, {
    body: 'A public review of Frankenstein.',
  });
  await setFavorites(request, [await workIdOf(request, book)]);
  const header = (await profile(request, username)) as { favorites: { title: string }[] };
  return header.favorites[0]?.title ?? '';
}

test.describe('public profile for visitors (M8.7)', () => {
  test('the first HTML of a public profile holds the content and the link preview tags', async ({
    page,
    user,
    playwright,
    baseURL,
  }) => {
    const title = await fillProfile(page.request, user.username);
    const anonymous = await visitor(playwright, baseURL);

    const res = await anonymous.get(`/u/${user.username}`);
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).toContain(user.name);
    expect(html).toContain(`@${user.username}`);
    expect(html).toContain('Reads at night, mostly gothic.');
    expect(html).toContain(title);

    expect(html).toContain(`<title>${user.name} (@${user.username}) · Verso</title>`);
    expect(html).toMatch(/<meta property="og:title"/);
    expect(html).toMatch(/<meta property="og:description"/);
    expect(html).toMatch(/<meta property="og:type" content="profile"/);
    expect(html).toMatch(new RegExp(`<meta property="og:url" content="[^"]*/u/${user.username}"`));
    expect(html).toMatch(
      new RegExp(`<meta property="og:image" content="[^"]*/u/${user.username}/opengraph-image`),
    );
    expect(html).toMatch(/<meta name="twitter:card" content="summary_large_image"/);
    expect(html).toMatch(new RegExp(`<link rel="canonical" href="[^"]*/u/${user.username}"`));
    expect(html).not.toMatch(/<meta name="robots" content="[^"]*noindex/);
    await anonymous.dispose();
  });

  test('the Open Graph image answers a PNG for public, private and unknown profiles', async ({
    page,
    user,
    playwright,
    baseURL,
  }) => {
    await fillProfile(page.request, user.username);
    const anonymous = await visitor(playwright, baseURL);
    const priv = newUser('ogprivate');
    const ctx = await playwright.request.newContext({ baseURL });
    await createOnboardedUser(ctx, priv);
    await setProfileVisibility(ctx, 'PRIVATE');

    for (const username of [user.username, priv.username, 'nobody_here_x9']) {
      const res = await anonymous.get(`/u/${username}/opengraph-image`);
      expect(res.status(), username).toBe(200);
      expect(res.headers()['content-type']).toContain('image/png');
      expect((await res.body()).subarray(0, 4).equals(PNG)).toBe(true);
    }
    await anonymous.dispose();
    await ctx.dispose();
  });

  test('a private profile gives crawlers no bio and no favorite, and says it is private', async ({
    page,
    user,
    playwright,
    baseURL,
  }) => {
    const title = await fillProfile(page.request, user.username);
    await setProfileVisibility(page.request, 'PRIVATE');
    const anonymous = await visitor(playwright, baseURL);

    const html = await (await anonymous.get(`/u/${user.username}`)).text();
    expect(html).toMatch(/<meta name="robots" content="noindex, nofollow"/);
    expect(html).toContain(user.name);
    expect(html).toContain('This account is private');
    expect(html).not.toContain('Reads at night');
    expect(html).not.toContain(title);
    await anonymous.dispose();
  });

  test('an unknown username answers 404 and says so', async ({ browser, playwright, baseURL }) => {
    const anonymous = await visitor(playwright, baseURL);
    const res = await anonymous.get('/u/nobody_here_x9');
    expect(res.status()).toBe(404);
    expect(await res.text()).toMatch(/<meta name="robots" content="noindex/);
    await anonymous.dispose();

    const page = await (await browser.newContext()).newPage();
    await page.goto('/u/nobody_here_x9');
    await expect(
      page.getByRole('heading', { name: 'We could not find this profile' }),
    ).toBeVisible();
  });

  test('a visitor sees the slim bar, reads the tabs and follows through sign-in', async ({
    page,
    user,
    browser,
  }) => {
    await fillProfile(page.request, user.username);
    const viewer = newUser('viewer');
    await createOnboardedUser((await (await browser.newContext()).newPage()).request, viewer);

    const guest = await (await browser.newContext()).newPage();
    await guest.goto(`/u/${user.username}`);
    const bar = guest.getByRole('navigation', { name: 'Visitor navigation' });
    await expect(bar.getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(bar.getByRole('link', { name: 'Sign up' })).toBeVisible();
    await expect(guest.getByRole('navigation', { name: 'Primary navigation' })).toHaveCount(0);
    await expect(guest.getByRole('button', { name: 'Account menu' })).toHaveCount(0);
    await expect(guest.getByRole('heading', { level: 1, name: user.name })).toBeVisible();
    await expect(guest.getByRole('region', { name: 'Favorites' })).toBeVisible();
    await expect(guest.getByRole('button', { name: /follower|following/i })).toHaveCount(0);

    await guest.getByRole('tab', { name: 'Reviews' }).click();
    await expect(guest.getByText('A public review of Frankenstein.')).toBeVisible();
    await guest.getByRole('tab', { name: 'Library' }).click();
    await expect(guest.getByRole('tab', { name: /Read/ }).first()).toBeVisible();

    await guest.getByRole('link', { name: 'Follow', exact: true }).click();
    await expect(guest).toHaveURL(/\/sign-in\?next=%2Fu%2F/);
    await guest.getByLabel('Email').fill(viewer.email);
    await guest.getByLabel('Password', { exact: true }).fill(viewer.password);
    await guest.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(guest).toHaveURL(new RegExp(`/u/${user.username}$`));
    await expect(guest.getByRole('button', { name: 'Follow', exact: true })).toBeVisible();
    await expect(guest.getByRole('navigation', { name: 'Visitor navigation' })).toHaveCount(0);
  });

  test('a visitor can ask to follow a private profile through sign-in, and sees only the lock', async ({
    page,
    user,
    browser,
  }) => {
    await setProfileVisibility(page.request, 'PRIVATE');
    const guest = await (await browser.newContext()).newPage();
    await guest.goto(`/u/${user.username}`);
    await expect(guest.getByRole('heading', { name: 'This account is private' })).toBeVisible();
    await expect(guest.getByRole('tab')).toHaveCount(0);
    await expect(guest.getByRole('region', { name: 'Favorites' })).toHaveCount(0);
    await guest.getByRole('link', { name: 'Request to follow' }).click();
    await expect(guest).toHaveURL(/\/sign-in\?next=/);
  });

  test('sign-in ignores a next that leaves the app', async ({ browser }) => {
    const viewer = newUser('nexter');
    await createOnboardedUser((await (await browser.newContext()).newPage()).request, viewer);
    const guest = await (await browser.newContext()).newPage();
    await guest.goto('/sign-in?next=https%3A%2F%2Fevil.test');
    await guest.getByLabel('Email').fill(viewer.email);
    await guest.getByLabel('Password', { exact: true }).fill(viewer.password);
    await guest.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(guest).toHaveURL(/\/home$/);
  });

  test('a signed-in reader gets the app shell, and the owner never sees a Follow button', async ({
    page,
    user,
    browser,
  }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __sawFollow?: string };
      new MutationObserver(() => {
        for (const el of document.querySelectorAll('a, button')) {
          if (el.textContent?.trim() === 'Follow') w.__sawFollow = el.outerHTML;
        }
      }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await page.goto(`/u/${user.username}`);
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: user.name })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('button', { name: /Follow/ })).toHaveCount(0);
    expect(
      await page.evaluate(() => (window as unknown as { __sawFollow?: string }).__sawFollow),
    ).toBeUndefined();

    const other = newUser('shell');
    const ctx = await browser.newContext();
    await createOnboardedUser((await ctx.newPage()).request, other);
    const mine = await ctx.newPage();
    await mine.goto(`/u/${user.username}`);
    await expect(mine.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await expect(mine.getByRole('button', { name: 'Follow', exact: true })).toBeVisible();
    await expect(mine.getByRole('navigation', { name: 'Visitor navigation' })).toHaveCount(0);
  });

  test('a reader who has not finished onboarding is sent to onboarding', async ({
    page,
    user,
    browser,
  }) => {
    void page;
    const fresh = newUser('fresh');
    const ctx = await browser.newContext();
    const tab = await ctx.newPage();
    await registerVerified(tab.request, fresh);
    await signInApi(tab.request, fresh);
    await tab.goto(`/u/${user.username}`);
    await expect(tab).toHaveURL(/\/onboarding\//);
  });
});

test.describe('public profile in Spanish (M8.7)', () => {
  test.use({ locale: 'es-ES', extraHTTPHeaders: { 'accept-language': 'es-ES,es;q=0.9' } });

  test('the visitor bar and the preview text are translated', async ({
    page,
    user,
    browser,
    playwright,
    baseURL,
  }) => {
    const anonymous = await visitor(playwright, baseURL, { 'accept-language': 'es-ES,es;q=0.9' });
    const html = await (await anonymous.get(`/u/${user.username}`)).text();
    expect(html).toContain('comparte lo que lee en Verso');
    await anonymous.dispose();

    void page;
    const guest = await (await browser.newContext({ locale: 'es-ES' })).newPage();
    await guest.goto(`/u/${user.username}`);
    const bar = guest.getByRole('navigation', { name: 'Navegación de visitante' });
    await expect(bar.getByRole('link', { name: 'Iniciar sesión' })).toBeVisible();
    await expect(bar.getByRole('link', { name: 'Crear cuenta' })).toBeVisible();
    await expect(guest.getByRole('link', { name: 'Seguir', exact: true })).toBeVisible();
  });
});
