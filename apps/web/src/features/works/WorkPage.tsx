'use client';

import { pickCoverTone, pickDefaultEdition } from '@verso/shared';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useAuthorLine } from '@/lib/use-author-line';
import { useRef, useState } from 'react';
import { BookCover } from '@/components/verso';
import { EmptyState, ErrorState } from '@/components/verso';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { BackButton } from '@/components/shell/BackButton';
import { isCatalogNotFound, isRateLimited } from '@/features/catalog/catalog-errors';
import { LibraryControl } from '@/features/library/LibraryControl';
import { RemoveFromLibrary } from '@/features/library/RemoveFromLibrary';
import { useChangeEdition } from '@/features/library/use-change-edition';
import { EditionLine } from './EditionLine';
import { EditionSelectorDialog } from './EditionSelectorDialog';
import { pickDescription } from './edition-utils';
import { useWork } from './use-work';
import { useWorkEditions } from './use-work-editions';
import { WorkReviews } from './WorkReviews';
import { WorkInfo } from './WorkInfo';
import { useDocumentTitle } from '@/lib/use-document-title';

// The shell already pads and centers the content (max 1200px).
const PAGE = 'w-full';
const LAYOUT = 'grid items-start gap-7 md:grid-cols-[260px_minmax(0,1fr)] md:gap-14';

function WorkSkeleton() {
  return (
    <div className={PAGE}>
      <BackButton />
      <div aria-hidden="true" className={LAYOUT}>
        <Skeleton className="mx-auto aspect-[2/3] w-48 md:mx-0 md:w-64" />
        <div className="space-y-4">
          <Skeleton className="h-10 w-3/4" />
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-5 w-1/2" />
          {/* The add to library control. */}
          <Skeleton className="h-11 w-52 md:pointer-fine:h-10" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
    </div>
  );
}

function WorkView({ workRef }: { workRef: string }) {
  const t = useTranslations('work');
  const authorLine = useAuthorLine();
  const locale = useLocale();
  const router = useRouter();
  const work = useWork(workRef);
  useDocumentTitle(work.data?.title);
  const editions = useWorkEditions(workRef);
  // The edition on screen. For a book in the library the choice is also saved.
  const [selectedRef, setSelectedRef] = useState<string | null>(null);
  const [selectorOpen, setSelectorOpen] = useState(false);
  const changeRef = useRef<HTMLButtonElement>(null);
  const changeEdition = useChangeEdition();

  if (work.isPending) return <WorkSkeleton />;

  if (work.isError) {
    if (isCatalogNotFound(work.error)) {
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
          description={isRateLimited(work.error) ? t('rateLimited') : t('errorBody')}
          retryLabel={t('retry')}
          onRetry={() => void work.refetch()}
        />
      </div>
    );
  }

  const data = work.data;
  const editionList = editions.data ?? [];
  // The edition picked here, else the saved one (SPEC 20), else the default (SPEC 18).
  const defaultEdition = pickDefaultEdition(editionList, locale);
  const picked = editionList.find((item) => item.ref === selectedRef);
  const saved = editionList.find((item) => item.ref === data.libraryStatus?.editionRef);
  const edition = picked ?? saved ?? defaultEdition;
  // The work cover is what search shows, so it stays until the user picks an edition. A book in
  // the library shows its saved edition, as the library screen does. An edition without a cover
  // gets the generated one, never the cover of something else.
  const coverEdition = picked ?? saved;

  const selectEdition = (ref: string) => {
    setSelectedRef(ref);
    const status = data.libraryStatus;
    if (!status || ref === status.editionRef) return;
    changeEdition.mutate(
      { userBookId: status.userBookId, editionRef: ref },
      // Back to the saved edition, so the page never shows one that was not kept.
      { onError: () => setSelectedRef(null) },
    );
  };
  const authors = authorLine(data.authors.map((author) => author.name));

  return (
    <div className={PAGE}>
      <BackButton />
      <div className={LAYOUT}>
        <BookCover
          size="lg"
          title={data.title}
          author={authors || undefined}
          coverUrl={coverEdition ? coverEdition.coverUrl : data.coverUrl}
          coverAlt={t('coverAlt', { title: data.title })}
          tone={pickCoverTone(data.title)}
          hero
          className="mx-auto w-[168px] md:mx-0 md:w-[260px]"
        />
        <WorkInfo
          work={data}
          description={pickDescription(data.description, editionList, locale)}
          librarySlot={
            <RemoveFromLibrary
              title={data.title}
              libraryStatus={data.libraryStatus}
              // The edition on screen stays when the book stops being saved.
              onRemoveStart={() => {
                if (edition) setSelectedRef(edition.ref);
              }}
            >
              <LibraryControl
                workRef={data.ref}
                aliases={[workRef]}
                title={data.title}
                libraryStatus={data.libraryStatus}
                editionRef={edition?.ref}
              />
            </RemoveFromLibrary>
          }
          editionSlot={
            edition ? (
              <EditionLine
                edition={edition}
                // One change at a time.
                onChange={() => {
                  if (!changeEdition.isPending) setSelectorOpen(true);
                }}
                changeRef={changeRef}
              />
            ) : editions.isPending ? (
              // Same height as the edition line, so the info column does not jump.
              <Skeleton aria-hidden="true" className="h-8 w-2/3" />
            ) : editions.isError ? (
              <p
                role="alert"
                className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted"
              >
                {t('editionsError')}
                <Button variant="secondary" size="sm" onClick={() => void editions.refetch()}>
                  {t('retry')}
                </Button>
              </p>
            ) : null
          }
        />
      </div>
      <WorkReviews workRef={workRef} />
      {edition ? (
        <EditionSelectorDialog
          open={selectorOpen}
          onOpenChange={setSelectorOpen}
          editions={editionList}
          selectedRef={edition.ref}
          onSelect={selectEdition}
          saves={data.libraryStatus !== null}
          returnFocusRef={changeRef}
        />
      ) : null}
    </div>
  );
}

/** S3. Remounts per ref so the selected edition never leaks between works. */
export function WorkPage({ workRef }: { workRef: string }) {
  return <WorkView key={workRef} workRef={workRef} />;
}
