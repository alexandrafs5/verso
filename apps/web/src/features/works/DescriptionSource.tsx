'use client';

import type { WorkDetail } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { cn } from '@/lib/utils';

/** The link the licence of a Wikipedia text asks for (SPEC 63). Nothing for other descriptions. */
export function DescriptionSource({ source }: { source: WorkDetail['descriptionSource'] }) {
  const t = useTranslations('work');
  if (!source) return null;

  return (
    <p className="mt-2">
      <a
        href={source.url}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          'inline-flex min-h-11 items-center text-sm text-accent-text underline underline-offset-4 md:pointer-fine:min-h-0',
          focusRing,
        )}
      >
        {t('fromWikipedia')}
      </a>
    </p>
  );
}
