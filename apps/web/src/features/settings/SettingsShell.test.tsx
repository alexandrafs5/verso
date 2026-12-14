import { screen } from '@testing-library/react';
import { messages } from '@verso/i18n';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../onboarding/test-utils';
import { SettingsShell } from './SettingsShell';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  usePathname: () => '/settings/tags',
}));

describe('SettingsShell', () => {
  it('marks the current section', () => {
    renderWithProviders(<SettingsShell>content</SettingsShell>);

    expect(
      screen.getByRole('heading', { level: 1, name: messages.en.settings.title }),
    ).toBeVisible();
    const link = screen.getByRole('link', { name: messages.en.tagsPage.title });
    expect(link).toHaveAttribute('href', '/settings/tags');
    expect(link).toHaveAttribute('aria-current', 'page');
    const goal = screen.getByRole('link', { name: messages.en.goalPage.title });
    expect(goal).toHaveAttribute('href', '/settings/goal');
    expect(goal).not.toHaveAttribute('aria-current');
    const privacy = screen.getByRole('link', { name: messages.en.privacyPage.title });
    expect(privacy).toHaveAttribute('href', '/settings/privacy');
    expect(privacy).not.toHaveAttribute('aria-current');
    const data = screen.getByRole('link', { name: messages.en.dataPage.title });
    expect(data).toHaveAttribute('href', '/settings/data');
    expect(data).not.toHaveAttribute('aria-current');
  });
});
