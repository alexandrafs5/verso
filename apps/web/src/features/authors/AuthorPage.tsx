'use client';

import type { WorkSummary } from '@verso/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { EmptyState, ErrorState } from '@/components/verso';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { BackButton } from '@/components/shell/BackButton';
import { isCatalogNotFound, isRateLimited } from '@/features/catalog/catalog-errors';
import { AuthorHeader } from './AuthorHeader';
import { AuthorWorksGrid } from './AuthorWorksGrid';
import { useAuthor } from './use-author';
import { useDocumentTitle } from '@/lib/use-document-title';

// The shell already pads and centers the content (max 1200px).
const PAGE = 'w-full';

function AuthorSkeleton() {
  return (
    <div className={PAGE}>
      <BackButton />
      <div aria-hidden="true" className="space-y-10">
        <div className="flex flex-col items-center gap-6 md:flex-row md:items-start">
          <Skeleton className="size-32 rounded-full md:size-40" />
          <div className="w-full flex-1 space-y-3">
            <Skeleton className="mx-auto h-10 w-1/2 md:mx-0" />
            <Skeleton className="mx-auto h-5 w-1/4 md:mx-0" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </div>
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-4 desktop:grid-cols-6">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i}>
              <Skeleton className="aspect-[2/3] w-full" />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Collections and omnibus volumes, closed until asked for (SPEC 62). */
function MoreWorks({ works }: { works: WorkSummary[] }) {
  const t = useTranslations('author');
  const [open, setOpen] = useState(false);
  const id = useId();

  if (works.length === 0) return null;

  return (
    <>
      <div id={id} className={open ? 'mt-6 md:mt-10' : undefined}>
        {open ? <AuthorWorksGrid works={works} /> : null}
      </div>
      <div className="mt-6 flex justify-center">
        <Button
          variant="secondary"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {open ? t('showLess') : t('showMore', { count: works.length })}
        </Button>
      </div>
    </>
  );
}

function AuthorView({ authorRef }: { authorRef: string }) {
  const t = useTranslations('author');
  const router = useRouter();
  const author = useAuthor(authorRef);
  useDocumentTitle(author.data?.name);

  if (author.isPending) return <AuthorSkeleton />;

  if (author.isError) {
    if (isCatalogNotFound(author.error)) {
      return (
        <div className={PAGE}>
          <BackButton />
          <EmptyState
            heading={t('notFoundHeading')}
            description={t('notFoundBody')}
            action={{ label: t('searchAgain'), onClick: () => router.push('/search') }}
          />
        </div>
      );
    }
    return (
      <div className={PAGE}>
        <BackButton />
        <ErrorState
          heading={t('errorHeading')}
          description={isRateLimited(author.error) ? t('rateLimited') : t('errorBody')}
          retryLabel={t('retry')}
          onRetry={() => void author.refetch()}
        />
      </div>
    );
  }

  return (
    <div className={PAGE}>
      <BackButton />
      <AuthorHeader author={author.data} />
      <section className="mt-12">
        <h2 className="mb-5 font-sans text-[13px] font-semibold tracking-[0.08em] text-muted uppercase">
          {t('worksHeading')}
        </h2>
        <AuthorWorksGrid works={author.data.works} />
        <MoreWorks works={author.data.moreWorks} />
      </section>
    </div>
  );
}

/** S5. Remounts per ref so the state of one author never leaks into the next. */
export function AuthorPage({ authorRef }: { authorRef: string }) {
  return <AuthorView key={authorRef} authorRef={authorRef} />;
}
