import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { baseMe, json, mockApi, renderWithProviders } from '../onboarding/test-utils';
import { AccountSettings } from './AccountSettings';

const toasts = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));
const auth = vi.hoisted(() => ({
  listAccounts: vi.fn(),
  changeEmail: vi.fn(),
  changePassword: vi.fn(),
  requestPasswordReset: vi.fn(),
  linkSocial: vi.fn(),
  unlinkAccount: vi.fn(),
}));
vi.mock('@/lib/auth-client', () => ({ authClient: auth }));

const t = messages.en.accountSettings;
const credential = { id: 'a1', providerId: 'credential' };
const google = { id: 'a2', providerId: 'google' };
const ok = { data: {}, error: null };

async function open(accounts: object[]) {
  auth.listAccounts.mockResolvedValue({ data: accounts, error: null });
  mockApi({ 'GET /api/v1/me': () => json(baseMe) });
  renderWithProviders(<AccountSettings />);
  await screen.findByRole('heading', { name: t.googleHeading });
}

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.unstubAllGlobals());

describe('Settings: account', () => {
  it('asks for the email change and says where to approve it', async () => {
    auth.changeEmail.mockResolvedValue(ok);
    await open([credential]);
    await userEvent.type(screen.getByLabelText(t.newEmail), 'New@Example.com');
    await userEvent.click(screen.getByRole('button', { name: t.changeEmail }));
    expect(await screen.findByText(t.emailSent.replace('{email}', baseMe.email))).toBeVisible();
    expect(auth.changeEmail).toHaveBeenCalledWith({
      newEmail: 'new@example.com',
      callbackURL: '/settings/account?emailLink=1',
    });
  });

  it('changes the password and ends the other sessions', async () => {
    auth.changePassword.mockResolvedValue(ok);
    await open([credential]);
    await userEvent.type(screen.getByLabelText(t.currentPassword), 'old password 1');
    await userEvent.type(
      screen.getByLabelText(messages.en.auth.resetPassword.newPassword),
      'new password 1',
    );
    await userEvent.type(
      screen.getByLabelText(messages.en.auth.resetPassword.confirmPassword),
      'new password 1',
    );
    await userEvent.click(screen.getByRole('button', { name: t.changePassword }));
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith(t.passwordChanged));
    expect(auth.changePassword).toHaveBeenCalledWith({
      currentPassword: 'old password 1',
      newPassword: 'new password 1',
      revokeOtherSessions: true,
    });
  });

  it('offers a set-password link and keeps Google when it is the only method', async () => {
    auth.requestPasswordReset.mockResolvedValue(ok);
    await open([google]);
    expect(screen.queryByLabelText(t.currentPassword)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.unlinkGoogle })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: t.emailLink }));
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith(t.checkInbox));
    expect(auth.requestPasswordReset).toHaveBeenCalledWith({
      email: baseMe.email,
      redirectTo: '/reset-password',
    });
  });

  it('unlinks Google, and asks to sign in again for an old session', async () => {
    auth.unlinkAccount.mockResolvedValue({
      data: null,
      error: { status: 403, code: 'SESSION_NOT_FRESH' },
    });
    await open([credential, google]);
    await userEvent.click(screen.getByRole('button', { name: t.unlinkGoogle }));
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.notFresh);
    expect(auth.unlinkAccount).toHaveBeenCalledWith({ accountId: 'a2' });
  });

  it('tells a good email link from a bad one', async () => {
    auth.listAccounts.mockResolvedValue({ data: [credential], error: null });
    mockApi({ 'GET /api/v1/me': () => json(baseMe) });
    renderWithProviders(<AccountSettings emailLink="failed" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(t.emailLinkFailed);
    expect(screen.queryByText(/Link confirmed/)).not.toBeInTheDocument();
  });

  it('links Google when it is not linked', async () => {
    auth.linkSocial.mockResolvedValue(ok);
    await open([credential]);
    await userEvent.click(screen.getByRole('button', { name: t.linkGoogle }));
    expect(auth.linkSocial).toHaveBeenCalledWith({
      provider: 'google',
      callbackURL: '/settings/account',
      errorCallbackURL: '/settings/account?linkError=1',
    });
  });
});
