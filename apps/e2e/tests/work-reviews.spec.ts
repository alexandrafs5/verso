import { test, expect } from '../fixtures';
import {
  hideBook,
  publishReview,
  putReview,
  addBook,
  archiveBook,
  WORKS,
} from '../support/library-api';
import { setProfileVisibility } from '../support/profile-api';
import { otherReader, uniqueLabel } from '../support/readers';

/** Public reviews outlive a run, so every text carries a tag of its own. */
const RUN = uniqueLabel();
const workUrl = (w: { ref: string }) => `/works/${encodeURIComponent(w.ref)}`;
const reviewsApi = (w: { ref: string }) => `/api/v1/works/${encodeURIComponent(w.ref)}/reviews`;

test.describe('S3 reviews of a work (M8.6)', () => {
  test('shows the public review of another reader and links to their profile', async ({
    page,
    user,
    browser,
  }) => {
    void user;
    const reader = await otherReader(browser, 'rev');
    await publishReview(reader.request, WORKS.frankenstein, {
      body: `A public review of Frankenstein ${RUN}.`,
      rating: 90,
    });

    await page.goto(workUrl(WORKS.frankenstein));
    const section = page.getByRole('region', { name: 'Reviews' });
    const review = section.getByRole('article', { name: `Review by ${reader.user.name}` });
    await expect(review.getByText(`A public review of Frankenstein ${RUN}.`)).toBeVisible();
    await expect(review.locator('time')).toBeVisible();
    await expect(review.getByText(/Rating/)).toBeAttached();

    await review.getByRole('link', { name: reader.user.name }).click();
    await expect(page).toHaveURL(new RegExp(`/u/${reader.user.username}$`));
    await reader.close();
  });

  test('shows the empty state when nobody reviewed the work', async ({ page, user }) => {
    void user;
    await page.goto(workUrl(WORKS.pedro));
    const section = page.getByRole('region', { name: 'Reviews' });
    await expect(section.getByText('No reviews yet')).toBeVisible();
  });

  test('shows my own public review and leaves out my private one', async ({ page, user }) => {
    void user;
    await publishReview(page.request, WORKS.pride, { body: `My public take on Pride ${RUN}.` });
    const hiddenWork = await addBook(page.request, WORKS.dracula, 'READ');
    await putReview(page.request, hiddenWork, {
      body: `My private take on Dracula ${RUN}.`,
      visibility: 'PRIVATE',
      containsSpoilers: null,
    });

    await page.goto(workUrl(WORKS.pride));
    await expect(page.getByText(`My public take on Pride ${RUN}.`)).toBeVisible();
    await page.goto(workUrl(WORKS.dracula));
    await expect(page.getByRole('heading', { name: 'Reviews', exact: true })).toBeVisible();
    await expect(
      page.getByText('No reviews yet').or(page.getByRole('article').first()),
    ).toBeVisible();
    await expect(page.getByText(`My private take on Dracula ${RUN}.`)).toHaveCount(0);
  });

  test('keeps a spoiler review hidden until Show is pressed', async ({ page, user, browser }) => {
    void user;
    const reader = await otherReader(browser, 'spoil');
    await publishReview(reader.request, WORKS.emma, {
      body: `Emma was wrong about Harriet ${RUN}.`,
      spoilers: true,
    });

    await page.goto(workUrl(WORKS.emma));
    const review = page.getByRole('article', { name: `Review by ${reader.user.name}` });
    await expect(review.getByText('This review contains spoilers')).toBeVisible();
    await expect(review.getByText(`Emma was wrong about Harriet ${RUN}.`)).toHaveCount(0);
    await review.getByRole('button', { name: 'Show' }).click();
    await expect(review.getByText(`Emma was wrong about Harriet ${RUN}.`)).toBeVisible();
    await reader.close();
  });

  test('leaves out private profiles, hidden books and archived books, even for a follower', async ({
    page,
    user,
    browser,
  }) => {
    void user;
    const shown = await otherReader(browser, 'shown');
    const priv = await otherReader(browser, 'priv');
    const hider = await otherReader(browser, 'hider');
    const archiver = await otherReader(browser, 'arch');
    await publishReview(shown.request, WORKS.pride, { body: `Visible review ${RUN}.` });
    await publishReview(priv.request, WORKS.pride, { body: `Private profile review ${RUN}.` });
    const hidden = await publishReview(hider.request, WORKS.pride, {
      body: `Hidden book review ${RUN}.`,
    });
    const archived = await publishReview(archiver.request, WORKS.pride, {
      body: `Archived book review ${RUN}.`,
    });
    await setProfileVisibility(priv.request, 'PRIVATE');
    await hideBook(hider.request, hidden);
    await archiveBook(archiver.request, archived);

    await page.goto(workUrl(WORKS.pride));
    const section = page.getByRole('region', { name: 'Reviews' });
    await expect(section.getByText(`Visible review ${RUN}.`)).toBeVisible();
    for (const gone of [
      `Private profile review ${RUN}.`,
      `Hidden book review ${RUN}.`,
      `Archived book review ${RUN}.`,
    ]) {
      await expect(section.getByText(gone)).toHaveCount(0);
    }
    await Promise.all([shown, priv, hider, archiver].map((reader) => reader.close()));
  });

  test('a review drops out of the list when its author goes private', async ({
    page,
    user,
    browser,
  }) => {
    void user;
    const reader = await otherReader(browser, 'flip');
    await publishReview(reader.request, WORKS.dracula, { body: `Soon to be private ${RUN}.` });

    await page.goto(workUrl(WORKS.dracula));
    await expect(page.getByText(`Soon to be private ${RUN}.`)).toBeVisible();
    await setProfileVisibility(reader.request, 'PRIVATE');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Reviews', exact: true })).toBeVisible();
    await expect(page.getByText(`Soon to be private ${RUN}.`)).toHaveCount(0);
    await reader.close();
  });

  test('loads more reviews and keeps the rows already shown', async ({ page, user, browser }) => {
    void user;
    const readers = [];
    for (const label of ['pg1', 'pg2']) {
      const reader = await otherReader(browser, label);
      await publishReview(reader.request, WORKS.moby, { body: `Page review by ${label}.` });
      readers.push(reader);
    }
    // The page size is 10; ask for 1 so two reviews need a second page.
    await page.route(`**${reviewsApi(WORKS.moby)}*`, (route) => {
      const url = new URL(route.request().url());
      url.searchParams.set('limit', '1');
      return route.continue({ url: url.toString() });
    });

    await page.goto(workUrl(WORKS.moby));
    const section = page.getByRole('region', { name: 'Reviews' });
    await expect(section.getByRole('article')).toHaveCount(1);
    const first = await section.getByRole('article').first().innerText();
    await section.getByRole('button', { name: 'Load more' }).click();
    await expect(section.getByRole('article')).toHaveCount(2);
    expect(await section.getByRole('article').first().innerText()).toBe(first);
    await Promise.all(readers.map((reader) => reader.close()));
  });

  test('shows a load error with retry, and the rest of the page keeps working', async ({
    page,
    user,
    browser,
  }) => {
    void user;
    const reader = await otherReader(browser, 'err');
    await publishReview(reader.request, WORKS.emma, { body: `Back after the retry ${RUN}.` });
    let failing = true;
    await page.route(`**${reviewsApi(WORKS.emma)}*`, (route) =>
      failing
        ? route.fulfill({
            status: 500,
            contentType: 'application/problem+json',
            body: JSON.stringify({
              type: 'about:blank',
              title: 'Error',
              status: 500,
              code: 'INTERNAL',
            }),
          })
        : route.continue(),
    );

    await page.goto(workUrl(WORKS.emma));
    await expect(page.getByRole('heading', { level: 1, name: 'Emma' })).toBeVisible();
    await expect(page.getByText('We could not load the reviews')).toBeVisible();
    failing = false;
    await page
      .getByRole('region', { name: 'Reviews' })
      .getByRole('button', { name: 'Try again' })
      .click();
    await expect(page.getByText(`Back after the retry ${RUN}.`)).toBeVisible();
    await reader.close();
  });

  test('refuses a visitor without a session', async ({ browser }) => {
    const context = await browser.newContext();
    const res = await context.request.get(reviewsApi(WORKS.pride));
    expect(res.status()).toBe(401);
    await context.close();
  });

  test('a work nobody saved gets an empty page', async ({ page, user }) => {
    void user;
    const res = await page.request.get(reviewsApi({ ref: 'ol:OL9999999W' }));
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ items: [], nextCursor: null });
  });
});

test.describe('S3 reviews of a work, in Spanish', () => {
  test.use({ locale: 'es-ES' });

  test('shows the section, the spoiler gate and the empty state in Spanish', async ({
    page,
    user,
    browser,
  }) => {
    void user;
    const reader = await otherReader(browser, 'es');
    await publishReview(reader.request, WORKS.pride, {
      body: `Un final inesperado ${RUN}.`,
      spoilers: true,
    });

    await page.goto(workUrl(WORKS.pride));
    const review = page.getByRole('article', { name: `Reseña de ${reader.user.name}` });
    await expect(review.getByText('Esta reseña contiene spoilers')).toBeVisible();
    await review.getByRole('button', { name: 'Mostrar' }).click();
    await expect(review.getByText(`Un final inesperado ${RUN}.`)).toBeVisible();

    await page.goto(workUrl(WORKS.pedro));
    await expect(
      page.getByRole('region', { name: 'Reseñas' }).getByText('Aún no hay reseñas'),
    ).toBeVisible();
    await reader.close();
  });
});
