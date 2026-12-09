import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { LibraryStatus } from '@verso/shared';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, mockApi, problem, renderWithProviders } from '../onboarding/test-utils';
import { LibraryControl } from './LibraryControl';

const toasts = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));

const t = messages.en.removeBook;
const USER_BOOK = '0190f0f0-1234-7abc-8def-0123456789ab';
const stored: LibraryStatus = {
  userBookId: USER_BOOK,
  status: 'READ',
  readCount: 1,
  editionRef: 'ol:OL1M',
};

/** The control, over a parent that learns the stored status once the restore went through. */
function open(restore?: () => Response) {
  const saved: { show?: () => void } = {};
  function Harness() {
    const [status, setStatus] = useState<LibraryStatus | null>(null);
    saved.show = () => setStatus(stored);
    return <LibraryControl workRef="ol:OL1W" title="Pedro Páramo" libraryStatus={status} />;
  }
  const fetchMock = mockApi({
    'POST /api/v1/library': () =>
      json(
        {
          type: 'about:blank',
          title: 'Conflict',
          status: 409,
          code: 'BOOK_ARCHIVED',
          userBookId: USER_BOOK,
        },
        409,
      ),
    [`POST /api/v1/library/${USER_BOOK}/restore`]: () => restore?.() ?? json(stored),
  });
  renderWithProviders(<Harness />);
  return { fetchMock, saved };
}

const addButton = () =>
  screen.getByRole('button', {
    name: messages.en.library.wantToReadFor.replace('{title}', 'Pedro Páramo'),
  });
const press = (name: string) =>
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));

beforeEach(() => {
  toasts.error.mockReset();
  toasts.success.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe('adding an archived book', () => {
  it('offers to restore it, without an error toast', async () => {
    const { saved } = open();
    await userEvent.click(addButton());

    expect(await screen.findByRole('dialog', { name: t.restoreTitle })).toBeVisible();
    expect(screen.getByText(t.restoreBody.replace('{title}', 'Pedro Páramo'))).toBeVisible();
    expect(toasts.error).not.toHaveBeenCalled();

    await press(t.restore);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(toasts.success).toHaveBeenCalledWith(t.restored);
    saved.show?.();
    expect(await screen.findByText(messages.en.status.READ)).toBeVisible();
  });

  it('changes nothing on cancel and returns the focus to the add button', async () => {
    const { fetchMock } = open();
    await userEvent.click(addButton());
    await screen.findByRole('dialog');

    await press(t.cancel);

    await waitFor(() => expect(addButton()).toHaveFocus());
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('stays open when the restore fails', async () => {
    open(() => problem(500, 'INTERNAL_ERROR'));
    await userEvent.click(addButton());
    await screen.findByRole('dialog');

    await press(t.restore);

    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(t.errors.restore));
    expect(screen.getByRole('dialog')).toBeVisible();
  });
});
