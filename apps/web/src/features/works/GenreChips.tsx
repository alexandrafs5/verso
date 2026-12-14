'use client';

import { mapWorkGenres } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { searchHref } from '@/features/search/search-href';
import { cn } from '@/lib/utils';

/**
 * Chips for the subjects of a work (SPEC 18): a genre of the fixed list gets its translated
 * label, and a work whose subjects match none shows its first raw subjects as written.
 * Renders nothing only when the work has no usable subject.
 */
export function GenreChips({ genres }: { genres: string[] }) {
  const t = useTranslations('genres');
  const tw = useTranslations('work');
  const chips = mapWorkGenres(genres);
  if (chips.length === 0) return null;

  return (
    <ul aria-label={tw('genresLabel')} className="flex flex-wrap gap-2">
      {chips.map((chip) => (
        <li key={chip.slug ?? chip.subject}>
          <Link
            href={searchHref('', chip.subject)}
            className={cn(
              'inline-flex h-6 items-center justify-center pointer-coarse:h-11 pointer-coarse:min-w-11 rounded-(--radius-chip) border border-border px-2 text-xs text-muted transition-colors hover:border-muted hover:text-foreground',
              focusRing,
            )}
          >
            {chip.slug ? t(chip.slug) : chip.subject}
          </Link>
        </li>
      ))}
    </ul>
  );
}
