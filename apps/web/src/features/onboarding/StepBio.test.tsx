import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StepBio } from './StepBio';
import { baseMe, bodyOf, json, mockApi, problem, renderWithProviders, t } from './test-utils';

const ME = 'PATCH /api/v1/me';
const me = { ...baseMe, username: 'ana' };

afterEach(() => vi.unstubAllGlobals());

const field = () => screen.getByLabelText(t.bio.label);

describe('StepBio (step 3)', () => {
  it('shows a labelled field, the counter and Skip', () => {
    mockApi({});
    renderWithProviders(<StepBio me={me} onBack={vi.fn()} onNext={vi.fn()} />);
    expect(field().tagName).toBe('TEXTAREA');
    expect(screen.getByText('0 / 300')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.skip })).toBeInTheDocument();
  });

  it('saves the trimmed bio and moves on', async () => {
    const ui = userEvent.setup();
    const onNext = vi.fn();
    let body: unknown;
    mockApi({
      [ME]: (init) => {
        body = bodyOf(init);
        return json({ ...me, bio: 'I read at night.' });
      },
    });
    renderWithProviders(<StepBio me={me} onBack={vi.fn()} onNext={onNext} />);

    await ui.type(field(), '  I read at night.  ');
    await ui.click(screen.getByRole('button', { name: t.continue }));

    await waitFor(() => expect(onNext).toHaveBeenCalledOnce());
    expect(body).toEqual({ bio: 'I read at night.' });
  });

  it('moves on without a request when the field is left empty', async () => {
    const ui = userEvent.setup();
    const onNext = vi.fn();
    const fetchMock = mockApi({});
    renderWithProviders(<StepBio me={me} onBack={vi.fn()} onNext={onNext} />);

    await ui.click(screen.getByRole('button', { name: t.continue }));
    expect(onNext).toHaveBeenCalledOnce();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('Skip moves on without a request', async () => {
    const ui = userEvent.setup();
    const onNext = vi.fn();
    const fetchMock = mockApi({});
    renderWithProviders(<StepBio me={me} onBack={vi.fn()} onNext={onNext} />);

    await ui.click(screen.getByRole('button', { name: t.skip }));
    expect(onNext).toHaveBeenCalledOnce();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects more than 300 characters and sends nothing', async () => {
    const ui = userEvent.setup();
    const onNext = vi.fn();
    const fetchMock = mockApi({});
    renderWithProviders(<StepBio me={me} onBack={vi.fn()} onNext={onNext} />);

    await ui.click(field());
    await ui.paste('a'.repeat(301));
    await ui.click(screen.getByRole('button', { name: t.continue }));

    expect(screen.getByText(t.bio.invalid)).toBeInTheDocument();
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(onNext).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the save error and stays on the step when the request fails', async () => {
    const ui = userEvent.setup();
    const onNext = vi.fn();
    mockApi({ [ME]: () => problem(500, 'INTERNAL') });
    renderWithProviders(<StepBio me={me} onBack={vi.fn()} onNext={onNext} />);

    await ui.type(field(), 'Hello');
    await ui.click(screen.getByRole('button', { name: t.continue }));

    expect(await screen.findByText(t.saveFailed)).toBeInTheDocument();
    expect(onNext).not.toHaveBeenCalled();
  });

  it('clearing an existing bio saves null', async () => {
    const ui = userEvent.setup();
    const onNext = vi.fn();
    let body: unknown;
    mockApi({
      [ME]: (init) => {
        body = bodyOf(init);
        return json({ ...me, bio: null });
      },
    });
    renderWithProviders(<StepBio me={{ ...me, bio: 'Old' }} onBack={vi.fn()} onNext={onNext} />);

    await ui.clear(field());
    await ui.click(screen.getByRole('button', { name: t.continue }));

    await waitFor(() => expect(onNext).toHaveBeenCalledOnce());
    expect(body).toEqual({ bio: null });
  });
});
