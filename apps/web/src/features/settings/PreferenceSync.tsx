'use client';

import type { Settings } from '@verso/shared';
import { useRouter } from 'next/navigation';
import { useLocale } from 'next-intl';
import { useTheme } from 'next-themes';
import { useEffect } from 'react';
import { setLocale } from '@/i18n/actions';

/**
 * Applies the stored language and theme to this device (ARCHITECTURE §11: the user setting wins).
 * It is also how a change in Settings → Preferences takes effect. Renders nothing.
 */
export function PreferenceSync({ settings }: { settings: Settings }) {
  const { locale, theme } = settings;
  const current = useLocale();
  const router = useRouter();
  const { setTheme } = useTheme();

  useEffect(() => {
    setTheme(theme.toLowerCase());
  }, [theme, setTheme]);

  useEffect(() => {
    if (locale === current) return;
    // The language is read on the server from a cookie: set it, then render again.
    void setLocale(locale).then(() => router.refresh());
  }, [locale, current, router]);

  return null;
}
