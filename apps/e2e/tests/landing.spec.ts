import { test, expect } from '../fixtures';

const HEADLINE = 'Your library. Your ritual.';

test.describe('landing page', () => {
  test('is server rendered', async ({ request }) => {
    const res = await request.get('/');
    expect(res.status()).toBe(200);
    expect(await res.text()).toContain(HEADLINE);
  });

  test('shows every section to a visitor and wakes the API', async ({ page }) => {
    const ping = page.waitForResponse((res) => res.url().endsWith('/api/health'));
    await page.goto('/');
    expect((await ping).status()).toBe(200);

    await expect(page).toHaveTitle('Verso — Your library. Your ritual.');
    await expect(page.getByRole('heading', { level: 1, name: HEADLINE })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'One result per book' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Why Verso' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Start your library' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'GitHub' })).toBeVisible();

    // One picture per device is visible, and it loads.
    for (const name of [/The Library screen/, /A book page/]) {
      const shot = page.getByRole('img', { name });
      await expect(shot).toHaveCount(1);
      await shot.scrollIntoViewIfNeeded();
      await expect
        .poll(() => shot.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
    }
  });

  test('leads to sign-up and sign-in', async ({ page }) => {
    await page.goto('/');
    const create = page.getByRole('link', { name: 'Create account' });
    await expect(create).toHaveCount(3);
    for (const link of await create.all()) await expect(link).toHaveAttribute('href', '/sign-up');
    await create.first().click();
    await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();

    await page.goto('/');
    await page.getByRole('link', { name: 'Sign in' }).last().click();
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  });

  test('sends a signed-in user home', async ({ page, user }) => {
    void user;
    await page.goto('/');
    await expect(page).toHaveURL(/\/home$/);
  });

  test('keeps the hero dark while the page follows the theme', async ({ page }) => {
    const colors = () =>
      page.evaluate(() => ({
        hero: getComputedStyle(document.querySelector('h1')!.closest('main > div')!)
          .backgroundColor,
        body: getComputedStyle(document.body).backgroundColor,
      }));

    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    const light = await colors();
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const dark = await colors();

    expect(dark.hero).toBe(light.hero);
    expect(dark.body).not.toBe(light.body);
  });

  test('cuts off no book in a narrow two-column layout', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll('main [aria-hidden="true"] .items-end')]
        .filter((shelf) => shelf.scrollWidth > shelf.clientWidth + 1)
        .map((shelf) => `${shelf.scrollWidth}/${shelf.clientWidth}`),
    );
    expect(clipped).toHaveLength(0);
  });

  test.describe('in Spanish', () => {
    test.use({ locale: 'es-ES' });

    test('translates the copy and uses the Spanish screenshots', async ({ page }) => {
      await page.goto('/');
      await expect(
        page.getByRole('heading', { level: 1, name: 'Tu biblioteca. Tu ritual.' }),
      ).toBeVisible();
      await expect(page.getByRole('link', { name: 'Crear cuenta' })).toHaveCount(3);
      const shot = page.getByRole('img', { name: /La pantalla Biblioteca/ });
      await expect(shot).toHaveAttribute('src', /library-es-light/);
    });
  });
});
