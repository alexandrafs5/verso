import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, mockApi, renderWithProviders } from '../onboarding/test-utils';
import { WorkPage } from '../works/WorkPage';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));

const t = messages.en.removeBook;
const USER_BOOK = '0190f0f0-1234-7abc-8def-0123456789ab';

const edition = (ref: string, publisher: string, original: boolean) => ({
  ref,
  title: 'Pedro Páramo',
  isbn10: null,
  isbn13: null,
  publisher,
  publishYear: 1955,
  language: 'es',
  pageCount: 128,
  format: 'PAPERBACK',
  coverUrl: null,
  isOriginalLanguage: original,
  description: null,
});

/** The page of a work whose saved edition is not the default one. */
function open(saved = true) {
  const store = { saved };
  mockApi({
    'GET /api/v1/works/ol%3AOL1W': () =>
      json({
        ref: 'ol:OL1W',
        title: 'Pedro Páramo',
        subtitle: null,
        description: null,
        firstPublishYear: 1955,
        coverUrl: null,
        authors: [],
        genres: [],
        series: null,
        source: 'OPEN_LIBRARY',
        descriptionSource: null,
        libraryStatus: store.saved
          ? { userBookId: USER_BOOK, status: 'READ', readCount: 1, editionRef: 'ol:OL2M' }
          : null,
      }),
    'GET /api/v1/works/ol%3AOL1W/editions': () =>
      json([edition('ol:OL1M', 'Default', true), edition('ol:OL2M', 'Saved', false)]),
    [`DELETE /api/v1/library/${USER_BOOK}`]: () => {
      store.saved = false;
      return new Response(null, { status: 204 });
    },
  });
  renderWithProviders(<WorkPage workRef="ol:OL1W" />);
}

const removeButton = () => screen.findByRole('button', { name: t.title });
const press = (name: string) =>
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));

// jsdom lacks what Radix calls.
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => {};

afterEach(() => vi.unstubAllGlobals());

describe('work page: remove from library', () => {
  it('has no button for a book that is not saved', async () => {
    open(false);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('button', { name: t.title })).not.toBeInTheDocument();
  });

  it('returns the focus to the button on cancel', async () => {
    open();
    await userEvent.click(await removeButton());

    await press(t.cancel);

    await waitFor(async () => expect(await removeButton()).toHaveFocus());
  });

  it('turns into the add control, keeps the edition and focuses the add button', async () => {
    open();
    await screen.findByText(/Saved/);
    await userEvent.click(await removeButton());
    await press(t.delete);

    await press(t.delete);

    const add = await screen.findByRole('button', {
      name: messages.en.library.wantToReadFor.replace('{title}', 'Pedro Páramo'),
    });
    await waitFor(() => expect(add).toHaveFocus());
    expect(screen.queryByRole('button', { name: t.title })).not.toBeInTheDocument();
    expect(screen.getByText(/Saved/)).toBeVisible();
  });
});
