import { test, expect } from '../fixtures';
import { createManualBook } from '../support/library-api';
import { otherReader } from '../support/readers';

const PNG = {
  name: 'cover.png',
  mimeType: 'image/png',
  // 1x1 transparent PNG
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  ),
};

/** An ISBN-13 with a valid checksum that no other test uses. */
function uniqueIsbn(): string {
  const body = `97800${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(body[i]) * (i % 2 === 0 ? 1 : 3);
  return `${body}${(10 - (sum % 10)) % 10}`;
}

test.describe('manual book (S14)', () => {
  test('the "Add it manually" link on an empty search reaches the form', async ({ page, user }) => {
    void user;
    await page.goto('/search?q=qqqzzz');
    await page.getByRole('link', { name: 'Add it manually' }).click();
    await expect(page).toHaveURL(/\/books\/new$/);
    await expect(page.getByRole('heading', { name: 'Add a book manually' })).toBeVisible();
  });

  test('the form is reachable from the search page before any search', async ({ page, user }) => {
    void user;
    await page.goto('/search');
    await page.getByRole('link', { name: 'Add it manually' }).click();
    await expect(page).toHaveURL(/\/books\/new$/);
    await expect(page.getByRole('heading', { name: 'Add a book manually' })).toBeVisible();
  });

  test('the Library header has an Add manually button, also when the library is empty', async ({
    page,
    user,
  }) => {
    void user;
    await page.goto('/library');
    await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();
    await page.getByRole('link', { name: 'Add manually' }).click();
    await expect(page).toHaveURL(/\/books\/new$/);
    await expect(page.getByRole('heading', { name: 'Add a book manually' })).toBeVisible();
  });

  test('an empty form shows field errors and saves nothing', async ({ page, user }) => {
    void user;
    await page.goto('/books/new');
    await expect(
      page.getByText('Without a page count, progress for this book will be in percentage only.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Save book' }).click();
    await expect(page.getByText('Enter a title.')).toBeVisible();
    await expect(page.getByText('Add at least one author.')).toBeVisible();
    await expect(page).toHaveURL(/\/books\/new$/);
  });

  test('the preview shows a generated cover that follows the title', async ({ page, user }) => {
    void user;
    await page.goto('/books/new');
    await page.getByRole('textbox', { name: 'Title' }).fill('Preview Title');
    await expect(
      page.getByRole('img', { name: 'Generated cover for Preview Title' }),
    ).toBeVisible();
  });

  test('creates a private book, then adds it to the library with a status', async ({
    page,
    user,
  }) => {
    void user;
    await page.goto('/books/new');
    await page.getByRole('textbox', { name: 'Title' }).fill('The Lost Manuscript');
    await page.getByRole('textbox', { name: 'Author 1' }).fill('Ana Ruiz');
    await page.getByRole('button', { name: 'Add author' }).click();
    await page.getByRole('textbox', { name: 'Author 2' }).fill('Luis Soto');
    await page.getByRole('textbox', { name: 'Page count' }).fill('320');
    await page.getByRole('textbox', { name: 'Year' }).fill('1999');
    await page.getByRole('textbox', { name: 'Publisher' }).fill('Small Press');
    await page.getByRole('combobox', { name: 'Language' }).selectOption('es');
    await page.getByRole('textbox', { name: 'Synopsis' }).fill('A manuscript nobody cataloged.');
    await page.getByRole('button', { name: 'Fantasy' }).click();
    await page.getByRole('textbox', { name: 'Series', exact: true }).fill('The Hidden Saga');
    await page.getByRole('textbox', { name: 'Number in series' }).fill('2');
    await page.getByRole('button', { name: 'Save book' }).click();

    await expect(page.getByRole('heading', { name: 'Book saved' })).toBeVisible();
    await expect(page.getByText('Only you can see this book.')).toBeVisible();
    await expect(page.getByText('Ana Ruiz, Luis Soto')).toBeVisible();

    await page.getByRole('button', { name: /^Choose a status for The Lost Manuscript/ }).click();
    await page.getByRole('menuitem', { name: 'Reading' }).click();
    await expect(page.getByText('Book added to Reading')).toBeVisible();

    await page.getByRole('link', { name: 'Go to book' }).click();
    await expect(page.getByRole('heading', { name: 'The Lost Manuscript' })).toBeVisible();
    await expect(page.getByText('The Hidden Saga')).toBeVisible();

    await page.goto('/library');
    await expect(page.getByText('The Lost Manuscript').first()).toBeVisible();
  });

  test('"Add another book" starts an empty form', async ({ page, user }) => {
    void user;
    await page.goto('/books/new');
    await page.getByRole('textbox', { name: 'Title' }).fill('First One');
    await page.getByRole('textbox', { name: 'Author 1' }).fill('Someone');
    await page.getByRole('button', { name: 'Save book' }).click();
    await page.getByRole('button', { name: 'Add another book' }).click();
    await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('');
  });

  test('a taken ISBN is reported on the field with a link to search for it', async ({
    page,
    user,
  }) => {
    void user;
    const isbn = uniqueIsbn();
    await createManualBook(page.request, { title: 'ISBN Owner', isbn });
    await page.goto('/books/new');
    await page.getByRole('textbox', { name: 'Title' }).fill('ISBN Clash');
    await page.getByRole('textbox', { name: 'Author 1' }).fill('Someone');
    await page.getByRole('textbox', { name: 'ISBN' }).fill(isbn);
    await page.getByRole('button', { name: 'Save book' }).click();

    await expect(page.getByText('A book with this ISBN already exists.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Search for this ISBN' })).toHaveAttribute(
      'href',
      `/search?q=${isbn}`,
    );
    await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('ISBN Clash');
  });

  test('an invalid ISBN is reported by the API on the field', async ({ page, user }) => {
    void user;
    await page.goto('/books/new');
    await page.getByRole('textbox', { name: 'Title' }).fill('Bad ISBN');
    await page.getByRole('textbox', { name: 'Author 1' }).fill('Someone');
    await page.getByRole('textbox', { name: 'ISBN' }).fill('9780306406158');
    await page.getByRole('button', { name: 'Save book' }).click();
    await expect(page.getByText('This is not a valid ISBN.')).toBeVisible();
  });

  test('a cover of the wrong type is refused before any upload', async ({ page, user }) => {
    void user;
    await page.goto('/books/new');
    let uploads = 0;
    await page.route('**/books/manual/cover-upload-url', (route) => {
      uploads++;
      return route.continue();
    });
    await page.getByLabel('Cover', { exact: true }).setInputFiles({
      name: 'cover.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from('GIF89a'),
    });
    await expect(page.getByText('The cover must be a JPEG, PNG or WebP image.')).toBeVisible();
    expect(uploads).toBe(0);
  });

  test('a cover that cannot be uploaded can be skipped', async ({ page, user }) => {
    void user;
    // The e2e API has no storage configured, so the upload url answers 503 STORAGE_UNAVAILABLE.
    await page.goto('/books/new');
    await page.getByRole('textbox', { name: 'Title' }).fill('No Storage Book');
    await page.getByRole('textbox', { name: 'Author 1' }).fill('Someone');
    await page.getByLabel('Cover', { exact: true }).setInputFiles(PNG);
    await page.getByRole('button', { name: 'Save book' }).click();

    await expect(
      page.getByText('The cover could not be uploaded. Try again, or save the book without it.'),
    ).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('No Storage Book');
    await page.getByRole('button', { name: 'Continue without cover' }).click();
    await expect(page.getByRole('heading', { name: 'Book saved' })).toBeVisible();
  });

  test('a failed save keeps the form and can be retried', async ({ page, user }) => {
    void user;
    await page.goto('/books/new');
    await page.getByRole('textbox', { name: 'Title' }).fill('Flaky Book');
    await page.getByRole('textbox', { name: 'Author 1' }).fill('Someone');
    let fail = true;
    await page.route('**/api/v1/books/manual', (route) => {
      if (route.request().method() === 'POST' && fail) {
        fail = false;
        return route.fulfill({
          status: 500,
          contentType: 'application/problem+json',
          body: JSON.stringify({
            type: 'about:blank',
            title: 'Error',
            status: 500,
            code: 'INTERNAL_ERROR',
          }),
        });
      }
      return route.continue();
    });
    await page.getByRole('button', { name: 'Save book' }).click();
    await expect(page.getByText(/could not be saved/)).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Flaky Book');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'Book saved' })).toBeVisible();
  });

  test('only the creator can open or add the book', async ({ page, user, browser }) => {
    void user;
    const { workRef } = await createManualBook(page.request, { title: 'Private Eyes Only' });
    const other = await otherReader(browser, 'mb_other');

    const own = await page.request.get(`/api/v1/works/${workRef}`);
    expect(own.status()).toBe(200);
    const theirs = await other.request.get(`/api/v1/works/${workRef}`);
    expect(theirs.status()).toBe(404);

    await other.close();
  });

  test('another reader sees "Book not found" on the work page', async ({ page, user, browser }) => {
    void user;
    const { workRef } = await createManualBook(page.request, { title: 'Hidden From Others' });
    const context = await browser.newContext();
    const otherPage = await context.newPage();
    const { createOnboardedUser, newUser } = await import('../support/users');
    await createOnboardedUser(otherPage.request, newUser('mb_view'));
    await otherPage.goto(`/works/${workRef}`);
    await expect(otherPage.getByRole('heading', { name: 'Book not found' })).toBeVisible();
    await context.close();
  });

  test('a visitor without a session is sent to sign in', async ({ page }) => {
    await page.goto('/books/new');
    await expect(page).toHaveURL(/\/sign-in/);
  });
});

test.describe('manual book (Spanish)', () => {
  test.use({ locale: 'es-ES' });

  test('the language names start with a capital letter', async ({ page, user }) => {
    void user;
    await page.goto('/books/new');
    await expect(page.getByLabel('Idioma')).toBeVisible();
    const options = await page.locator('#manual-language option').allTextContents();
    expect(options).toContain('Inglés');
    expect(options).toContain('Español');
    expect(options.filter((name) => name !== name.charAt(0).toUpperCase() + name.slice(1))).toEqual(
      [],
    );
  });

  test('the form, errors and success card are translated', async ({ page, user }) => {
    void user;
    await page.goto('/books/new');
    await expect(page.getByRole('heading', { name: 'Añadir un libro a mano' })).toBeVisible();
    await page.getByRole('button', { name: 'Guardar libro' }).click();
    await expect(page.getByText('Escribe un título.')).toBeVisible();
    await expect(page.getByText('Añade al menos un autor.')).toBeVisible();

    await page.getByRole('textbox', { name: 'Título' }).fill('Un libro manual');
    await page.getByRole('textbox', { name: 'Autor 1' }).fill('Ana');
    await page.getByRole('button', { name: 'Guardar libro' }).click();
    await expect(page.getByRole('heading', { name: 'Libro guardado' })).toBeVisible();
    await expect(page.getByText('Solo tú puedes ver este libro.')).toBeVisible();
  });
});
