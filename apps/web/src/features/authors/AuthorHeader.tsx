'use client';

import type { AuthorDetail } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Synopsis } from '@/features/works/Synopsis';
import { authorInitials } from './author-utils';

function AuthorPhoto({ author }: { author: Pick<AuthorDetail, 'name' | 'photoUrl'> }) {
  const t = useTranslations('author');
  // Remember which URL failed so a new URL gets a fresh attempt.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(author.photoUrl) && author.photoUrl !== failedUrl;

  return showImage ? (
    <img
      src={author.photoUrl as string}
      alt={t('photoAlt', { name: author.name })}
      onError={() => setFailedUrl(author.photoUrl)}
      className="size-28 shrink-0 rounded-full bg-border object-cover"
    />
  ) : (
    <div
      role="img"
      aria-label={t('photoAlt', { name: author.name })}
      className="flex size-28 shrink-0 items-center justify-center rounded-full bg-(--tag-tobacco) font-serif text-[46px] font-medium text-(--cover-ink)"
    >
      <span aria-hidden="true">{authorInitials(author.name)}</span>
    </div>
  );
}

/** "1917–1986", "1917–" when only the birth is known, null otherwise. */
function useLifeSpan(author: Pick<AuthorDetail, 'birthYear' | 'deathYear'>): string | null {
  const t = useTranslations('author');
  if (author.birthYear === null) return null;
  return author.deathYear === null
    ? t('lifeSpanBorn', { birth: author.birthYear })
    : t('lifeSpan', { birth: author.birthYear, death: author.deathYear });
}

export function AuthorHeader({ author }: { author: AuthorDetail }) {
  const t = useTranslations('author');
  const lifeSpan = useLifeSpan(author);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-7">
        <AuthorPhoto author={author} />
        <div className="min-w-0">
          <h1 className="font-serif text-4xl leading-[1.05] font-medium break-words md:text-[56px] md:leading-[1.05]">
            {author.name}
          </h1>
          <p className="mt-1.5 text-[15px] text-muted">
            {[lifeSpan, t('worksCount', { count: author.works.length })]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </div>
      {author.bio ? (
        <section aria-label={t('biographyLabel')} className="mt-7">
          <Synopsis
            className="max-w-[680px]"
            text={author.bio}
            readMoreLabel={t('readMore')}
            readLessLabel={t('readLess')}
          />
        </section>
      ) : null}
    </div>
  );
}
