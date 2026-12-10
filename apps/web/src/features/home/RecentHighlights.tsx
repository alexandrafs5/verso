'use client';

import type { HomeHighlight } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { usePositionLabel } from '@/features/annotations/use-position-label';
import { cn } from '@/lib/utils';
import { SectionLabel } from './SectionLabel';

/** The latest highlights, each linking to its book (SPEC 35). */
export function RecentHighlights({ highlights }: { highlights: HomeHighlight[] }) {
  const t = useTranslations('home.highlights');
  const positionLabel = usePositionLabel();

  return (
    <section aria-labelledby="home-highlights">
      <SectionLabel id="home-highlights" className="mb-5">
        {t('heading')}
      </SectionLabel>
      {highlights.length === 0 ? (
        <p className="text-muted">{t('empty')}</p>
      ) : (
        <ul className="flex max-w-[820px] flex-col gap-7">
          {highlights.map((highlight) => (
            <li key={highlight.id} className="min-w-0 border-l-2 border-brass pl-5">
              <blockquote className="line-clamp-4 font-serif text-[20px] leading-snug break-words whitespace-pre-wrap italic md:text-[22px]">
                {highlight.text}
              </blockquote>
              <Link
                href={`/library/${highlight.userBookId}`}
                className={cn(
                  'mt-1 inline-flex min-h-11 items-center text-[13px] break-words text-muted underline-offset-4 hover:text-accent-text hover:underline md:min-h-8',
                  focusRing,
                )}
              >
                {highlight.title} · {positionLabel(highlight)}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
