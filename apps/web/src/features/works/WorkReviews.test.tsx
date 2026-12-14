import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, mockApi, problem, renderWithProviders } from '../onboarding/test-utils';
import { WorkReviews } from './WorkReviews';

const PATH = 'GET /api/v1/works/ol%3AOL1W/reviews';

const review = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `0190f0f0-1234-7abc-8def-0123456789a${n}`,
  author: { username: `reader${n}`, name: `Reader ${n}`, image: null },
  rating: 80,
  body: `Body of review ${n}`,
  containsSpoilers: false,
  createdAt: '2026-03-01T10:00:00.000Z',
  updatedAt: '2026-03-01T10:00:00.000Z',
  ...extra,
});

afterEach(() => vi.unstubAllGlobals());

describe('WorkReviews', () => {
  it('shows the author linked to the profile, the date and the text', async () => {
    mockApi({ [PATH]: () => json({ items: [review(1)], nextCursor: null }) });
    renderWithProviders(<WorkReviews workRef="ol:OL1W" />);

    expect(await screen.findByRole('heading', { name: 'Reader 1' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Reader 1' })).toHaveAttribute('href', '/u/reader1');
    expect(screen.getByText('Body of review 1')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Reviews' })).toBeVisible();
  });

  it('hides a spoiler review until Show is pressed', async () => {
    mockApi({
      [PATH]: () => json({ items: [review(1, { containsSpoilers: true })], nextCursor: null }),
    });
    renderWithProviders(<WorkReviews workRef="ol:OL1W" />);

    expect(await screen.findByText('This review contains spoilers')).toBeVisible();
    expect(screen.queryByText('Body of review 1')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByText('Body of review 1')).toBeVisible();
  });

  it('shows the empty state', async () => {
    mockApi({ [PATH]: () => json({ items: [], nextCursor: null }) });
    renderWithProviders(<WorkReviews workRef="ol:OL1W" />);
    expect(await screen.findByText('No reviews yet')).toBeVisible();
  });

  it('shows the error state and retries', async () => {
    let calls = 0;
    mockApi({
      [PATH]: () =>
        ++calls === 1 ? problem(500, 'INTERNAL') : json({ items: [review(1)], nextCursor: null }),
    });
    renderWithProviders(<WorkReviews workRef="ol:OL1W" />);

    expect(await screen.findByText('We could not load the reviews')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Body of review 1')).toBeVisible();
  });

  it('loads the next page with the cursor and keeps the first rows', async () => {
    const fetchMock = mockApi({
      [PATH]: (_init, url) =>
        url.includes('cursor=next')
          ? json({ items: [review(2)], nextCursor: null })
          : json({ items: [review(1)], nextCursor: 'next' }),
    });
    renderWithProviders(<WorkReviews workRef="ol:OL1W" />);

    await screen.findByText('Body of review 1');
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Body of review 2')).toBeVisible();
    expect(screen.getByText('Body of review 1')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('cursor=next'))).toBe(true);
  });
});
