import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { Me } from '@verso/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  baseMe,
  bodyOf,
  json,
  mockApi,
  problem,
  renderWithProviders,
} from '../onboarding/test-utils';
import { PreferenceSync } from './PreferenceSync';
import { PreferencesSettings } from './PreferencesSettings';

const toasts = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));
const mocks = vi.hoisted(() => ({ setTheme: vi.fn(), setLocale: vi.fn(), refresh: vi.fn() }));
vi.mock('next-themes', () => ({ useTheme: () => ({ setTheme: mocks.setTheme }) }));
vi.mock('@/i18n/actions', () => ({ setLocale: mocks.setLocale }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));

const t = messages.en.preferences;

function open(patch?: () => Response) {
  const sent: unknown[] = [];
  let me: Me = structuredClone(baseMe);
  mockApi({
    'GET /api/v1/me': () => json(me),
    'PATCH /api/v1/me/settings': (init) => {
      const body = bodyOf(init) as Partial<Me['settings']>;
      sent.push(body);
      if (patch) return patch();
      me = { ...me, settings: { ...me.settings, ...body } };
      return json(me);
    },
  });
  renderWithProviders(<PreferencesSettings />);
  return sent;
}

const radio = (group: string, name: string) =>
  within(screen.getByRole('radiogroup', { name: group })).getByRole('radio', {
    name: new RegExp(`^${name}`),
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.setLocale.mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllGlobals());

describe('Settings: preferences', () => {
  it('saves theme, language and time zone at once', async () => {
    const sent = open();
    await screen.findByRole('radiogroup', { name: t.themeLabel });
    await userEvent.click(radio(t.themeLabel, t.themeDark));
    await waitFor(() => expect(radio(t.themeLabel, t.themeDark)).toBeChecked());
    await userEvent.click(radio(t.languageLabel, 'Español'));
    await waitFor(() => expect(radio(t.languageLabel, 'Español')).toBeChecked());
    await userEvent.selectOptions(screen.getByLabelText(t.timeZoneLabel), 'America/Hermosillo');
    await waitFor(() =>
      expect(sent).toEqual([
        { theme: 'DARK' },
        { locale: 'es' },
        { timeZone: 'America/Hermosillo' },
      ]),
    );
    expect(toasts.success).toHaveBeenCalledWith(t.saved);
  });

  it('keeps the old value and says so when the save fails', async () => {
    open(() => problem(500, 'INTERNAL_ERROR'));
    await screen.findByRole('radiogroup', { name: t.themeLabel });
    await userEvent.click(radio(t.themeLabel, t.themeDark));
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(t.saveError));
    expect(radio(t.themeLabel, t.themeSystem)).toBeChecked();
  });
});

describe('PreferenceSync', () => {
  it('applies the stored theme and leaves a matching language alone', () => {
    renderWithProviders(<PreferenceSync settings={{ ...baseMe.settings, theme: 'DARK' }} />);
    expect(mocks.setTheme).toHaveBeenCalledWith('dark');
    expect(mocks.setLocale).not.toHaveBeenCalled();
  });

  it('switches the language cookie and renders again when the stored one differs', async () => {
    renderWithProviders(<PreferenceSync settings={{ ...baseMe.settings, locale: 'es' }} />);
    expect(mocks.setLocale).toHaveBeenCalledWith('es');
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
  });
});
