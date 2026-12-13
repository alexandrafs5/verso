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
import { DeleteAccountSettings } from './DeleteAccountSettings';

const signOut = vi.hoisted(() => vi.fn());
vi.mock('@/features/auth/sign-out', () => ({ signOutAndLeave: signOut }));

const t = messages.en.deleteAccount;
const me = { ...baseMe, username: 'ana' };
const label = t.confirmLabel.replace('{username}', 'ana');

function open(remove: () => Response) {
  const sent: unknown[] = [];
  mockApi({
    'GET /api/v1/me': () => json(me),
    'DELETE /api/v1/me': (init) => {
      sent.push(bodyOf(init));
      return remove();
    },
  });
  renderWithProviders(<DeleteAccountSettings />);
  return sent;
}

beforeEach(() => signOut.mockReset());
afterEach(() => vi.unstubAllGlobals());

describe('Settings: delete account', () => {
  it('stays off until the username is typed, then deletes and leaves', async () => {
    const sent = open(() => new Response(null, { status: 204 }));
    const field = await screen.findByLabelText(label);
    const button = screen.getByRole('button', { name: t.submit });
    await userEvent.type(field, 'an');
    expect(button).toBeDisabled();
    await userEvent.type(field, 'a');
    await userEvent.click(button);
    await waitFor(() => expect(signOut).toHaveBeenCalledWith('/'));
    expect(sent).toEqual([{ username: 'ana' }]);
  });

  it('says so and stays when it fails', async () => {
    open(() => problem(500, 'INTERNAL_ERROR'));
    await userEvent.type(await screen.findByLabelText(label), 'ana');
    await userEvent.click(screen.getByRole('button', { name: t.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent(t.failed);
    expect(signOut).not.toHaveBeenCalled();
  });
});
