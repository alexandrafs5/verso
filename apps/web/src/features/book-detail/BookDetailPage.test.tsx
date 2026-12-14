import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { BookStatus, LibraryDetail, Reading, SessionItem } from '@verso/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  baseMe,
  bodyOf,
  json,
  mockApi,
  problem,
  renderWithProviders,
} from '../onboarding/test-utils';
import { BookDetailPage } from './BookDetailPage';

const push = vi.fn();
const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace, back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const toasts = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));

const t = messages.en.bookDetail;
const id = '0190f0f0-1234-7abc-8def-000000000001';
const readingId = '0190f0f0-1234-7abc-8def-0000000000a1';
const sessionId = '0190f0f0-1234-7abc-8def-0000000000b1';

const detail = (overrides: Partial<LibraryDetail> = {}): LibraryDetail => ({
  userBookId: id,
  status: 'READING',
  readCount: 0,
  editionRef: 'ol:OL1M',
  workRef: '0190f0f0-1234-7abc-8def-000000000101',
  title: 'Pedro Páramo',
  authors: [{ ref: 'ol:OL9A', name: 'Juan Rulfo' }],
  rating: null,
  hiddenFromProfile: false,
  annotationVisibility: 'INHERIT',
  canAnnotate: true,
  canReview: false,
  edition: {
    ref: 'ol:OL1M',
    language: 'es',
    publisher: 'Cátedra',
    year: 1955,
    pageCount: 300,
    coverUrl: null,
  },
  progress: { percentBp: 5000, unit: 'PAGES', style: 'PAGES', currentPage: 150, pageCount: 300 },
  tags: [{ id: '0190f0f0-1234-7abc-8def-0000000000c1', name: 'Favorites', color: 'WINE' }],
  ...overrides,
});

const session = (overrides: Partial<SessionItem> = {}): SessionItem => ({
  id: sessionId,
  readingNumber: 1,
  localDate: '2026-12-05',
  fromPage: 100,
  toPage: 150,
  fromPercentBp: 3333,
  toPercentBp: 5000,
  pagesRead: 50,
  ...overrides,
});

const reading = (overrides: Partial<Reading> = {}): Reading => ({
  id: readingId,
  number: 1,
  state: 'IN_PROGRESS',
  startedOn: '2026-03-03',
  finishedOn: null,
  currentPage: 150,
  percentBp: 5000,
  ...overrides,
});

type Setup = {
  book?: Partial<LibraryDetail>;
  sessions?: SessionItem[];
  readings?: Reading[];
  extra?: Parameters<typeof mockApi>[0];
};

function open(setup: Setup = {}) {
  const fetchMock = mockApi({
    'GET /api/v1/me': () => json(baseMe),
    'GET /api/v1/tags': () => json({ items: [] }),
    [`GET /api/v1/library/${id}`]: () => json(detail(setup.book)),
    [`GET /api/v1/library/${id}/sessions`]: () =>
      json({ items: setup.sessions ?? [], nextCursor: null }),
    [`GET /api/v1/library/${id}/readings`]: () => json({ items: setup.readings ?? [reading()] }),
    [`GET /api/v1/library/${id}/annotations`]: () => json({ items: [], nextCursor: null }),
    'GET /api/v1/works/*': () => json([]),
    ...setup.extra,
  });
  renderWithProviders(<BookDetailPage userBookId={id} />);
  const calls = (method: string, path: string) =>
    fetchMock.mock.calls.filter(
      ([url, init]) => (init?.method ?? 'GET') === method && String(url).endsWith(path),
    );
  return { calls };
}

// jsdom lacks what Radix calls.
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => {};

beforeEach(() => {
  toasts.error.mockReset();
  toasts.success.mockReset();
  push.mockReset();
  replace.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

const menu = () => screen.findByRole('button', { name: t.menu.replace('{title}', 'Pedro Páramo') });

describe('S8 book detail header (SPEC 28)', () => {
  it('shows the title, author link, edition, progress, tags and "Read ×2"', async () => {
    open({ book: { status: 'READ', readCount: 2, progress: null, canReview: true } });

    expect(await screen.findByRole('heading', { name: 'Pedro Páramo' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Juan Rulfo' })).toHaveAttribute(
      'href',
      '/authors/ol%3AOL9A',
    );
    expect(screen.getByText(/Spanish · Cátedra · 1955 · 300 pages/)).toBeVisible();
    expect(screen.getByText('Favorites')).toBeVisible();
    expect(screen.getByText('Reread · Read 2×')).toBeVisible();
    expect(screen.queryByRole('button', { name: t.logProgress })).not.toBeInTheDocument();
  });

  it('shows progress and "Log progress" for a book being read', async () => {
    open();
    expect(await screen.findByText('p. 150 of 300')).toBeVisible();
    expect(screen.getByRole('button', { name: t.logProgress })).toBeVisible();
  });

  it('offers only the actions of the current status in the menu', async () => {
    const cases: [BookStatus, string[]][] = [
      ['READ', [t.menuReread]],
      ['READING', [t.menuAbandon]],
      ['ABANDONED', [t.menuResume, t.menuStartOver]],
      ['WANT_TO_READ', []],
    ];
    for (const [status, labels] of cases) {
      const { unmount } = (() => {
        open({ book: { status, progress: null } });
        return { unmount: () => undefined };
      })();
      await userEvent.click(await menu());
      const items = (await screen.findAllByRole('menuitem')).map((item) => item.textContent);
      expect(items).toEqual([...labels, messages.en.bookPrivacy.hide, t.menuRemove]);
      await userEvent.keyboard('{Escape}');
      unmount();
      document.body.innerHTML = '';
      vi.unstubAllGlobals();
    }
  });

  it('runs a lifecycle action from the menu', async () => {
    const page = open({
      book: { status: 'READ', progress: null, canReview: true },
      extra: {
        [`POST /api/v1/library/${id}/reread`]: () =>
          json({ userBookId: id, status: 'READING', readCount: 1, editionRef: 'ol:OL1M' }),
      },
    });
    await userEvent.click(await menu());
    await userEvent.click(await screen.findByRole('menuitem', { name: t.menuReread }));
    await waitFor(() => expect(page.calls('POST', `/library/${id}/reread`)).toHaveLength(1));
  });

  it('saves a rating in the user scale (half stars: one step is 10)', async () => {
    const page = open({
      book: { status: 'READ', readCount: 1, canReview: true },
      extra: {
        [`PATCH /api/v1/library/${id}`]: () =>
          json({ userBookId: id, status: 'READING', readCount: 0, editionRef: 'ol:OL1M' }),
      },
    });
    const slider = await screen.findByRole('slider', { name: messages.en.rating.slider });
    slider.focus();
    fireEvent.keyDown(slider, { key: 'ArrowRight' });

    await waitFor(() => expect(page.calls('PATCH', `/library/${id}`)).toHaveLength(1));
    expect(bodyOf(page.calls('PATCH', `/library/${id}`)[0]?.[1])).toEqual({ rating: 10 });
  });

  it.each(['WANT_TO_READ', 'READING', 'ABANDONED'] as const)(
    'does not offer a rating while the book is %s',
    async (status) => {
      open({ book: { status } });
      await screen.findByRole('heading', { level: 1, name: 'Pedro Páramo' });
      expect(screen.queryByRole('slider', { name: messages.en.rating.slider })).toBeNull();
      expect(screen.queryByText(messages.en.bookDetail.rating)).toBeNull();
    },
  );

  it('removes a tag with the full remaining set', async () => {
    const page = open({
      extra: {
        [`PUT /api/v1/library/${id}/tags`]: () => json({ userBookId: id, tags: [] }),
      },
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Remove tag Favorites' }));
    await waitFor(() => expect(page.calls('PUT', `/library/${id}/tags`)).toHaveLength(1));
    expect(bodyOf(page.calls('PUT', `/library/${id}/tags`)[0]?.[1])).toEqual({ tagIds: [] });
  });
});

describe('S8 privacy (SPEC 33)', () => {
  const tp = messages.en.bookPrivacy;
  const hidden = messages.en.libraryPage.hidden;
  const saved = () =>
    json({ userBookId: id, status: 'READING', readCount: 0, editionRef: 'ol:OL1M' });

  it('hides the book and shows the mark', async () => {
    let isHidden = false;
    const page = open({
      extra: {
        [`GET /api/v1/library/${id}`]: () => json(detail({ hiddenFromProfile: isHidden })),
        [`PATCH /api/v1/library/${id}`]: () => {
          isHidden = true;
          return saved();
        },
      },
    });
    await userEvent.click(await menu());
    expect(screen.queryByText(hidden)).toBeNull();
    await userEvent.click(screen.getByRole('menuitem', { name: tp.hide }));

    expect(await screen.findByText(hidden)).toBeVisible();
    expect(bodyOf(page.calls('PATCH', `/library/${id}`)[0]?.[1])).toEqual({
      hiddenFromProfile: true,
    });
    await userEvent.click(await menu());
    expect(screen.getByRole('menuitem', { name: tp.show })).toBeVisible();
  });

  it('checks the saved visibility, names the account default and saves a new one', async () => {
    const page = open({ extra: { [`PATCH /api/v1/library/${id}`]: saved } });
    await userEvent.click(await menu());
    expect(screen.getByRole('menuitemradio', { name: tp.inheritPrivate })).toBeChecked();
    await userEvent.click(screen.getByRole('menuitemradio', { name: tp.public }));

    await waitFor(() => expect(page.calls('PATCH', `/library/${id}`)).toHaveLength(1));
    expect(bodyOf(page.calls('PATCH', `/library/${id}`)[0]?.[1])).toEqual({
      annotationVisibility: 'PUBLIC',
    });
  });

  it('writes nothing for the current value', async () => {
    const page = open();
    await userEvent.click(await menu());
    await userEvent.click(screen.getByRole('menuitemradio', { name: tp.inheritPrivate }));
    expect(page.calls('PATCH', `/library/${id}`)).toHaveLength(0);
  });

  it.each([
    [500, 'INTERNAL_ERROR', tp.error],
    [429, 'RATE_LIMITED', messages.en.common.rateLimited],
  ])('keeps the value and says why a %s failed', async (status, code, message) => {
    open({ extra: { [`PATCH /api/v1/library/${id}`]: () => problem(status, code) } });
    await userEvent.click(await menu());
    await userEvent.click(screen.getByRole('menuitem', { name: tp.hide }));

    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(message));
    expect(screen.queryByText(hidden)).toBeNull();
  });
});

describe('S8 states (SPEC 28)', () => {
  it('shows the not-found state for a missing, foreign or archived book', async () => {
    open({ extra: { [`GET /api/v1/library/${id}`]: () => problem(404, 'NOT_FOUND') } });
    expect(await screen.findByRole('heading', { name: t.notFoundHeading })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: t.goToLibrary }));
    expect(push).toHaveBeenCalledWith('/library');
  });

  it('shows an error with Retry when the book fails to load', async () => {
    open({ extra: { [`GET /api/v1/library/${id}`]: () => problem(500, 'INTERNAL_ERROR') } });
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errorHeading);
    expect(screen.getByRole('button', { name: t.retry })).toBeVisible();
  });
});

describe('Sessions tab (SPEC 28)', () => {
  const openTab = async () =>
    userEvent.click(await screen.findByRole('tab', { name: t.tabSessions }));

  it('says there are no sessions yet', async () => {
    open({ sessions: [] });
    await openTab();
    expect(await screen.findByRole('heading', { name: t.sessions.empty })).toBeVisible();
  });

  it('lists the sessions with the range and the pages read', async () => {
    open({ sessions: [session()] });
    await openTab();
    const row = (await screen.findByText('100 → 150', { exact: false })).closest('li');
    expect(row).toHaveTextContent('50 pages');
    expect(row).toHaveTextContent('Reading 1');
  });

  it('edits a session and sends only what changed', async () => {
    const page = open({
      sessions: [session()],
      extra: {
        [`PATCH /api/v1/sessions/${sessionId}`]: () =>
          json({
            session: session({ toPage: 160 }),
            reading: { number: 1, percentBp: 5333, currentPage: 160, pageCount: 300 },
            suggestFinish: false,
            streak: {
              current: 1,
              longest: 1,
              last7: Array.from({ length: 7 }, (_, n) => ({
                date: `2026-12-0${n + 1}`,
                read: false,
              })),
            },
          }),
      },
    });
    await openTab();
    await userEvent.click(await screen.findByRole('button', { name: /Edit session of/ }));
    const field = screen.getByLabelText('Page (of 300)');
    await userEvent.clear(field);
    await userEvent.type(field, '160');
    await userEvent.click(screen.getByRole('button', { name: t.sessions.save }));

    await waitFor(() => expect(page.calls('PATCH', `/sessions/${sessionId}`)).toHaveLength(1));
    expect(bodyOf(page.calls('PATCH', `/sessions/${sessionId}`)[0]?.[1])).toEqual({ page: 160 });
  });

  it('asks before it deletes a session', async () => {
    const page = open({
      sessions: [session()],
      extra: {
        [`DELETE /api/v1/sessions/${sessionId}`]: () => new Response(null, { status: 204 }),
      },
    });
    await openTab();
    await userEvent.click(await screen.findByRole('button', { name: /Delete session of/ }));
    const dialog = await screen.findByRole('dialog', { name: t.sessions.deleteTitle });
    expect(page.calls('DELETE', `/sessions/${sessionId}`)).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole('button', { name: t.sessions.deleteConfirm }));
    await waitFor(() => expect(page.calls('DELETE', `/sessions/${sessionId}`)).toHaveLength(1));
    expect(toasts.success).toHaveBeenCalledWith(t.sessions.deleted);
  });
});

describe('Readings tab (SPEC 28)', () => {
  const openTab = async () =>
    userEvent.click(await screen.findByRole('tab', { name: t.tabReadings }));

  it('shows "Date unknown", a finished range and where an abandoned reading stopped', async () => {
    open({
      readings: [
        reading({
          id: '0190f0f0-1234-7abc-8def-0000000000a3',
          number: 3,
          state: 'ABANDONED',
          startedOn: null,
        }),
        reading({
          id: '0190f0f0-1234-7abc-8def-0000000000a2',
          number: 2,
          state: 'FINISHED',
          startedOn: '2025-01-02',
          finishedOn: null,
        }),
        reading({
          id: '0190f0f0-1234-7abc-8def-0000000000a1',
          number: 1,
          state: 'IN_PROGRESS',
          startedOn: '2026-03-03',
        }),
      ],
    });
    await openTab();
    expect(await screen.findByText(/started Date unknown · Abandoned at p\. 150/)).toBeVisible();
    expect(screen.getByText(/Jan 2, 2025 – Date unknown · finished/)).toBeVisible();
    expect(screen.getByText(/started Mar 3, 2026 · in progress/)).toBeVisible();
  });

  it('saves a new start date', async () => {
    const page = open({
      extra: {
        [`PATCH /api/v1/readings/${readingId}`]: () => json(reading({ startedOn: '2026-03-05' })),
      },
    });
    await openTab();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit dates of reading 1' }));
    const field = screen.getByLabelText(t.readings.startedLabel);
    fireEvent.change(field, { target: { value: '2026-03-05' } });
    await userEvent.click(screen.getByRole('button', { name: t.readings.save }));

    await waitFor(() => expect(page.calls('PATCH', `/readings/${readingId}`)).toHaveLength(1));
    expect(bodyOf(page.calls('PATCH', `/readings/${readingId}`)[0]?.[1])).toEqual({
      startedOn: '2026-03-05',
    });
  });

  it('only a finished reading has a finish date field, and a clear sends null', async () => {
    const page = open({
      readings: [reading({ state: 'FINISHED', startedOn: '2025-01-02', finishedOn: '2025-02-10' })],
      extra: {
        [`PATCH /api/v1/readings/${readingId}`]: () =>
          json(reading({ state: 'FINISHED', startedOn: '2025-01-02', finishedOn: null })),
      },
    });
    await openTab();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit dates of reading 1' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText(t.readings.finishedLabel)).toBeVisible();
    await userEvent.click(
      within(dialog).getAllByRole('button', { name: t.readings.clear })[1] as HTMLElement,
    );
    await userEvent.click(within(dialog).getByRole('button', { name: t.readings.save }));

    await waitFor(() => expect(page.calls('PATCH', `/readings/${readingId}`)).toHaveLength(1));
    expect(bodyOf(page.calls('PATCH', `/readings/${readingId}`)[0]?.[1])).toEqual({
      finishedOn: null,
    });
  });

  it('shows the order error in the dialog and keeps it open', async () => {
    open({
      readings: [reading({ state: 'FINISHED', startedOn: '2025-01-02', finishedOn: '2025-02-10' })],
      extra: {
        [`PATCH /api/v1/readings/${readingId}`]: () => problem(400, 'READING_DATES_ORDER'),
      },
    });
    await openTab();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit dates of reading 1' }));
    fireEvent.change(screen.getByLabelText(t.readings.finishedLabel), {
      target: { value: '2025-01-01' },
    });
    await userEvent.click(screen.getByRole('button', { name: t.readings.save }));

    expect(await screen.findByText(t.readings.errors.order)).toBeVisible();
    expect(screen.getByRole('dialog')).toBeVisible();
  });
});

describe('BookDetailPage: Wikipedia summary (SPEC 63)', () => {
  it('shows the summary of the work with its link', async () => {
    const { workRef } = detail();
    open({
      extra: {
        [`GET /api/v1/works/${workRef}`]: () =>
          json({
            ref: workRef,
            title: 'Pedro Páramo',
            subtitle: null,
            description: 'A summary from Wikipedia.',
            descriptionSource: { name: 'WIKIPEDIA', url: 'https://en.wikipedia.org/wiki/Pedro' },
            firstPublishYear: 1955,
            coverUrl: null,
            authors: [],
            genres: [],
            series: null,
            source: 'OPEN_LIBRARY',
            libraryStatus: null,
          }),
      },
    });
    expect(await screen.findByText('A summary from Wikipedia.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'From Wikipedia' })).toHaveAttribute(
      'href',
      'https://en.wikipedia.org/wiki/Pedro',
    );
  });
});
