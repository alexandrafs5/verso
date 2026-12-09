import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../onboarding/test-utils';
import { SettingsShell } from './SettingsShell';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, back: vi.fn() }),
  usePathname: () => '/settings/tags',
}));

describe('SettingsShell', () => {
  it('marks the current section and offers to go back', async () => {
    renderWithProviders(<SettingsShell>content</SettingsShell>);

    expect(
      screen.getByRole('heading', { level: 1, name: messages.en.settings.title }),
    ).toBeVisible();
    const link = screen.getByRole('link', { name: messages.en.tagsPage.title });
    expect(link).toHaveAttribute('href', '/settings/tags');
    expect(link).toHaveAttribute('aria-current', 'page');
    const data = screen.getByRole('link', { name: messages.en.dataPage.title });
    expect(data).toHaveAttribute('href', '/settings/data');
    expect(data).not.toHaveAttribute('aria-current');
    await userEvent.click(screen.getByRole('button', { name: messages.en.common.back }));
    // The test window has no history behind it.
    expect(push).toHaveBeenCalledWith('/home');
  });
});
