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
import { ProfileSettings } from './ProfileSettings';

const toasts = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));
const refetch = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth-client', () => ({ useSession: () => ({ refetch }) }));

const t = messages.en.profileSettings;
const name = messages.en.onboarding.name;
const me = { ...baseMe, username: 'ana', bio: 'Old bio' };

function open(patch?: (body: unknown) => Response) {
  const sent: unknown[] = [];
  mockApi({
    'GET /api/v1/me': () => json(me),
    'GET /api/v1/usernames/*': () => json({ available: true }),
    'PATCH /api/v1/me': (init) => {
      const body = bodyOf(init) as object;
      sent.push(body);
      return patch ? patch(body) : json({ ...me, ...body });
    },
  });
  renderWithProviders(<ProfileSettings />);
  return sent;
}

beforeEach(() => {
  toasts.success.mockReset();
  refetch.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe('Settings: profile', () => {
  it('saves name, username and bio, and refreshes the top bar', async () => {
    const sent = open();
    const bio = await screen.findByLabelText(messages.en.onboarding.bio.label);
    await userEvent.clear(bio);
    await userEvent.click(screen.getByRole('button', { name: t.save }));
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith(t.saved));
    expect(sent).toEqual([{ name: 'Ana Garcia', username: 'ana', bio: null }]);
    expect(refetch).toHaveBeenCalled();
  });

  it('shows a taken username under the field', async () => {
    open(() => problem(409, 'USERNAME_TAKEN'));
    await screen.findByLabelText(name.usernameLabel);
    await userEvent.click(screen.getByRole('button', { name: t.save }));
    expect(await screen.findByText(name.availability.TAKEN)).toBeVisible();
    expect(toasts.success).not.toHaveBeenCalled();
  });

  it('keeps the draft and says so when the save fails', async () => {
    open(() => problem(500, 'INTERNAL_ERROR'));
    const field = await screen.findByLabelText(name.nameLabel);
    await userEvent.type(field, ' L');
    await userEvent.click(screen.getByRole('button', { name: t.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent(t.saveError);
    expect(field).toHaveValue('Ana Garcia L');
  });
});
