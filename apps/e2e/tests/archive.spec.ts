import { test, expect } from '../fixtures';
import { addBook, archiveBook, createTag, setBookTags, WORKS } from '../support/library-api';

test.describe('archive, restore and delete (S8 dialog, Settings → Data)', () => {
  test('archives from the library menu, with undo', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/library');
    await page.getByRole('button', { name: 'More actions for Dracula' }).click();
    await page.getByRole('menuitem', { name: 'Remove from library' }).click();
    const dialog = page.getByRole('dialog', { name: 'Remove from library' });
    await expect(dialog.getByText(/Archive hides the book everywhere/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Archive' }).click();
    await expect(page.getByText('Book archived')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('Book restored')).toBeVisible();
    await expect(page.getByRole('button', { name: 'More actions for Dracula' })).toBeVisible();
  });

  test('cancel closes the dialog and changes nothing', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/library');
    await page.getByRole('button', { name: 'More actions for Dracula' }).click();
    await page.getByRole('menuitem', { name: 'Remove from library' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'More actions for Dracula' })).toBeVisible();
  });

  test('archived books are listed in Settings → Data and can be restored with status and tags intact', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READ');
    const tag = await createTag(page.request, 'Keepers', 'FOREST');
    await setBookTags(page.request, id, [tag]);
    await archiveBook(page.request, id);

    await page.goto('/settings/data');
    await expect(page.getByRole('heading', { name: 'Archived books' })).toBeVisible();
    const list = page.getByRole('list', { name: 'Archived books' });
    await expect(list.getByRole('paragraph').filter({ hasText: 'Frankenstein' })).toBeVisible();
    await expect(list.getByText(/^Archived /)).toBeVisible();

    await page.getByRole('button', { name: 'Restore Frankenstein' }).click();
    await expect(page.getByText('Book restored')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'No archived books' })).toBeVisible();

    await page.goto('/library?status=READ');
    await expect(page.getByRole('button', { name: 'More actions for Frankenstein' })).toBeVisible();
    await expect(
      page.getByRole('group', { name: 'Filter by tag' }).getByRole('button', { name: 'Keepers' }),
    ).toBeVisible();
  });

  test('deleting permanently needs a second confirmation and removes the book for good', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.moby, 'READING');
    await archiveBook(page.request, id);
    await page.goto('/settings/data');
    await page.getByRole('button', { name: 'Delete permanently: Moby-Dick' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Delete permanently?' })).toBeVisible();
    await expect(dialog.getByText(/You cannot undo it/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Delete permanently' }).click();
    await expect(page.getByText('Book deleted')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'No archived books' })).toBeVisible();

    // Gone from every list; adding it again starts fresh.
    await page.goto('/library');
    await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();
    await page.goto(`/works/${encodeURIComponent(WORKS.moby.ref)}`);
    await expect(page.getByRole('button', { name: 'Want to read: Moby-Dick' })).toBeVisible();
  });

  test('permanent delete from the library goes through a confirmation step and can go back', async ({
    page,
    user,
  }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/library');
    await page.getByRole('button', { name: 'More actions for Dracula' }).click();
    await page.getByRole('menuitem', { name: 'Remove from library' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Delete permanently' }).click();
    await expect(dialog.getByRole('heading', { name: 'Delete permanently?' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Back' }).click();
    await expect(dialog.getByRole('heading', { name: 'Remove from library' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Delete permanently' }).click();
    await dialog.getByRole('button', { name: 'Delete permanently' }).click();
    await expect(page.getByText('Book deleted')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();
  });

  test('empty Data page links to the library', async ({ page, user }) => {
    void user;
    await page.goto('/settings/data');
    await expect(page.getByRole('heading', { name: 'No archived books' })).toBeVisible();
    await page.getByRole('button', { name: 'Go to library' }).click();
    await expect(page).toHaveURL(/\/library/);
  });

  test("archived and deleted state is per user (cannot touch another user's book)", async ({
    page,
    user,
    browser,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.dracula, 'READING');
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    const { createOnboardedUser, newUser } = await import('../support/users');
    const { send } = await import('../support/http');
    await createOnboardedUser(otherPage.request, newUser('intruder'));
    const res = await send(otherPage.request, 'POST', `/api/v1/library/${id}/archive`);
    expect([403, 404]).toContain(res.status());
    const del = await send(otherPage.request, 'DELETE', `/api/v1/library/${id}`);
    expect([403, 404]).toContain(del.status());
    await other.close();
    await page.goto('/library');
    await expect(page.getByRole('button', { name: 'More actions for Dracula' })).toBeVisible();
  });
});
