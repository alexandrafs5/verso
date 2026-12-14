import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { LibraryItem, LibraryResponse } from '@verso/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { baseMe, json, mockApi, problem, renderWithProviders } from '../onboarding/test-utils';
import { LibraryPage } from './LibraryPage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const toasts = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));

const t = messages.en.removeBook;
const id = (n: number) => `0190f0f0-1234-7abc-8def-${String(n).padStart(12, '0')}`;

const book: LibraryItem = {
  userBookId: id(1),
  status: 'WANT_TO_READ',
  readCount: 0,
  editionRef: 'ol:OL1M',
  workRef: id(101),
  title: 'Book 1',
  authors: ['Juan Rulfo'],
  coverUrl: null,
  rating: null,
  hiddenFromProfile: false,
  addedAt: '2026-03-04T05:06:07.000Z',
  finishedOn: null,
  progress: null,
  tags: [],
};
const status = {
  userBookId: book.userBookId,
  status: book.status,
  readCount: 0,
  editionRef: book.editionRef,
};

type Answers = { archive?: () => Response | Promise<Response>; remove?: () => Response };

/** The page over one stored book. */
function open(answers: Answers = {}) {
  const store = { saved: true };
  const archived = () => {
    store.saved = false;
    return json(status);
  };
  const fetchMock = mockApi({
    'GET /api/v1/library': () => {
      const count = store.saved ? 1 : 0;
      const response: LibraryResponse = {
        items: store.saved ? [book] : [],
        nextCursor: null,
        counts: { ALL: count, READING: 0, READ: 0, WANT_TO_READ: count, ABANDONED: 0 },
        total: count,
        tags: [],
      };
      return json(response);
    },
    'GET /api/v1/me': () => json(baseMe),
    [`POST /api/v1/library/${book.userBookId}/archive`]: () =>
      answers.archive ? answers.archive() : archived(),
    [`POST /api/v1/library/${book.userBookId}/restore`]: () => {
      store.saved = true;
      return json(status);
    },
    [`DELETE /api/v1/library/${book.userBookId}`]: () => {
      if (answers.remove) return answers.remove();
      store.saved = false;
      return new Response(null, { status: 204 });
    },
  });
  renderWithProviders(<LibraryPage />);
  const writes = () => fetchMock.mock.calls.filter(([, init]) => (init?.method ?? 'GET') !== 'GET');
  return { writes };
}

const more = () =>
  screen.findByRole('button', {
    name: messages.en.libraryPage.more.replace('{title}', 'Book 1'),
  });

const openDialog = async () => {
  await userEvent.click(await more());
  await userEvent.click(screen.getByRole('menuitem', { name: t.title }));
  return screen.findByRole('dialog');
};

const press = (name: string) =>
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));

// jsdom lacks what Radix calls.
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => {};

beforeEach(() => {
  toasts.error.mockReset();
  toasts.success.mockReset();
  window.localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('remove from library (card menu)', () => {
  it('archives the book and undoes it from the toast', async () => {
    const page = open();
    await openDialog();

    await press(t.archive);

    await screen.findByText(messages.en.libraryPage.emptyHeading);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(toasts.success).toHaveBeenCalledWith(t.archived, expect.anything());
    const options = toasts.success.mock.calls[0]?.[1] as { action: { onClick: () => void } };
    options.action.onClick();
    await more();
    expect(toasts.success).toHaveBeenCalledWith(t.restored);
    expect(page.writes()).toHaveLength(2);
  });

  it('deletes only after the second confirmation, which starts on Back', async () => {
    const page = open();
    await openDialog();

    await press(t.delete);

    expect(page.writes()).toHaveLength(0);
    expect(screen.getByRole('button', { name: t.back })).toHaveFocus();
    expect(screen.getByText(t.confirmBody.replace('{title}', 'Book 1'))).toBeVisible();

    await press(t.delete);

    await screen.findByText(messages.en.libraryPage.emptyHeading);
    expect(toasts.success).toHaveBeenCalledWith(t.deleted);
    expect(page.writes()).toHaveLength(1);
  });

  it('goes back to the first step without a request', async () => {
    const page = open();
    await openDialog();
    await press(t.delete);

    await press(t.back);

    expect(screen.getByRole('button', { name: t.archive })).toBeVisible();
    expect(page.writes()).toHaveLength(0);
  });

  it.each(['Escape', 'Cancel'])('closes on %s and returns the focus to the opener', async (way) => {
    const page = open();
    await openDialog();

    if (way === 'Escape') await userEvent.keyboard('{Escape}');
    else await press(t.cancel);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(async () => expect(await more()).toHaveFocus());
    expect(page.writes()).toHaveLength(0);
  });

  it('stays open and sends one request while it runs', async () => {
    const page = open({ archive: () => new Promise<Response>(() => {}) });
    await openDialog();

    await press(t.archive);
    await press(t.archive);
    await userEvent.keyboard('{Escape}');

    expect(screen.getByRole('dialog')).toHaveAttribute('aria-busy', 'true');
    expect(page.writes()).toHaveLength(1);
  });

  it.each([
    [500, 'INTERNAL_ERROR', t.errors.archive],
    [429, 'RATE_LIMITED', messages.en.common.rateLimited],
  ])('keeps the dialog open after a %i', async (code, name, message) => {
    open({ archive: () => problem(code, name) });
    await openDialog();

    await press(t.archive);

    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(message));
    expect(screen.getByRole('dialog')).toBeVisible();
  });

  it('keeps the confirmation open when the delete fails', async () => {
    open({ remove: () => problem(500, 'INTERNAL_ERROR') });
    await openDialog();
    await press(t.delete);

    await press(t.delete);

    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(t.errors.delete));
    expect(screen.getByRole('dialog', { name: t.confirmTitle })).toBeVisible();
  });

  it('closes when the book is already gone', async () => {
    open({ remove: () => problem(404, 'NOT_FOUND') });
    await openDialog();
    await press(t.delete);

    await press(t.delete);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(toasts.error).toHaveBeenCalledWith(messages.en.library.statusErrors.notFound);
  });
});
