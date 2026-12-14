'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { focusRing } from '@/components/shell/nav';
import { CollapsibleText } from '@/features/annotations/CollapsibleText';
import { cn } from '@/lib/utils';

/** The text of a public review. A spoiler review stays hidden until the reader asks (S3, S11). */
export function SpoilerGatedText({
  text,
  containsSpoilers,
}: {
  text: string;
  containsSpoilers: boolean;
}) {
  const t = useTranslations('profile');
  const [shown, setShown] = useState(false);

  if (containsSpoilers && !shown) {
    return (
      <p className="flex flex-wrap items-center gap-x-3 text-muted">
        {t('spoilers')}
        <button
          type="button"
          aria-expanded={false}
          onClick={() => setShown(true)}
          className={cn(
            'inline-flex min-h-11 items-center text-sm font-medium text-accent-text underline-offset-4 hover:underline pointer-coarse:min-w-11 md:pointer-fine:min-h-8',
            focusRing,
          )}
        >
          {t('showSpoilers')}
        </button>
      </p>
    );
  }
  return <CollapsibleText text={text} />;
}
