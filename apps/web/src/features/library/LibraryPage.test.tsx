import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { LibraryItem, LibraryResponse } from '@verso/shared';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { baseMe, json, mockApi, problem, renderWithProviders } from '../onboarding/test-utils';
import { LibraryPage } from './LibraryPage';

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), search: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, back: nav.back }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const t = messages.en.libraryPage;
const id = (n: number) => `0190f0f0-1234-7abc-8def-${String(n).padStart(12, '0')}`;

const book = (n: number, change: Partial<LibraryItem> = {}): LibraryItem => ({
  userBookId: id(n),
  status: 'WANT_TO_READ',
  readCount: 0,
  editionRef: 'ol:OL1M',
  workRef: id(100 + n),
  title: `Book ${n}`,
  authors: ['Juan Rulfo'],
  coverUrl: null,
  rating: null,
  hiddenFromProfile: false,
  addedAt: '2026-03-04T05:06:07.000Z',
  finishedOn: null,
  progress: null,
  tags: [],
  ...change,
});

const library = (change: Partial<LibraryResponse> = {}): LibraryResponse => {
  const items = change.items ?? [book(1), book(2)];
  return {
    items,
    nextCursor: null,
    counts: { ALL: 5, READING: 1, READ: 2, WANT_TO_READ: 2, ABANDONED: 0 },
    total: 5,
    tags: [],
    ...change,
  };
};

type Reply = (url: string) => Response;

function open(reply: Reply | LibraryResponse = library(), search = '') {
  nav.search = search;
  const fetchMock = mockApi({
    'GET /api/v1/library': (_init, url) => (typeof reply === 'function' ? reply(url) : json(reply)),
    'GET /api/v1/me': () => json(baseMe),
  });
  renderWithProviders(<LibraryPage />);
  const requests = () =>
    fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.includes('/library'));
  return { fetchMock, requests };
}

// jsdom lacks what the Radix select calls.
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => {};

beforeEach(() => {
  nav.push.mockReset();
  nav.replace.mockReset();
  window.localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('LibraryPage', () => {
  it('shows the total, the tabs with counts and a link per book', async () => {
    open();

    expect(await screen.findByRole('heading', { level: 1, name: t.title })).toBeVisible();
    expect(screen.getByText('5 books')).toBeVisible();
    const tabs = screen.getAllByRole('tab').map((tab) => tab.textContent);
    expect(tabs).toEqual(['Reading1', 'Read2', 'Want to read2', 'Abandoned0', 'All5']);
    expect(screen.getByRole('tab', { name: /All/ })).toHaveAttribute('aria-selected', 'true');
    const list = screen.getByRole('list', { name: t.booksLabel });
    const links = within(list).getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('href', `/library/${id(1)}`);
    expect(links[0]).toHaveAccessibleName(/Cover of Book 1, by Juan Rulfo/);
    expect(screen.getByRole('link', { name: t.addBook })).toHaveAttribute('href', '/search');
  });

  it('offers to go back, to Home when the page was opened directly', async () => {
    open();
    await screen.findByRole('list', { name: t.booksLabel });

    await userEvent.click(screen.getByRole('button', { name: messages.en.common.back }));

    // The test window has no history behind it.
    expect(nav.push).toHaveBeenCalledWith('/home');
  });

  it('shows a skeleton with the back button while the library loads', () => {
    mockApi({
      'GET /api/v1/library': () => new Promise<Response>(() => {}),
      'GET /api/v1/me': () => json(baseMe),
    });
    renderWithProviders(<LibraryPage />);

    expect(screen.getByRole('status')).toHaveTextContent(t.loading);
    expect(screen.getByRole('button', { name: messages.en.common.back })).toBeVisible();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  /** Renders again with another URL, as the router would. */
  function openThen(search: string, second: () => Response | Promise<Response>) {
    const tags = [{ id: id(7), name: 'Favorites', color: 'WINE' as const }];
    nav.search = '';
    mockApi({
      'GET /api/v1/library': (_init, url) =>
        url.includes('?') ? second() : json(library({ tags })),
      'GET /api/v1/me': () => json(baseMe),
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const ui = () => (
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <QueryClientProvider client={client}>
          <LibraryPage />
        </QueryClientProvider>
      </NextIntlClientProvider>
    );
    const view = render(ui());
    return async () => {
      await screen.findByRole('list', { name: t.booksLabel });
      nav.search = search;
      view.rerender(ui());
    };
  }

  it('keeps the header and tabs while another tab loads', async () => {
    const change = openThen('status=READ', () => new Promise<Response>(() => {}));

    await change();

    expect(screen.getByText('5 books')).toBeVisible();
    expect(screen.getAllByRole('tab')).toHaveLength(5);
    expect(screen.queryByRole('list', { name: t.booksLabel })).not.toBeInTheDocument();
  });

  it('keeps the total, counts and tags when a change fails', async () => {
    const change = openThen(`tags=${id(7)}`, () => problem(500, 'INTERNAL_ERROR'));

    await change();

    expect(await screen.findByRole('alert')).toHaveTextContent(t.errorHeading);
    expect(screen.getByText('5 books')).toBeVisible();
    expect(screen.getByRole('tab', { name: /^All5/ })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Favorites' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('disables the quick menu of a card while its change is pending', async () => {
    mockApi({
      'GET /api/v1/library': () => json(library()),
      'GET /api/v1/me': () => json(baseMe),
      [`PATCH /api/v1/library/${id(1)}`]: () => new Promise<Response>(() => {}),
    });
    renderWithProviders(<LibraryPage />);

    await pick('Book 1', 'Read');

    const more = screen.getByRole('button', { name: 'More actions for Book 1' });
    await waitFor(() => expect(more).toBeDisabled());
    expect(more).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'More actions for Book 2' })).toBeEnabled();
  });

  it('requests the tab and sort of the URL', async () => {
    const { requests } = open(library(), 'status=READ&sort=title');
    await screen.findByRole('list', { name: t.booksLabel });

    expect(requests()).toEqual(['/api/v1/library?status=READ&sort=title']);
    expect(screen.getByRole('tab', { name: /^Read2/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('writes a tab change to the URL and keeps the sort', async () => {
    open(library(), 'sort=title');
    await screen.findByRole('list', { name: t.booksLabel });

    await userEvent.click(screen.getByRole('tab', { name: /Abandoned/ }));

    expect(nav.replace).toHaveBeenCalledWith('/library?status=ABANDONED&sort=title', {
      scroll: false,
    });
  });

  it('shows the whole-library empty state', async () => {
    const counts = { ALL: 0, READING: 0, READ: 0, WANT_TO_READ: 0, ABANDONED: 0 };
    open(library({ items: [], counts, total: 0 }));

    expect(await screen.findByRole('heading', { name: t.emptyHeading })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: t.addBook }));
    expect(nav.push).toHaveBeenCalledWith('/search');
  });

  it('shows the empty state of one tab', async () => {
    open(library({ items: [] }), 'status=ABANDONED');

    expect(await screen.findByRole('heading', { name: 'No books in Abandoned' })).toBeVisible();
  });

  it('offers to clear the tags when they match nothing', async () => {
    open(library({ items: [] }), `status=READ&tags=${id(7)}`);

    await userEvent.click(await screen.findByRole('button', { name: t.clearTags }));

    expect(nav.replace).toHaveBeenCalledWith('/library?status=READ', { scroll: false });
  });

  it.each([
    ['with books', library()],
    ['with an empty library', library({ items: [], total: 0 })],
  ])('shows only the manage link to a user without tags, %s', async (_, reply) => {
    open(reply);

    expect(await screen.findByRole('link', { name: t.manageTags })).toHaveAttribute(
      'href',
      '/settings/tags',
    );
    expect(screen.queryByRole('group', { name: t.tagsLabel })).not.toBeInTheDocument();
  });

  it('adds and removes tags in the URL', async () => {
    const tags = [
      { id: id(7), name: 'Favorites', color: 'WINE' as const },
      { id: id(8), name: 'Loaned', color: 'NAVY' as const },
    ];
    open(library({ tags }), `tags=${id(7)}`);

    const favorites = await screen.findByRole('button', { name: 'Favorites' });
    expect(favorites).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Loaned' }));
    expect(nav.replace).toHaveBeenLastCalledWith(`/library?tags=${id(7)}%2C${id(8)}`, {
      scroll: false,
    });
    await userEvent.click(favorites);
    expect(nav.replace).toHaveBeenLastCalledWith('/library', { scroll: false });
  });

  it('writes a sort change to the URL and keeps the tab', async () => {
    open(library(), 'status=READ');
    await screen.findByRole('list', { name: t.booksLabel });

    screen.getByRole('combobox', { name: t.sortLabel }).focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await screen.findByRole('option', { name: t.sort.author }));

    expect(nav.replace).toHaveBeenCalledWith('/library?status=READ&sort=author', {
      scroll: false,
    });
  });

  it('loads the next page, once per book', async () => {
    const { requests } = open((url) =>
      json(
        url.includes('cursor=next')
          ? library({ items: [book(2), book(3)] })
          : library({ nextCursor: 'next' }),
      ),
    );
    await userEvent.click(await screen.findByRole('button', { name: t.loadMore }));

    const list = screen.getByRole('list', { name: t.booksLabel });
    await waitFor(() => expect(within(list).getAllByRole('link')).toHaveLength(3));
    expect(requests()).toEqual(['/api/v1/library', '/api/v1/library?cursor=next']);
    expect(screen.queryByRole('button', { name: t.loadMore })).not.toBeInTheDocument();
    // The button is gone, so the focus is on the first book it brought.
    await waitFor(() => expect(within(list).getByRole('link', { name: /Book 3/ })).toHaveFocus());
  });

  it('keeps the books when the next page fails, and retries', async () => {
    let fail = true;
    open((url) => {
      if (!url.includes('cursor=next')) return json(library({ nextCursor: 'next' }));
      return fail ? problem(500, 'INTERNAL_ERROR') : json(library({ items: [book(3)] }));
    });
    await userEvent.click(await screen.findByRole('button', { name: t.loadMore }));

    expect(await screen.findByRole('alert')).toHaveTextContent(t.loadMoreError);
    const list = screen.getByRole('list', { name: t.booksLabel });
    expect(within(list).getAllByRole('link')).toHaveLength(2);
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: messages.en.common.retry }));
    await waitFor(() => expect(within(list).getAllByRole('link')).toHaveLength(3));
  });

  it('switches to the list, keeps the URL and remembers the choice', async () => {
    const item = book(1, {
      status: 'READING',
      rating: 70,
      hiddenFromProfile: true,
      progress: {
        percentBp: 5000,
        unit: 'PAGES',
        style: 'PAGES',
        currentPage: 150,
        pageCount: 300,
      },
      tags: [{ id: id(7), name: 'Favorites', color: 'WINE' }],
    });
    open(library({ items: [item] }));
    await screen.findByRole('list', { name: t.booksLabel });

    await userEvent.click(screen.getByRole('button', { name: t.list }));

    const row = within(screen.getByRole('list', { name: t.booksLabel })).getByRole('link');
    expect(row).toHaveAttribute('href', `/library/${id(1)}`);
    for (const text of ['Reading', 'p. 150 of 300', 'Favorites', t.hidden]) {
      expect(row).toHaveTextContent(text);
    }
    expect(row).toHaveTextContent('Added Mar 4, 2026');
    await waitFor(() => expect(row).toHaveTextContent('3.5'));
    expect(screen.getByRole('button', { name: t.list })).toHaveAttribute('aria-pressed', 'true');
    expect(window.localStorage.getItem('verso:library-view:v1')).toBe('list');
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it('shows the finish date when the list is sorted by it', async () => {
    window.localStorage.setItem('verso:library-view:v1', 'list');
    const items = [book(1, { finishedOn: '2025-02-10' }), book(2)];
    open(library({ items }), 'sort=finished');

    const list = await screen.findByRole('list', { name: t.booksLabel });
    const [done, undated] = within(list).getAllByRole('link');
    expect(done).toHaveTextContent('Finished Feb 10, 2025');
    expect(undated).toHaveTextContent(t.dateUnknown);
  });

  it('marks rereads, hidden books and progress on the cards', async () => {
    const progress = {
      percentBp: 5000,
      unit: 'PERCENT' as const,
      style: 'PERCENT' as const,
      currentPage: null,
    };
    const reading = book(1, {
      status: 'READING',
      readCount: 2,
      hiddenFromProfile: true,
      rating: 70,
      progress: { ...progress, pageCount: null },
    });
    open(library({ items: [reading, book(2, { readCount: 1 })] }));

    const list = await screen.findByRole('list', { name: t.booksLabel });
    const [first, second] = within(list).getAllByRole('link');
    expect(first).toHaveAccessibleName(/Read 2 times/);
    expect(first).toHaveAccessibleName(new RegExp(t.hidden));
    expect(second).not.toHaveAccessibleName(/Read 1 time/);
    await waitFor(() => expect(first).toHaveTextContent('3.5'));
    expect(second).not.toHaveTextContent(messages.en.rating.empty);
    expect(screen.getByRole('progressbar', { name: 'Progress in Book 1' })).toHaveAttribute(
      'aria-valuenow',
      '50',
    );
    expect(list.querySelector('a button')).toBeNull();
  });

  /** A library whose first book leaves the Reading tab once its status changes. */
  function openReading(patch: () => Response) {
    let changed = false;
    const books = [book(1, { status: 'READING' }), book(2, { status: 'READING' })];
    nav.search = 'status=READING';
    const fetchMock = mockApi({
      'GET /api/v1/library': () => json(library({ items: changed ? books.slice(1) : books })),
      'GET /api/v1/me': () => json(baseMe),
      [`PATCH /api/v1/library/${id(1)}`]: () => {
        changed = true;
        return patch();
      },
    });
    renderWithProviders(<LibraryPage />);
    const sent = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'PATCH');
    return { sent };
  }

  const pick = async (title: string, status: string) => {
    (await screen.findByRole('button', { name: `More actions for ${title}` })).focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await screen.findByRole('menuitemradio', { name: status }));
  };

  it('changes a status from a card, then the book leaves and the focus moves on', async () => {
    const { sent } = openReading(() =>
      json({ userBookId: id(1), status: 'READ', readCount: 1, editionRef: 'ol:OL1M' }),
    );

    await pick('Book 1', 'Read');

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'More actions for Book 1' })).toBeNull(),
    );
    expect(sent()).toHaveLength(1);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'More actions for Book 2' })).toHaveFocus(),
    );
  });

  it('reloads the library when the changed book is already gone', async () => {
    openReading(() => problem(404, 'NOT_FOUND'));

    await pick('Book 1', 'Read');

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'More actions for Book 1' })).toBeNull(),
    );
  });

  it('sends nothing for the current status', async () => {
    const { sent } = openReading(() => problem(500, 'INTERNAL_ERROR'));

    await pick('Book 1', 'Reading');

    expect(sent()).toHaveLength(0);
  });

  it('shows an error with a retry that loads the books', async () => {
    let fail = true;
    open(() => (fail ? problem(500, 'INTERNAL_ERROR') : json(library())));

    expect(await screen.findByRole('alert')).toHaveTextContent(t.errorHeading);
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: messages.en.common.retry }));

    await waitFor(() => expect(screen.getByRole('list', { name: t.booksLabel })).toBeVisible());
  });
});
