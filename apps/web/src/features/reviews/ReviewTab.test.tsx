import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { Review } from '@verso/shared';
import { useCallback, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  baseMe,
  bodyOf,
  json,
  mockApi,
  problem,
  renderWithProviders,
} from '../onboarding/test-utils';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ReviewTab } from './ReviewTab';

const toasts = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));

const t = messages.en.reviews;
const bookId = '0190f0f0-1234-7abc-8def-000000000001';
const path = `/api/v1/library/${bookId}/review`;
const at = '2026-05-01T10:00:00.000Z';

const review = (overrides: Partial<Review> = {}): Review => ({
  body: 'Worth it.',
  visibility: 'PRIVATE',
  containsSpoilers: null,
  createdAt: at,
  updatedAt: at,
  ...overrides,
});

type TabProps = { asked: boolean; canReview: boolean; onDone: () => void };

/** As on S8: once the request is used, the address and so the prop drop it. */
function Tab({ asked, canReview, onDone }: TabProps) {
  const [startWriting, setStartWriting] = useState(asked);
  const done = useCallback(() => {
    onDone();
    setStartWriting(false);
  }, [onDone]);
  return (
    <ReviewTab
      userBookId={bookId}
      canReview={canReview}
      startWriting={startWriting}
      onDoneWriting={done}
    />
  );
}

function open(extra: Parameters<typeof mockApi>[0] = {}, startWriting = false, canReview = true) {
  const onDoneWriting = vi.fn();
  const fetchMock = mockApi({
    'GET /api/v1/me': () => json(baseMe),
    [`GET ${path}`]: () => json({ review: null }),
    ...extra,
  });
  renderWithProviders(
    <TooltipProvider>
      <Tab asked={startWriting} canReview={canReview} onDone={onDoneWriting} />
    </TooltipProvider>,
  );
  return { fetchMock, onDoneWriting };
}

const saved = (value: Review | null) => ({ [`GET ${path}`]: () => json({ review: value }) });
const textbox = () => screen.findByRole('textbox', { name: t.form.label });
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const radio = (name: string) => screen.getByRole('radio', { name });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('S8 review tab (SPEC 34)', () => {
  it('offers no new review before a read ends', async () => {
    open({}, false, false);
    expect(await screen.findByText(t.lockedBody)).toBeVisible();
    expect(screen.queryByRole('button', { name: t.write })).not.toBeInTheDocument();
  });

  it('keeps an existing review editable whatever the history', async () => {
    open(saved(review()), false, false);
    expect(await screen.findByRole('button', { name: t.edit })).toBeVisible();
  });

  it('starts empty and saves a first review as private', async () => {
    const { fetchMock } = open({
      [`PUT ${path}`]: () => json({ review: review({ body: 'Great book' }) }),
    });
    await userEvent.click(await screen.findByRole('button', { name: t.write }));
    expect(radio(t.form.private)).toBeChecked();
    await userEvent.type(await textbox(), 'Great book');
    await click(t.form.save);

    expect(await screen.findByText('Great book')).toBeVisible();
    expect(bodyOf(fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')?.[1])).toEqual({
      body: 'Great book',
      visibility: 'PRIVATE',
      containsSpoilers: null,
    });
    expect(screen.getByRole('button', { name: t.edit })).toHaveFocus();
  });

  it('does not publish without the spoiler answer', async () => {
    const { fetchMock } = open({
      [`PUT ${path}`]: () =>
        json({ review: review({ visibility: 'PUBLIC', containsSpoilers: true }) }),
    });
    await userEvent.click(await screen.findByRole('button', { name: t.write }));
    await userEvent.type(await textbox(), 'Worth it.');
    await userEvent.click(radio(t.form.public));
    expect(radio(t.form.yes)).not.toBeChecked();
    expect(radio(t.form.no)).not.toBeChecked();
    await click(t.form.save);
    expect(await screen.findByRole('alert')).toHaveTextContent(t.form.spoilersRequired);
    expect(radio(t.form.yes)).toHaveFocus();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);

    await userEvent.click(radio(t.form.yes));
    await click(t.form.save);
    expect(await screen.findByText(t.spoilers)).toBeVisible();
  });

  it('keeps the typed text when the save fails', async () => {
    open({ [`PUT ${path}`]: () => problem(500, 'INTERNAL_ERROR') });
    await userEvent.click(await screen.findByRole('button', { name: t.write }));
    await userEvent.type(await textbox(), 'Kept');
    await click(t.form.save);
    expect(await screen.findByRole('alert')).toHaveTextContent(t.form.error);
    expect(await textbox()).toHaveValue('Kept');
  });

  it('makes a public review private at once, and toasts a failure', async () => {
    const published = review({ visibility: 'PUBLIC', containsSpoilers: false });
    const { fetchMock } = open({
      ...saved(published),
      [`PUT ${path}`]: () => problem(500, 'INTERNAL_ERROR'),
    });
    await userEvent.click(await screen.findByRole('button', { name: t.lock.public }));
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(t.lock.error));
    expect(
      bodyOf(fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')?.[1]),
    ).toMatchObject({ visibility: 'PRIVATE' });
    expect(screen.getByRole('button', { name: t.lock.public })).toBeVisible();
  });

  it('opens the editor on Public when the lock publishes', async () => {
    open(saved(review()));
    await userEvent.click(await screen.findByRole('button', { name: t.lock.private }));
    expect(radio(t.form.public)).toBeChecked();
    expect(await textbox()).toHaveValue('Worth it.');
  });

  it('deletes after asking', async () => {
    open({ ...saved(review()), [`DELETE ${path}`]: () => new Response(null, { status: 204 }) });
    await userEvent.click(await screen.findByRole('button', { name: t.delete }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: t.deleteDialog.confirm }),
    );
    expect(await screen.findByText(t.empty)).toBeVisible();
  });

  it('opens the editor when asked to write, and consumes the request', async () => {
    const { onDoneWriting } = open({}, true);
    expect(await textbox()).toHaveValue('');
    expect(onDoneWriting).toHaveBeenCalled();
    await click(t.form.cancel);
    expect(screen.getByRole('button', { name: t.write })).toHaveFocus();
  });

  it('consumes the request to write when a review already exists', async () => {
    const { onDoneWriting } = open(saved(review()), true);
    expect(await screen.findByRole('button', { name: t.edit })).toHaveFocus();
    expect(onDoneWriting).toHaveBeenCalled();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('preselects the stored spoiler answer on edit', async () => {
    open(saved(review({ visibility: 'PUBLIC', containsSpoilers: false })));
    await userEvent.click(await screen.findByRole('button', { name: t.edit }));
    expect(radio(t.form.no)).toBeChecked();
  });

  it('offers a retry when the load fails', async () => {
    open({ [`GET ${path}`]: () => problem(500, 'INTERNAL_ERROR') });
    expect(await screen.findByRole('button', { name: messages.en.bookDetail.retry })).toBeVisible();
  });
});
