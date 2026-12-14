import { test, expect } from '../fixtures';
import { addBook, WORKS } from '../support/library-api';

test.describe('Spanish (Accept-Language: es)', () => {
  test.use({ locale: 'es-ES' });

  test('auth screens are translated', async ({ page }) => {
    await page.goto('/sign-in');
    await expect(page.getByRole('heading', { name: 'Te damos la bienvenida' })).toBeVisible();
    await expect(page.getByLabel('Correo electrónico')).toBeVisible();
    await page.goto('/sign-up');
    await expect(page.getByRole('heading', { name: 'Crear cuenta' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  });

  test('library, statuses and empty states are translated', async ({ page, user }) => {
    void user;
    await page.goto('/library');
    await expect(page.getByRole('heading', { name: 'Biblioteca', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tu biblioteca está vacía' })).toBeVisible();

    await addBook(page.request, WORKS.dracula, 'READING');
    await page.reload();
    await expect(page.getByRole('tab', { name: /^Leyendo/ })).toBeVisible();
  });

  test('validation messages are translated', async ({ page }) => {
    await page.goto('/sign-in');
    await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
    await expect(page.getByText('Escribe tu correo electrónico.')).toBeVisible();
  });

  test('settings and Home are translated', async ({ page, user }) => {
    void user;
    await page.goto('/home');
    await expect(
      page.getByRole('heading', { name: 'Empieza añadiendo el libro que estás leyendo' }),
    ).toBeVisible();
    await page.goto('/settings/tags');
    await expect(page.getByRole('heading', { name: 'Etiquetas', level: 2 })).toBeVisible();
  });
});

test.describe('English fallback', () => {
  test.use({ locale: 'fr-FR' });

  test('an unsupported language falls back to English', async ({ page }) => {
    await page.goto('/sign-in');
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });
});
