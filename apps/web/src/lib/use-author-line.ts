'use client';

import { useTranslations } from 'next-intl';

/** Catalog works can list a hundred contributors: the rest become a count. */
export const AUTHORS_SHOWN = 3;

export function useAuthorLine() {
  const t = useTranslations('common');
  return (names: string[]): string => {
    const shown = names.slice(0, AUTHORS_SHOWN).join(', ');
    const rest = names.length - AUTHORS_SHOWN;
    return rest > 0 ? t('authorsAndMore', { names: shown, count: rest }) : shown;
  };
}
