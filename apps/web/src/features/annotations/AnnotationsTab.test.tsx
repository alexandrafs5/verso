import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { Annotation, LibraryDetail } from '@verso/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { baseMe, json, mockApi, problem, renderWithProviders } from '../onboarding/test-utils';
import { AnnotationsTab } from './AnnotationsTab';

const t = messages.en.annotations;
const bookId = '0190f0f0-1234-7abc-8def-000000000001';
const path = `/api/v1/library/${bookId}/annotations`;
const at = '2026-05-01T10:00:00.000Z';

const book = {
  userBookId: bookId,
  edition: { pageCount: 300 },
  progress: { percentBp: 5000, unit: 'PAGES', style: 'PAGES', currentPage: 150, pageCount: 300 },
} as LibraryDetail;

const state = {
  visibility: 'INHERIT',
  effective: { visibility: 'PRIVATE', source: 'USER' },
  inherited: { visibility: 'PRIVATE', source: 'USER' },
} as const;

const annotation = (overrides: Partial<Annotation> = {}): Annotation => ({
  id: '0190f0f0-1234-7abc-8def-0000000000d1',
  type: 'HIGHLIGHT',
  page: 80,
  percentBp: 2667,
  text: 'A line to keep.',
  createdAt: at,
  updatedAt: at,
  notes: [
    {
      id: '0190f0f0-1234-7abc-8def-0000000000e1',
      body: 'My thought.',
      createdAt: at,
      updatedAt: at,
      ...state,
    },
  ],
  ...state,
  ...overrides,
});

function open(extra: Parameters<typeof mockApi>[0] = {}) {
  const fetchMock = mockApi({
    'GET /api/v1/me': () => json(baseMe),
    [`GET ${path}`]: () => json({ items: [annotation()], nextCursor: null }),
    ...extra,
  });
  renderWithProviders(<AnnotationsTab book={book} />);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe('S8 annotations tab (SPEC 32)', () => {
  it('shows a highlight with its page and notes, and a percent-only bookmark', async () => {
    open({
      [`GET ${path}`]: () =>
        json({
          items: [
            annotation(),
            annotation({
              id: '0190f0f0-1234-7abc-8def-0000000000d2',
              type: 'BOOKMARK',
              page: null,
              percentBp: 4000,
              text: null,
              notes: [],
            }),
          ],
          nextCursor: null,
        }),
    });
    expect(await screen.findByText('A line to keep.')).toBeVisible();
    expect(screen.getByText('p. 80')).toBeVisible();
    expect(screen.getByText('My thought.')).toBeVisible();
    expect(screen.getByText('40%')).toBeVisible();
  });

  it('loads the next page', async () => {
    const later = annotation({ id: '0190f0f0-1234-7abc-8def-0000000000d3', text: 'Later.' });
    open({
      [`GET ${path}`]: (_init, url) =>
        json(
          url.includes('cursor=next')
            ? { items: [later], nextCursor: null }
            : { items: [annotation()], nextCursor: 'next' },
        ),
    });
    await userEvent.click(await screen.findByRole('button', { name: t.loadMore }));
    expect(await screen.findByText('Later.')).toBeVisible();
  });

  it('shows the empty state', async () => {
    open({ [`GET ${path}`]: () => json({ items: [], nextCursor: null }) });
    expect(await screen.findByRole('heading', { name: t.empty })).toBeVisible();
  });

  it('shows an error with Retry', async () => {
    open({ [`GET ${path}`]: () => problem(500, 'INTERNAL_ERROR') });
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errorBody);
    expect(screen.getByRole('button', { name: messages.en.bookDetail.retry })).toBeVisible();
  });
});
