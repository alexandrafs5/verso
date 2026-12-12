import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, problem, renderWithProviders } from '../onboarding/test-utils';
import { RECENT_SEARCHES_KEY, resetRecentSearchesMemory } from './recent-searches';
import { SearchPage } from './SearchPage';

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), search: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

function work(ref: string, title: string, extra: Record<string, unknown> = {}) {
  return {
    ref,
    title,
    authors: [{ ref: 'ol:OL1A', name: 'Juan Rulfo' }],
    firstPublishYear: 1955,
    coverUrl: null,
    editionCount: 12,
    libraryStatus: null,
    ...extra,
  };
}

const noUsers = () => json({ items: [], nextCursor: null, total: 0 });

/** Routes the user search to its own mock, so the book calls can be counted alone (SPEC 44). */
function stubFetch(
  handler: (url: string) => Response | Promise<Response>,
  users: (url: string) => Response | Promise<Response> = noUsers,
) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => Promise.resolve(handler(String(input))));
  const usersMock = vi.fn((input: RequestInfo | URL) => Promise.resolve(users(String(input))));
  vi.stubGlobal('fetch', (input: RequestInfo | URL) =>
    String(input).startsWith('/api/v1/search/users') ? usersMock(input) : fetchMock(input),
  );
  return Object.assign(fetchMock, { users: usersMock });
}

beforeEach(() => {
  nav.push.mockReset();
  nav.replace.mockReset();
  nav.search = '';
  window.localStorage.clear();
  resetRecentSearchesMemory();
});
afterEach(() => vi.unstubAllGlobals());

describe('SearchPage', () => {
  it('shows the prompt, focuses the field and sends no request without q', () => {
    const fetchMock = stubFetch(() => json({}));
    renderWithProviders(<SearchPage />);
    expect(screen.getByText('Search for a book')).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search books' })).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('offers the manual add link before any search, with and without recents', () => {
    stubFetch(() => json({}));
    const { unmount } = renderWithProviders(<SearchPage />);
    expect(screen.getByRole('link', { name: 'Add it manually' })).toHaveAttribute(
      'href',
      '/books/new',
    );
    unmount();

    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(['rulfo']));
    resetRecentSearchesMemory();
    renderWithProviders(<SearchPage />);
    expect(screen.getByRole('button', { name: 'rulfo' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add it manually' })).toHaveAttribute(
      'href',
      '/books/new',
    );
  });

  it('renders rows linking to the encoded work ref', async () => {
    nav.search = 'q=Pedro+P%C3%A1ramo';
    stubFetch(() =>
      json({
        items: [work('ol:OL1W', 'Pedro Páramo'), work('ol:OL2W', 'Other', { editionCount: null })],
        moreMatches: [],
        nextCursor: null,
      }),
    );
    renderWithProviders(<SearchPage />);
    const link = await screen.findByRole('link', { name: /Pedro Páramo/ });
    expect(link).toHaveAttribute('href', '/works/ol%3AOL1W');
    expect(link).toHaveTextContent('Juan Rulfo · 1955 · 12 editions');
    expect(screen.getByRole('link', { name: /Other/ })).not.toHaveTextContent('editions');
    expect(screen.getByRole('link', { name: /add it manually/i })).toHaveAttribute(
      'href',
      '/books/new',
    );
    expect(screen.getByRole('button', { name: 'Want to read: Pedro Páramo' })).toBeVisible();
    // The control sits beside the row link, never inside it.
    expect(document.querySelector('a button')).toBeNull();
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Books2',
      'Users (0)',
    ]);
  });

  it('adds from a row, then shows the status and links the saved work without a request', async () => {
    nav.search = 'q=pedro';
    const saved = '0190f0f0-1234-7abc-8def-0123456789ac';
    const fetchMock = stubFetch((url) =>
      url === '/api/v1/library'
        ? json(
            {
              userBookId: '0190f0f0-1234-7abc-8def-0123456789ab',
              workRef: saved,
              status: 'WANT_TO_READ',
              readCount: 0,
              editionRef: 'ol:OL1M',
            },
            201,
          )
        : json({
            items: [work('ol:OL1W', 'Pedro Páramo'), work('ol:OL2W', 'Other')],
            moreMatches: [],
            nextCursor: null,
          }),
    );
    renderWithProviders(<SearchPage />);
    const add = await screen.findByRole('button', { name: 'Want to read: Pedro Páramo' });
    const row = add.closest('li') as HTMLElement;

    await userEvent.click(add);

    const status = await within(row).findByRole('button', { name: 'Want to read' });
    expect(status).toBeEnabled();
    expect(within(row).getByRole('link')).toHaveAttribute('href', `/works/${saved}`);
    // The row keeps the keyboard focus although its ref changed.
    await waitFor(() => expect(row.contains(document.activeElement)).toBe(true));
    expect(screen.getByRole('button', { name: 'Want to read: Other' })).toBeEnabled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shows a saved book with its status and read count', async () => {
    nav.search = 'q=pedro';
    stubFetch(() =>
      json({
        items: [
          work('ol:OL1W', 'Pedro Páramo', {
            libraryStatus: {
              userBookId: '0190f0f0-1234-7abc-8def-0123456789ab',
              status: 'READ',
              readCount: 3,
              editionRef: 'ol:OL1M',
            },
          }),
        ],
        moreMatches: [],
        nextCursor: null,
      }),
    );
    renderWithProviders(<SearchPage />);

    expect(await screen.findByRole('button', { name: 'Read' })).toBeEnabled();
    expect(screen.getByText('Read 3 times')).toBeInTheDocument();
  });

  it('loads more with the cursor and hides the button on the last page', async () => {
    nav.search = 'q=dune';
    const fetchMock = stubFetch((url) =>
      url.includes('cursor=c2')
        ? json({ items: [work('ol:OL2W', 'Second')], moreMatches: [], nextCursor: null })
        : json({ items: [work('ol:OL1W', 'First')], moreMatches: [], nextCursor: 'c2' }),
    );
    renderWithProviders(<SearchPage />);
    await screen.findByRole('link', { name: /First/ });
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await screen.findByRole('link', { name: /Second/ });
    expect(screen.getByRole('link', { name: /First/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('sends the genre, shows the chip and drops only genre when removed', async () => {
    nav.search = 'q=dune&genre=Fiction';
    const fetchMock = stubFetch(() =>
      json({ items: [work('ol:OL1W', 'Dune')], moreMatches: [], nextCursor: null }),
    );
    renderWithProviders(<SearchPage />);
    await screen.findByRole('link', { name: /Dune/ });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('genre=Fiction');
    expect(screen.getByText('Genre: Fiction')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove genre filter Fiction' }));
    expect(nav.push).toHaveBeenCalledWith('/search?q=dune');
  });

  it('searches by genre alone, with an empty field, and drops the chip to the prompt', async () => {
    nav.search = 'genre=Fiction';
    const fetchMock = stubFetch(() =>
      json({ items: [work('ol:OL1W', 'Dune')], moreMatches: [], nextCursor: null }),
    );
    renderWithProviders(<SearchPage />);
    await screen.findByRole('link', { name: /Dune/ });
    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain('genre=Fiction');
    expect(url).not.toContain('q=');
    expect(screen.getByRole('searchbox', { name: 'Search books' })).toHaveValue('');
    expect(screen.queryByText('Search for a book')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove genre filter Fiction' }));
    expect(nav.push).toHaveBeenCalledWith('/search');
  });

  it('names the genre in the empty state of a genre-only search', async () => {
    nav.search = 'genre=Fiction';
    stubFetch(() => json({ items: [], moreMatches: [], nextCursor: null }));
    renderWithProviders(<SearchPage />);
    expect((await screen.findAllByText('No books match ‘Fiction’')).length).toBeGreaterThan(0);
  });

  it('keeps the genre and stores the text in recents on submit', async () => {
    nav.search = 'q=dune&genre=Fiction';
    stubFetch(() => json({ items: [work('ol:OL1W', 'Dune')], moreMatches: [], nextCursor: null }));
    renderWithProviders(<SearchPage />);
    await screen.findByRole('link', { name: /Dune/ });
    const field = screen.getByRole('searchbox');
    await userEvent.clear(field);
    await userEvent.type(field, 'Pedro{Enter}');
    expect(nav.push).toHaveBeenCalledWith('/search?q=Pedro&genre=Fiction');
    expect(window.localStorage.getItem(RECENT_SEARCHES_KEY)).toBe('["Pedro"]');
  });

  it('shows the empty state with the manual add link when nothing matches', async () => {
    nav.search = 'q=zzzz';
    stubFetch(() => json({ items: [], moreMatches: [], nextCursor: null }));
    renderWithProviders(<SearchPage />);
    expect(await screen.findByRole('status')).toHaveTextContent('No books match ‘zzzz’');
    expect(screen.getByRole('heading', { name: 'No books match ‘zzzz’' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /add it manually/i })).toBeInTheDocument();
  });

  it('shows the prompt and sends no request for q over 200 characters', () => {
    nav.search = `q=${'a'.repeat(201)}`;
    const fetchMock = stubFetch(() => json({}));
    renderWithProviders(<SearchPage />);
    expect(screen.getByText('Search for a book')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows an error with retry and keeps the typed query', async () => {
    nav.search = 'q=dune';
    let fail = true;
    stubFetch(() =>
      fail
        ? problem(500, 'INTERNAL')
        : json({ items: [work('ol:OL1W', 'Dune')], moreMatches: [], nextCursor: null }),
    );
    renderWithProviders(<SearchPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t load the results');
    expect(screen.getByRole('searchbox')).toHaveValue('dune');
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('link', { name: /Dune/ });
  });

  it('explains rate limiting', async () => {
    nav.search = 'q=dune';
    stubFetch(() => problem(429, 'RATE_LIMITED'));
    renderWithProviders(<SearchPage />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Too many searches'));
  });

  it('keeps loaded rows and shows an error when load more fails', async () => {
    nav.search = 'q=dune';
    stubFetch((url) =>
      url.includes('cursor=')
        ? problem(500, 'INTERNAL')
        : json({ items: [work('ol:OL1W', 'First')], moreMatches: [], nextCursor: 'c2' }),
    );
    renderWithProviders(<SearchPage />);
    await screen.findByRole('link', { name: /First/ });
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('We couldn’t load more results.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /First/ })).toBeInTheDocument();
  });

  it('shows the prompt and sends no request for a genre over 80 characters', () => {
    nav.search = `q=dune&genre=${'g'.repeat(81)}`;
    const fetchMock = stubFetch(() => json({}));
    renderWithProviders(<SearchPage />);
    expect(screen.getByText('Search for a book')).toBeInTheDocument();
    expect(screen.queryByText(/^Genre:/)).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('treats a blank genre as no genre', async () => {
    nav.search = 'q=dune&genre=%20%20';
    const fetchMock = stubFetch(() =>
      json({ items: [work('ol:OL1W', 'Dune')], moreMatches: [], nextCursor: null }),
    );
    renderWithProviders(<SearchPage />);
    await screen.findByRole('link', { name: /Dune/ });
    expect(String(fetchMock.mock.calls[0]?.[0])).not.toContain('genre=');
    expect(screen.queryByText(/^Genre:/)).not.toBeInTheDocument();
  });

  it('keeps the folded works behind Load more and shows them on click', async () => {
    nav.search = 'q=pedro';
    stubFetch(() =>
      json({
        items: [work('ol:OL1W', 'Pedro Páramo')],
        moreMatches: [
          work('ol:OL7W', 'Study one', { editionCount: 1 }),
          work('ol:OL8W', 'Study two', { editionCount: 1 }),
        ],
        nextCursor: null,
      }),
    );
    renderWithProviders(<SearchPage />);
    await screen.findByRole('link', { name: /Pedro Páramo/ });
    expect(screen.queryByRole('link', { name: /Study one/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(screen.getByRole('link', { name: /Study one/ })).toBeVisible();
    expect(screen.getByRole('link', { name: /Study two/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('has no button when nothing is folded and there is no next page', async () => {
    nav.search = 'q=dune';
    stubFetch(() => json({ items: [work('ol:OL1W', 'Dune')], moreMatches: [], nextCursor: null }));
    renderWithProviders(<SearchPage />);
    await screen.findByRole('link', { name: /Dune/ });
    expect(screen.queryByRole('button', { name: /load more/i })).not.toBeInTheDocument();
  });

  it('opens the fold and loads the next page with the one button', async () => {
    nav.search = 'q=pedro';
    stubFetch((url) =>
      url.includes('cursor=')
        ? json({
            items: [work('ol:OL2W', 'Second page')],
            moreMatches: [work('ol:OL9W', 'Study three', { editionCount: 1 })],
            nextCursor: null,
          })
        : json({
            items: [work('ol:OL1W', 'Pedro Páramo')],
            moreMatches: [work('ol:OL7W', 'Study one', { editionCount: 1 })],
            nextCursor: 'c2',
          }),
    );
    renderWithProviders(<SearchPage />);
    await screen.findByRole('link', { name: /Pedro Páramo/ });
    expect(screen.getAllByRole('button', { name: 'Load more' })).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('link', { name: /Second page/ })).toBeVisible();
    expect(screen.getByRole('link', { name: /Study one/ })).toBeVisible();
    expect(screen.getByRole('link', { name: /Study three/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('shows the button even when the loaded pages have no main rows', async () => {
    nav.search = 'q=pedro';
    stubFetch(() =>
      json({
        items: [],
        moreMatches: [work('ol:OL7W', 'Study one', { editionCount: 1 })],
        nextCursor: null,
      }),
    );
    renderWithProviders(<SearchPage />);
    expect(await screen.findByRole('button', { name: 'Load more' })).toBeInTheDocument();
    expect(screen.queryByText(/No books match/)).not.toBeInTheDocument();
  });

  it('announces how many results loaded', async () => {
    nav.search = 'q=dune';
    stubFetch(() => json({ items: [work('ol:OL1W', 'Dune')], moreMatches: [], nextCursor: null }));
    renderWithProviders(<SearchPage />);
    await screen.findByRole('link', { name: /Dune/ });
    expect(screen.getByRole('status')).toHaveTextContent('1 result loaded');
  });

  describe('Users tab (SPEC 44)', () => {
    const user = (n: number, extra: Record<string, unknown> = {}) => ({
      id: `u${n}`,
      username: `ali${n}`,
      name: `Ali ${n}`,
      image: null,
      profileVisibility: 'PUBLIC',
      ...extra,
    });
    const books = () =>
      json({ items: [work('ol:OL1W', 'Pedro Páramo')], moreMatches: [], nextCursor: null });

    it('shows the users count and switches tabs through the URL', async () => {
      nav.search = 'q=ali';
      stubFetch(books, () => json({ items: [user(1), user(2)], nextCursor: null, total: 7 }));
      renderWithProviders(<SearchPage />);
      const tab = await screen.findByRole('tab', { name: 'Users (7)' });
      expect(screen.getByRole('tab', { name: /^Books/ })).toHaveAttribute('aria-selected', 'true');
      await userEvent.click(tab);
      expect(nav.replace).toHaveBeenCalledWith('/search?q=ali&tab=users');
    });

    it('lists users linking to their profiles, with the private badge and Load more', async () => {
      nav.search = 'q=ali&tab=users';
      const fetchMock = stubFetch(books, (url) =>
        url.includes('cursor=')
          ? json({ items: [user(3)], nextCursor: null, total: 3 })
          : json({
              items: [user(1), user(2, { profileVisibility: 'PRIVATE' })],
              nextCursor: 'c1',
              total: 3,
            }),
      );
      renderWithProviders(<SearchPage />);
      const link = await screen.findByRole('link', { name: /Ali 1/ });
      expect(link).toHaveAttribute('href', '/u/ali1');
      expect(screen.getByRole('tab', { name: 'Users (3)' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      expect(screen.getByRole('link', { name: /Ali 2/ })).toHaveTextContent('Private');
      await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
      expect(await screen.findByRole('link', { name: /Ali 3/ })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
      expect(String(fetchMock.users.mock.calls.at(-1)?.[0])).toContain('cursor=c1');
    });

    it('moves between the tabs with the arrow keys', async () => {
      nav.search = 'q=ali';
      stubFetch(books);
      renderWithProviders(<SearchPage />);
      const booksTab = await screen.findByRole('tab', { name: /^Books/ });
      booksTab.focus();
      await userEvent.keyboard('{ArrowRight}');
      expect(nav.replace).toHaveBeenCalledWith('/search?q=ali&tab=users');
    });

    it('shows the empty and error states', async () => {
      nav.search = 'q=zzz&tab=users';
      stubFetch(books);
      renderWithProviders(<SearchPage />);
      expect(await screen.findByText('No users match ‘zzz’')).toBeInTheDocument();
    });

    it('shows an error with Retry', async () => {
      nav.search = 'q=ali&tab=users';
      let fail = true;
      stubFetch(books, () =>
        fail ? problem(500, 'INTERNAL') : json({ items: [user(1)], nextCursor: null, total: 1 }),
      );
      renderWithProviders(<SearchPage />);
      const retry = await screen.findByRole('button', { name: 'Try again' });
      fail = false;
      await userEvent.click(retry);
      expect(await screen.findByRole('link', { name: /Ali 1/ })).toBeInTheDocument();
    });

    it('asks for 2 characters and sends no users request for 1', async () => {
      nav.search = 'q=a&tab=users';
      const fetchMock = stubFetch(books);
      renderWithProviders(<SearchPage />);
      expect(
        await screen.findByText('Type at least 2 characters to search users'),
      ).toBeInTheDocument();
      expect(fetchMock.users).not.toHaveBeenCalled();
    });

    it('shows no tabs for a genre search', async () => {
      nav.search = 'genre=Fiction';
      stubFetch(books);
      renderWithProviders(<SearchPage />);
      await screen.findByRole('link', { name: /Pedro Páramo/ });
      expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    });
  });
});
