import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  baseMe,
  bodyOf,
  json,
  mockApi,
  problem,
  renderWithProviders,
} from '../onboarding/test-utils';
import { GoalSettings } from './GoalSettings';

const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));

const t = messages.en.goalPage;
const YEAR = new Date().getFullYear();

type Routes = Parameters<typeof mockApi>[0];

function open(status: { targetBooks: number | null; finished: number }, routes: Routes = {}) {
  const fetchMock = mockApi({
    'GET /api/v1/me': () => json(baseMe),
    [`GET /api/v1/me/goals/${YEAR}`]: () => json({ year: YEAR, ...status }),
    ...routes,
  });
  renderWithProviders(<GoalSettings />);
  return fetchMock;
}

const field = () => screen.findByRole('spinbutton', { name: t.inputLabel });
const save = () => screen.getByRole('button', { name: t.save });

beforeEach(() => {
  toasts.success.mockReset();
  toasts.error.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe('GoalSettings', () => {
  it('announces the load before the field shows', () => {
    mockApi({
      'GET /api/v1/me': () => new Promise<Response>(() => {}),
    });
    renderWithProviders(<GoalSettings />);

    expect(screen.getByRole('status')).toHaveTextContent(t.loading);
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  });

  it('shows the heading, the year and the saved target', async () => {
    open({ targetBooks: 12, finished: 3 });

    expect(await field()).toHaveValue(12);
    expect(screen.getByRole('heading', { name: t.title })).toBeVisible();
    expect(screen.getByText(t.intro.replace('{year}', String(YEAR)))).toBeVisible();
    expect(save()).toBeDisabled();
  });

  it('starts empty without a goal and asks for a number', async () => {
    open({ targetBooks: null, finished: 0 });

    expect(await field()).toHaveValue(null);
    expect(screen.getByText(t.hint.empty)).toBeVisible();
    expect(save()).toBeDisabled();
  });

  it('updates the hint while typing', async () => {
    const ui = userEvent.setup();
    open({ targetBooks: null, finished: 2 });
    const input = await field();

    await ui.type(input, '2');
    expect(screen.getByText('You’ve already read 2 books this year.')).toBeVisible();

    await ui.clear(input);
    await ui.type(input, '30');
    expect(screen.getByText(/^28 more to go/)).toBeVisible();
  });

  it.each(['0', '1000', '2.5', '-3'])('rejects %s and blocks saving', async (typed) => {
    const ui = userEvent.setup();
    const fetchMock = open({ targetBooks: 5, finished: 0 });
    const input = await field();

    await ui.clear(input);
    await ui.type(input, typed);

    expect(screen.getByText(t.invalid)).toBeVisible();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(save()).toBeDisabled();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
  });

  it('saves the draft, shows a toast and keeps the value', async () => {
    const ui = userEvent.setup();
    let saved: number | null = null;
    let body: unknown;
    open(
      { targetBooks: null, finished: 0 },
      {
        [`PUT /api/v1/me/goals/${YEAR}`]: (init) => {
          body = bodyOf(init);
          saved = 24;
          return json({ year: YEAR, targetBooks: 24 });
        },
        [`GET /api/v1/me/goals/${YEAR}`]: () =>
          json({ year: YEAR, targetBooks: saved, finished: 0 }),
      },
    );
    const input = await field();

    await ui.type(input, '24');
    await ui.click(save());

    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith(t.saved));
    expect(body).toEqual({ targetBooks: 24 });
    await waitFor(() => expect(save()).toBeDisabled());
    expect(input).toHaveValue(24);
  });

  it('submits with Enter', async () => {
    const ui = userEvent.setup();
    const put = vi.fn(() => json({ year: YEAR, targetBooks: 8 }));
    open({ targetBooks: 5, finished: 0 }, { [`PUT /api/v1/me/goals/${YEAR}`]: put });
    const input = await field();

    await ui.clear(input);
    await ui.type(input, '8{Enter}');

    await waitFor(() => expect(put).toHaveBeenCalledOnce());
  });

  it('keeps the draft and shows an inline error when the save fails', async () => {
    const ui = userEvent.setup();
    open(
      { targetBooks: 5, finished: 0 },
      { [`PUT /api/v1/me/goals/${YEAR}`]: () => problem(500, 'INTERNAL') },
    );
    const input = await field();

    await ui.clear(input);
    await ui.type(input, '9');
    await ui.click(save());

    expect(await screen.findByRole('alert')).toHaveTextContent(t.saveFailed);
    expect(input).toHaveValue(9);
    expect(toasts.success).not.toHaveBeenCalled();
  });

  it('shows an error with retry when the goal does not load', async () => {
    const ui = userEvent.setup();
    let fail = true;
    open(
      { targetBooks: 7, finished: 0 },
      {
        [`GET /api/v1/me/goals/${YEAR}`]: () =>
          fail ? problem(500, 'INTERNAL') : json({ year: YEAR, targetBooks: 7, finished: 0 }),
      },
    );

    expect(await screen.findByText(t.errorHeading)).toBeVisible();
    fail = false;
    await ui.click(screen.getByRole('button', { name: messages.en.common.retry }));

    expect(await field()).toHaveValue(7);
  });
});
