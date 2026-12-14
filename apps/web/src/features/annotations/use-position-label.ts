'use client';

import type { Annotation } from '@verso/shared';
import { useTranslations } from 'next-intl';

/** "p. 80", or the percentage for a book without pages. */
export function usePositionLabel() {
  const t = useTranslations('annotations');
  return ({ page, percentBp }: Pick<Annotation, 'page' | 'percentBp'>): string =>
    page === null
      ? t('percent', { percent: Math.round((percentBp ?? 0) / 100) })
      : t('page', { page });
}
