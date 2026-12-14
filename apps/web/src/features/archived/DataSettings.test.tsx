import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { ArchivedItem } from '@verso/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { baseMe, json, mockApi, problem, renderWithProviders } from '../onboarding/test-utils';
import { DataSettings } from './DataSettings';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const toasts = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));

const t = messages.en.dataPage;
const id = (n: number) => `0190f0f0-1234-7abc-8def-${String(n).padStart(12, '0')}`;
const archivedBook = (n: number): ArchivedItem => ({
  userBookId: id(n),
  workRef: id(100 + n),
  title: `Book ${n}`,
  authors: ['Juan Rulfo'],
  coverUrl: null,
  archivedAt: '2026-03-04T05:06:07.000Z',
});

type Options = { books?: number[]; list?: () => Response; restore?: () => Response };

function open({ books = [1, 2], list, restore }: Options = {}) {
  const store = { books: books.map(archivedBook) };
  const drop = (n: number) => {
    store.books = store.books.filter((book) => book.userBookId !== id(n));
  };
  mockApi({
    'GET /api/v1/library/archived': () =>
      list ? list() : json({ items: store.books, nextCursor: null }),
    'GET /api/v1/me': () => json(baseMe),
    ...Object.fromEntries(
      books.flatMap((n) => [
        [
          `POST /api/v1/library/${id(n)}/restore`,
          () => {
            if (restore) return restore();
            drop(n);
            return json({
              userBookId: id(n),
              status: 'READ',
              readCount: 1,
              editionRef: 'ol:OL1M',
            });
          },
        ],
        [
          `DELETE /api/v1/library/${id(n)}`,
          () => {
            drop(n);
            return new Response(null, { status: 204 });
          },
        ],
      ]),
    ),
  });
  renderWithProviders(<DataSettings />);
}

const button = (name: string, n: number) =>
  screen.findByRole('button', { name: name.replace('{title}', `Book ${n}`) });

// jsdom lacks what Radix calls.
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => {};

beforeEach(() => {
  push.mockReset();
  toasts.error.mockReset();
  toasts.success.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe('Settings: archived books', () => {
  it('lists each book with its authors and archived date', async () => {
    open();

    const list = await screen.findByRole('list', { name: t.listLabel });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getAllByText(t.archivedOn.replace('{date}', 'Mar 4, 2026'))).toHaveLength(
      2,
    );
    expect(within(list).queryByRole('link')).not.toBeInTheDocument();
  });

  it('restores a book and moves the focus to the next row, then the heading', async () => {
    open();

    await userEvent.click(await button(t.restoreNamed, 1));

    await waitFor(async () => expect(await button(t.restoreNamed, 2)).toHaveFocus());
    expect(
      screen.queryByRole('button', { name: t.restoreNamed.replace('{title}', 'Book 1') }),
    ).not.toBeInTheDocument();
    expect(toasts.success).toHaveBeenCalledWith(messages.en.removeBook.restored);

    await userEvent.click(await button(t.restoreNamed, 2));

    expect(await screen.findByText(t.emptyHeading)).toBeVisible();
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: t.archivedHeading })).toHaveFocus(),
    );
  });

  it('deletes from the confirmation step and moves the focus', async () => {
    open();
    await userEvent.click(await button(t.deleteNamed, 2));
    const dialog = await screen.findByRole('dialog', { name: messages.en.removeBook.confirmTitle });
    expect(
      within(dialog).queryByRole('button', { name: messages.en.removeBook.archive }),
    ).not.toBeInTheDocument();

    await userEvent.click(
      within(dialog).getByRole('button', { name: messages.en.removeBook.delete }),
    );

    await waitFor(async () => expect(await button(t.restoreNamed, 1)).toHaveFocus());
    expect(
      screen.queryByRole('button', { name: t.restoreNamed.replace('{title}', 'Book 2') }),
    ).not.toBeInTheDocument();
  });

  it('offers the library when nothing is archived', async () => {
    open({ books: [] });

    await userEvent.click(await screen.findByRole('button', { name: t.goToLibrary }));

    expect(push).toHaveBeenCalledWith('/library');
  });

  it('can retry a failed load', async () => {
    let calls = 0;
    open({
      list: () =>
        calls++ === 0
          ? problem(500, 'INTERNAL_ERROR')
          : json({ items: [archivedBook(1)], nextCursor: null }),
    });

    await userEvent.click(await screen.findByRole('button', { name: messages.en.common.retry }));

    expect(await button(t.restoreNamed, 1)).toBeVisible();
  });

  it('keeps the row and says why when a restore fails', async () => {
    open({ restore: () => problem(500, 'INTERNAL_ERROR') });

    await userEvent.click(await button(t.restoreNamed, 1));

    await waitFor(() =>
      expect(toasts.error).toHaveBeenCalledWith(messages.en.removeBook.errors.restore),
    );
    expect(await button(t.restoreNamed, 1)).toBeVisible();
  });
});
