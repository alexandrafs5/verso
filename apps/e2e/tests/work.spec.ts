import { test, expect } from '../fixtures';
import { addBook, WORKS } from '../support/library-api';

const workUrl = (w: { ref: string }) => `/works/${encodeURIComponent(w.ref)}`;

test.describe('work page (S3)', () => {
  test('shows title, author, first publication year, genres and synopsis', async ({
    page,
    user,
  }) => {
    void user;
    await page.goto(workUrl(WORKS.pride));
    await expect(
      page.getByRole('heading', { level: 1, name: 'Pride and Prejudice' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Jane Austen', exact: true })).toBeVisible();
    await expect(page.getByText('First published 1813')).toBeVisible();
    await expect(page.getByText(/Synthetic description/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Romance' })).toBeVisible();
  });

  test('a genre chip links to the genre-filtered search', async ({ page, user }) => {
    void user;
    await page.goto(workUrl(WORKS.dracula));
    await page.getByRole('link', { name: 'Horror' }).click();
    await expect(page).toHaveURL(/\/search\?genre=Horror/);
  });

  test('the author link opens the author page', async ({ page, user }) => {
    void user;
    await page.goto(workUrl(WORKS.frankenstein));
    await page.getByRole('link', { name: 'Mary Shelley' }).click();
    await expect(page).toHaveURL(/\/authors\//);
    await expect(page.getByRole('heading', { level: 1, name: 'Mary Shelley' })).toBeVisible();
  });

  test('an unknown work shows the not-found state', async ({ page, user }) => {
    void user;
    await page.goto('/works/ol%3AOL1W');
    await expect(page.getByRole('heading', { name: 'Book not found' })).toBeVisible();
    await page.getByRole('button', { name: 'Search for a book' }).click();
    await expect(page).toHaveURL(/\/search/);
  });

  test('a malformed ref shows the not-found state, not a crash', async ({ page, user }) => {
    void user;
    await page.goto('/works/not-a-ref');
    await expect(page.getByRole('heading', { name: 'Book not found' })).toBeVisible();
  });

  test('add to library, change status and the control follows', async ({ page, user }) => {
    void user;
    await page.goto(workUrl(WORKS.moby));
    await page.getByRole('button', { name: 'Want to read: Moby-Dick' }).click();
    await expect(page.getByText('Book added to Want to read')).toBeVisible();

    const status = page.getByRole('button', { name: 'Want to read', exact: true });
    await status.click();
    await page.getByRole('menuitemradio', { name: 'Reading' }).click();
    await expect(page.getByText('Status changed to Reading')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reading', exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Reading', exact: true }).click();
    await page.getByRole('menuitemradio', { name: 'Read', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Read', exact: true })).toBeVisible();

    // The status survives a reload (it comes from the server).
    await page.reload();
    await expect(page.getByRole('button', { name: 'Read', exact: true })).toBeVisible();
  });

  test('the chevron adds directly with a chosen status', async ({ page, user }) => {
    void user;
    await page.goto(workUrl(WORKS.dracula));
    await page.getByRole('button', { name: 'Choose a status for Dracula' }).click();
    await page.getByRole('menuitem', { name: 'Reading' }).click();
    await expect(page.getByText('Book added to Reading')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reading', exact: true })).toBeVisible();
  });

  test('finishing twice shows the re-read count', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.frankenstein, 'READ');
    await page.goto(workUrl(WORKS.frankenstein));
    // A second finished reading is created through the reread + finish lifecycle.
    const library = await (await page.request.get('/api/v1/library')).json();
    const id = library.items[0].userBookId as string;
    const origin = { origin: 'http://localhost:3100' };
    await page.request.post(`/api/v1/library/${id}/reread`, { headers: origin });
    await page.request.post(`/api/v1/library/${id}/finish`, { headers: origin, data: {} });
    await page.reload();
    await expect(page.getByText('×2')).toBeVisible();
  });
});

test.describe('Wikipedia data (S3, S8)', () => {
  const url = `/works/${encodeURIComponent(WORKS.dracula.ref)}`;

  test('shows the summary with its link and the Wikidata year, also on the book', async ({
    page,
    user,
  }) => {
    void user;
    await page.goto(url);
    await expect(page.getByText('A Gothic novel about a vampire')).toBeVisible();
    await expect(page.getByText('First published 1896')).toBeVisible();
    await expect(page.getByRole('link', { name: 'From Wikipedia' })).toHaveAttribute(
      'href',
      'https://en.wikipedia.org/wiki/Dracula',
    );

    const id = await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto(`/library/${id}`);
    await expect(page.getByText('A Gothic novel about a vampire')).toBeVisible();
    await expect(page.getByRole('link', { name: 'From Wikipedia' })).toBeVisible();
  });

  test('a book without a match shows the Open Library text and no source', async ({
    page,
    user,
  }) => {
    void user;
    await page.goto(`/works/${encodeURIComponent(WORKS.pride.ref)}`);
    await expect(page.getByText(/Synthetic description/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'From Wikipedia' })).toHaveCount(0);
  });

  test.describe('in Spanish', () => {
    test.use({ locale: 'es-ES' });

    test('shows the Spanish summary', async ({ page, user }) => {
      void user;
      await page.goto(url);
      await expect(page.getByText('Novela gótica sobre un vampiro')).toBeVisible();
      await expect(page.getByRole('link', { name: 'De Wikipedia' })).toBeVisible();
    });
  });
});

test.describe('author page: Wikimedia data (S5)', () => {
  const url = '/authors/ol%3AOL9000007A';
  // A one pixel image in place of Wikimedia Commons: tests never reach the network.
  const PIXEL = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );

  test.beforeEach(async ({ page }) => {
    await page.route('https://commons.wikimedia.org/**', (route) =>
      route.fulfill({ contentType: 'image/png', body: PIXEL }),
    );
  });

  test('shows photo, years and biography with their sources and no CSP error', async ({
    page,
    user,
  }) => {
    void user;
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.text().includes('Content Security Policy')) errors.push(message.text());
    });
    await page.goto(url);
    await expect(page.getByText(/^1901–1975 · /)).toBeVisible();
    await expect(page.getByText('Nora Quill kept a lighthouse')).toBeVisible();
    const photo = page.getByRole('img', { name: 'Photo of Nora Quill' });
    await expect(photo).toHaveJSProperty('naturalWidth', 1);
    await expect(page.getByRole('link', { name: 'Wikimedia Commons' })).toHaveAttribute(
      'href',
      'https://commons.wikimedia.org/wiki/File:Nora_Quill.jpg',
    );
    await expect(page.getByRole('link', { name: 'From Wikipedia' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('a broken photo falls back to the initials', async ({ page, user }) => {
    void user;
    await page.unroute('https://commons.wikimedia.org/**');
    await page.route('https://commons.wikimedia.org/**', (route) => route.abort());
    await page.goto(url);
    await expect(page.getByRole('img', { name: 'Photo of Nora Quill' })).toHaveText('NQ');
    await expect(page.getByRole('link', { name: 'Wikimedia Commons' })).toHaveCount(0);
  });

  test.describe('in Spanish', () => {
    test.use({ locale: 'es-ES' });

    test('shows the Spanish biography', async ({ page, user }) => {
      void user;
      await page.goto(url);
      await expect(page.getByText('Nora Quill cuidó un faro')).toBeVisible();
    });
  });
});

test.describe('author page: collections (S5)', () => {
  const url = '/authors/ol%3AOL9000007A';

  test('folds collections behind Show more and hides non-books', async ({ page, user }) => {
    void user;
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1, name: 'Nora Quill' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Box Set|Coloring Book/ })).toHaveCount(0);
    const more = page.getByRole('button', { name: 'Show more (1)' });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await more.click();
    await expect(page.getByRole('link', { name: /Box Set/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /Coloring Book/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Show fewer' }).click();
    await expect(page.getByRole('link', { name: /Box Set/ })).toHaveCount(0);
  });

  test.describe('in Spanish', () => {
    test.use({ locale: 'es-ES' });

    test('the button is translated', async ({ page, user }) => {
      void user;
      await page.goto(url);
      await expect(page.getByRole('button', { name: 'Mostrar más (1)' })).toBeVisible();
    });
  });
});

test.describe('edition selector (S4)', () => {
  test('lists editions, filters by language and shows the saved one as selected', async ({
    page,
    user,
  }) => {
    void user;
    await addBook(page.request, WORKS.pedro, 'READING');
    await page.goto(workUrl(WORKS.pedro));
    await expect(page.getByText(/^Edition:/)).toBeVisible();
    await page.getByRole('button', { name: 'Change' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose an edition' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('The edition you pick is saved to your library.')).toBeVisible();
    await expect(dialog.getByText('Selected')).toBeVisible();

    const group = dialog.getByRole('group', { name: 'Filter by language' });
    await expect(group.getByRole('button', { name: 'All' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const total = await dialog
      .getByRole('button', { name: /ISBN|Paperback|Hardcover|Ebook|Other format/ })
      .count();
    await group.getByRole('button').nth(1).click();
    await expect(group.getByRole('button', { name: 'All' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    const filtered = await dialog
      .getByRole('button', { name: /ISBN|Paperback|Hardcover|Ebook|Other format/ })
      .count();
    expect(filtered).toBeLessThanOrEqual(total);

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });

  test('with many editions the list scrolls and Confirm stays in view', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.middlemarch, 'READING');
    await page.goto(workUrl(WORKS.middlemarch));
    await page.getByRole('button', { name: 'Change' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose an edition' });
    await expect(dialog.getByRole('listitem')).toHaveCount(30);

    // Cancel and Confirm are in view without scrolling the dialog or the page.
    await expect(dialog.getByRole('button', { name: 'Confirm' })).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeInViewport({ ratio: 1 });
    const box = await dialog.boundingBox();
    expect(box && box.y >= 0 && box.y + box.height <= (page.viewportSize()?.height ?? 0)).toBe(
      true,
    );

    // The list scrolls inside the dialog and the footer stays put.
    const scroll = dialog.getByTestId('edition-scroll');
    const overflows = await scroll.evaluate((el) => el.scrollHeight > el.clientHeight);
    expect(overflows).toBe(true);
    const last = dialog.getByRole('listitem').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    await expect(dialog.getByRole('button', { name: 'Confirm' })).toBeInViewport({ ratio: 1 });
  });

  test('picking another edition saves it to the library and updates the edition line', async ({
    page,
    user,
  }) => {
    void user;
    await addBook(page.request, WORKS.frankenstein, 'READING');
    await page.goto(workUrl(WORKS.frankenstein));
    await expect(page.getByText(/Edition:.*280 pages/)).toBeVisible();
    await page.getByRole('button', { name: 'Change' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose an edition' });
    await dialog.getByRole('button', { name: /166 pages/ }).click();
    await dialog.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByText('Edition saved')).toBeVisible();
    await expect(page.getByText(/Edition:.*166 pages/)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/Edition:.*166 pages/)).toBeVisible();
  });

  test('a book not in the library can still browse editions without saving', async ({
    page,
    user,
  }) => {
    void user;
    await page.goto(workUrl(WORKS.frankenstein));
    await page.getByRole('button', { name: 'Change' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose an edition' });
    await expect(dialog.getByText('Pick the edition you want to see for this book.')).toBeVisible();
    await dialog.getByRole('button', { name: /166 pages/ }).click();
    await dialog.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByText(/Edition:.*166 pages/)).toBeVisible();
    const library = await (await page.request.get('/api/v1/library')).json();
    expect(library.items).toHaveLength(0);
  });

  test('a book whose edition has no page count says nothing about pages', async ({
    page,
    user,
  }) => {
    void user;
    await page.goto(workUrl(WORKS.pride));
    await page.getByRole('button', { name: 'Change' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose an edition' });
    await expect(dialog.getByRole('button', { name: /480 pages/ })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Ebook/ })).toBeVisible();
  });
});

test.describe('add from the work page: archived and removal', () => {
  test('a saved book shows Remove from library, and archiving it returns the control to Add', async ({
    page,
    user,
  }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto(workUrl(WORKS.dracula));
    await page.getByRole('button', { name: 'Remove from library' }).click();
    const dialog = page.getByRole('dialog', { name: 'Remove from library' });
    await dialog.getByRole('button', { name: 'Archive' }).click();
    await expect(page.getByText('Book archived')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Want to read: Dracula' })).toBeVisible();
  });

  test('adding an archived book offers to restore it', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.dracula, 'READING');
    await page.request.post(`/api/v1/library/${id}/archive`, {
      headers: { origin: 'http://localhost:3100' },
    });
    await page.goto(workUrl(WORKS.dracula));
    await page.getByRole('button', { name: 'Want to read: Dracula' }).click();
    const dialog = page.getByRole('dialog', { name: 'You archived this book' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Restore' }).click();
    await expect(page.getByText('Book restored')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reading', exact: true })).toBeVisible();
  });
});

test.describe('Wikidata series (S3, S6)', () => {
  const work = `/works/${encodeURIComponent('ol:OL9000006W')}`;

  test('a work says its number and the series lists its books in order', async ({ page, user }) => {
    void user;
    await page.goto(work);
    await page.getByRole('link', { name: 'Book 2 of Lantern Cycle' }).click();
    await expect(page).toHaveURL(/\/series\/wd(%3A|:)Q900001/);
    await expect(page.getByRole('heading', { level: 1, name: 'Lantern Cycle' })).toBeVisible();
    const books = page.getByRole('region', { name: 'Books in this series' }).getByRole('listitem');
    await expect(books).toHaveCount(2);
    await expect(books.nth(0).getByText('1', { exact: true })).toBeVisible();
    await expect(books.nth(0)).toContainText('The Lighthouse Keeper');
    await expect(books.nth(1).getByText('2', { exact: true })).toBeVisible();
    await expect(books.nth(1)).toContainText('Middlemarch');
  });

  test('an unknown Wikidata series shows the not-found state', async ({ page, user }) => {
    void user;
    await page.goto('/series/wd%3AQ1');
    await expect(page.getByRole('heading', { name: 'Series not found' })).toBeVisible();
  });

  test.describe('in Spanish', () => {
    test.use({ locale: 'es-ES' });

    test('the series line is translated', async ({ page, user }) => {
      void user;
      await page.goto(work);
      await expect(page.getByRole('link', { name: 'Libro 2 de Lantern Cycle' })).toBeVisible();
    });
  });
});
