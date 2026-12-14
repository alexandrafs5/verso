'use client';

import { pickCoverTone } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { BookCover } from '@/components/verso';
import { workHref } from '@/features/catalog/hrefs';
import { LibraryControl } from '@/features/library/LibraryControl';
import { useWork } from '@/features/works/use-work';
import { useAuthorLine } from '@/lib/use-author-line';

type ManualBookSuccessProps = {
  workRef: string;
  editionRef: string;
  title: string;
  authors: string[];
  coverUrl: string | null;
  onAddAnother: () => void;
};

/** After saving (S14): the book is private; the user picks a status to put it in the library. */
export function ManualBookSuccess({
  workRef,
  editionRef,
  title,
  authors,
  coverUrl,
  onAddAnother,
}: ManualBookSuccessProps) {
  const t = useTranslations('manualBook');
  const authorLine = useAuthorLine();
  const work = useWork(workRef);

  return (
    <section
      aria-labelledby="manual-saved-heading"
      className="mx-auto flex max-w-xl flex-col items-center gap-6 rounded-(--radius-card) border border-border bg-surface p-6 text-center md:flex-row md:items-start md:text-left"
    >
      <BookCover
        title={title}
        author={authors[0]}
        coverUrl={coverUrl}
        coverAlt={t('coverAlt', { title })}
        tone={pickCoverTone(title)}
        size="lg"
      />
      <div className="flex min-w-0 flex-col items-center gap-3 md:items-start">
        <h1 id="manual-saved-heading" className="font-serif text-[30px] leading-[1.15] font-medium">
          {t('savedHeading')}
        </h1>
        <p className="font-serif text-xl">{title}</p>
        <p className="text-sm text-muted">{authorLine(authors)}</p>
        <p className="text-sm text-muted">{t('privateNote')}</p>
        {work.isPending ? (
          <Skeleton className="h-11 w-52 md:pointer-fine:h-10" />
        ) : (
          <LibraryControl
            workRef={workRef}
            editionRef={editionRef}
            title={title}
            libraryStatus={work.data?.libraryStatus ?? null}
          />
        )}
        <div className="flex flex-wrap items-center justify-center gap-3 md:justify-start">
          <Button asChild variant="secondary">
            <Link href={workHref(workRef)}>{t('goToBook')}</Link>
          </Button>
          <Button type="button" variant="ghost" onClick={onAddAnother}>
            {t('addAnother')}
          </Button>
        </div>
      </div>
    </section>
  );
}
