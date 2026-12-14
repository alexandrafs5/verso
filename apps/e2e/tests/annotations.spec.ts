import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { send } from '../support/http';
import { addAnnotation, addBook, addNote, EDITIONS, WORKS } from '../support/library-api';
import { createOnboardedUser, newUser } from '../support/users';

async function openBook(page: Page, path = true) {
  const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
    editionRef: EDITIONS.frankenstein280,
  });
  if (path) await page.goto(`/library/${id}`);
  return id;
}

const items = (page: Page) => page.getByRole('region', { name: 'Annotations' }).locator('article');

test.describe('S8 Annotations tab (M6.2)', () => {
  test('starts empty, then lists a highlight and a bookmark by page', async ({ page, user }) => {
    void user;
    await openBook(page);
    await expect(page.getByRole('tab', { name: 'Annotations' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(
      page.getByRole('heading', { name: 'No highlights or bookmarks yet' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Add highlight' }).click();
    let dialog = page.getByRole('dialog', { name: 'Add highlight' });
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText('Write the text you want to keep.')).toBeVisible();
    await dialog.getByLabel('Text from the book').fill('Beware; for I am fearless.');
    await dialog.getByLabel('Page (of 280)').fill('281');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText('That is past the end of the book.')).toBeVisible();
    await dialog.getByLabel('Page (of 280)').fill('200');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();

    await page.getByRole('button', { name: 'Add bookmark' }).click();
    dialog = page.getByRole('dialog', { name: 'Add bookmark' });
    await dialog.getByLabel('Page (of 280)').fill('80');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();

    await expect(items(page)).toHaveCount(2);
    await expect(items(page).first()).toContainText('p. 80');
    await expect(items(page).last()).toContainText('Beware; for I am fearless.');
  });

  test('edits and deletes a highlight', async ({ page, user }) => {
    void user;
    const id = await openBook(page, false);
    await addAnnotation(page.request, id, { type: 'HIGHLIGHT', text: 'First words.', page: 10 });
    await page.goto(`/library/${id}`);

    await page.getByRole('button', { name: 'Edit highlight: p. 10' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit highlight' });
    await edit.getByLabel('Text from the book').fill('Better words.');
    await edit.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Better words.')).toBeVisible();

    await page.getByRole('button', { name: 'Delete highlight: p. 10' }).click();
    const remove = page.getByRole('dialog', { name: 'Delete highlight?' });
    await remove.getByRole('button', { name: 'Delete' }).click();
    await expect(
      page.getByRole('heading', { name: 'No highlights or bookmarks yet' }),
    ).toBeVisible();
  });

  test('adds, edits and deletes a note, and collapses a long one', async ({ page, user }) => {
    void user;
    const id = await openBook(page, false);
    await addAnnotation(page.request, id, { type: 'BOOKMARK', page: 10 });
    await page.goto(`/library/${id}`);
    const long = Array.from({ length: 12 }, (_, n) => `Line ${n + 1}`).join('\n');

    await page.getByRole('button', { name: 'Add note: p. 10' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add note' });
    await dialog.getByLabel('Your note').fill(long);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();

    const more = page.getByRole('button', { name: 'Read more' });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await more.click();
    await expect(page.getByRole('button', { name: 'Show less' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );

    await page.getByRole('button', { name: 'Edit note 1: p. 10' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit note' });
    await edit.getByLabel('Your note').fill('Short now.');
    await edit.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Short now.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Read more|Show less/ })).toHaveCount(0);

    await page.getByRole('button', { name: 'Delete note 1: p. 10' }).click();
    await page
      .getByRole('dialog', { name: 'Delete note?' })
      .getByRole('button', { name: 'Delete' })
      .click();
    await expect(page.getByText('Short now.')).toBeHidden();
  });

  test('the lock flips, survives a reload and says where the value comes from', async ({
    page,
    user,
  }) => {
    void user;
    const id = await openBook(page, false);
    const annotation = await addAnnotation(page.request, id, { type: 'BOOKMARK', page: 10 });
    await addNote(page.request, annotation, 'A thought.');
    await page.goto(`/library/${id}`);
    const locks = items(page)
      .first()
      .getByRole('button', { name: /^(Private|Public), / });
    await expect(locks).toHaveCount(2);
    const before = (await locks.first().textContent()) as string;
    const after = before === 'Private' ? 'Public' : 'Private';

    await locks.first().hover();
    await expect(page.getByRole('tooltip')).toHaveText(`${before} — inherited from your account`);

    await locks.first().click();
    // The note has no value of its own: it follows its bookmark.
    await expect(locks).toHaveText([after, after]);
    await page.reload();
    await expect(locks).toHaveText([after, after]);
    await locks.last().hover();
    await expect(page.getByRole('tooltip')).toHaveText(`${after} — inherited from this bookmark`);

    await locks.first().click();
    await expect(locks).toHaveText([before, before]);
    // The click closed the tooltip: the pointer has to leave and come back to open it.
    await page.mouse.move(0, 0);
    // The tooltip of the other lock stays mounted while it animates out.
    await expect(page.getByRole('tooltip')).toHaveCount(0);
    await locks.first().hover();
    await expect(page.getByRole('tooltip')).toHaveText(`${before} — inherited from your account`);
  });

  test('loads more past the first page', async ({ page, user }) => {
    void user;
    const id = await openBook(page, false);
    for (let at = 1; at <= 31; at += 1) {
      await addAnnotation(page.request, id, { type: 'BOOKMARK', page: at });
    }
    await page.goto(`/library/${id}`);
    await expect(items(page)).toHaveCount(30);
    await page.getByRole('button', { name: 'Load more' }).click();
    await expect(items(page)).toHaveCount(31);
  });

  test('shows an error with a way to retry, and keeps the text when a save fails', async ({
    page,
    user,
  }) => {
    void user;
    const path = '**/api/v1/library/*/annotations';
    const fail = { status: 500, json: { type: 'about:blank', title: 'x', status: 500 } };
    await page.route(path, (route) => route.fulfill(fail));
    await openBook(page);
    await expect(page.getByText('We could not load your annotations.')).toBeVisible();
    await page.unroute(path);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(
      page.getByRole('heading', { name: 'No highlights or bookmarks yet' }),
    ).toBeVisible();

    await page.route(path, (route) => route.fulfill(fail));
    await page.getByRole('button', { name: 'Add highlight' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add highlight' });
    await dialog.getByLabel('Text from the book').fill('Keep me.');
    await dialog.getByLabel('Page (of 280)').fill('5');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByRole('alert')).toContainText('We could not save.');
    await expect(dialog.getByLabel('Text from the book')).toHaveValue('Keep me.');
  });

  test('adds a highlight from the Log progress modal', async ({ page, user }) => {
    void user;
    await openBook(page, false);
    await page.goto('/library');
    await page.getByRole('button', { name: 'More actions for Frankenstein' }).click();
    await page.getByRole('menuitem', { name: 'Log progress' }).click();
    const modal = page.getByRole('dialog', { name: 'Log progress' });
    await modal.getByLabel('Page (of 280)').fill('42');
    await modal.getByRole('button', { name: 'Add highlight' }).click();

    const dialog = page.getByRole('dialog', { name: 'Add highlight' });
    await expect(modal).toBeHidden();
    await expect(dialog.getByLabel('Page (of 280)')).toHaveValue('42');
    await dialog.getByLabel('Text from the book').fill('From the modal.');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();

    await page
      .getByRole('link', { name: /Frankenstein/ })
      .first()
      .click();
    await expect(page.getByText('From the modal.')).toBeVisible();
  });

  test('refuses another reader and a visitor', async ({
    page,
    user,
    browser,
    playwright,
    baseURL,
  }) => {
    void user;
    const id = await openBook(page, false);
    const annotation = await addAnnotation(page.request, id, { type: 'BOOKMARK', page: 10 });
    const note = await addNote(page.request, annotation, 'Mine.');
    const calls = [
      ['POST', `/api/v1/library/${id}/annotations`, { type: 'BOOKMARK', page: 1 }],
      ['PATCH', `/api/v1/annotations/${annotation}`, { visibility: 'PUBLIC' }],
      ['DELETE', `/api/v1/annotations/${annotation}`, undefined],
      ['POST', `/api/v1/annotations/${annotation}/notes`, { body: 'x' }],
      ['PATCH', `/api/v1/notes/${note}`, { body: 'x' }],
      ['DELETE', `/api/v1/notes/${note}`, undefined],
    ] as const;

    const other = await browser.newContext();
    const stranger = (await other.newPage()).request;
    await createOnboardedUser(stranger, newUser('intruder'));
    const anonymous = await playwright.request.newContext({ baseURL });
    for (const [request, status] of [
      [stranger, 404],
      [anonymous, 401],
    ] as const) {
      expect((await request.get(`/api/v1/library/${id}/annotations`)).status()).toBe(status);
      for (const [method, path, body] of calls) {
        expect((await send(request, method, path, body)).status()).toBe(status);
      }
    }
    await other.close();
    await anonymous.dispose();
  });
});

test.describe('S8 Annotations tab in Spanish (M6.2)', () => {
  test.use({ locale: 'es-ES' });

  test('shows the tab, the empty state and the form in Spanish', async ({ page, user }) => {
    void user;
    await openBook(page);
    await expect(page.getByRole('tab', { name: 'Anotaciones' })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Aún no hay citas ni marcadores' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Añadir cita' }).click();
    const dialog = page.getByRole('dialog', { name: 'Añadir cita' });
    await expect(dialog.getByLabel('Texto del libro')).toBeVisible();
  });
});
