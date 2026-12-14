'use client';

import { useTranslations } from 'next-intl';

/** Target of the skip link. It goes on `<main>`, with `tabIndex={-1}`. */
export const CONTENT_ID = 'content';

/** First Tab stop of a screen with a header: hidden until focused (WCAG 2.4.1, SPEC 60). */
export function SkipLink() {
  const t = useTranslations('shell');
  return (
    <a
      href={`#${CONTENT_ID}`}
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-(--radius-button) focus:border focus:border-border focus:bg-surface focus:px-4 focus:py-3 focus:text-sm focus:font-medium focus:text-foreground"
    >
      {t('skipToContent')}
    </a>
  );
}
