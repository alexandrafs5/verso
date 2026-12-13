'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { AnnotationsTab } from '@/features/annotations/AnnotationsTab';
import { BackButton } from '@/components/shell/BackButton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState, ErrorState } from '@/components/verso';
import { ReviewTab } from '@/features/reviews/ReviewTab';
import { ApiError } from '@/lib/api-client';
import { BOOK_PAGE } from './book-detail-layout';
import { BookDetailSkeleton } from './BookDetailSkeleton';
import { BookHeader } from './BookHeader';
import { ReadingsTab } from './ReadingsTab';
import { SessionsTab } from './SessionsTab';
import { useBookDetail } from './use-book-detail';
import { useDocumentTitle } from '@/lib/use-document-title';

/** A missing, foreign or archived book, and an id that is no id, look the same (SPEC 28). */
const isMissing = (error: unknown): boolean =>
  error instanceof ApiError && (error.status === 404 || error.status === 400);

const TABS = ['annotations', 'sessions', 'readings', 'review'];
const asTab = (value: string | null) => (value && TABS.includes(value) ? value : 'annotations');

/** `?tab=` opens a tab, and the address follows the tab shown (SPEC 34). */
function useTab() {
  const params = useSearchParams();
  const requested = params.get('tab');
  const [tab, setTab] = useState(() => asTab(requested));
  const [seen, setSeen] = useState(requested);
  if (requested !== seen) {
    setSeen(requested);
    if (requested) setTab(asTab(requested));
  }
  const show = useCallback((next: string) => {
    setTab(next);
    window.history.replaceState(null, '', `${window.location.pathname}?tab=${next}`);
  }, []);
  // Once opened, the Review tab stays mounted: switching tabs must not lose a draft.
  const [reviewOpened, setReviewOpened] = useState(false);
  if (tab === 'review' && !reviewOpened) setReviewOpened(true);
  return { tab, show, reviewOpened, startWriting: params.get('write') === '1' };
}

/** S8 My book detail (SPEC 28): header, then the Annotations, Sessions, Readings and Review tabs. */
export function BookDetailPage({ userBookId }: { userBookId: string }) {
  const t = useTranslations('bookDetail');
  const router = useRouter();
  const book = useBookDetail(userBookId);
  useDocumentTitle(book.data?.title);
  const { tab, show, reviewOpened, startWriting } = useTab();
  const doneWriting = useCallback(() => show('review'), [show]);

  if (book.isPending) return <BookDetailSkeleton />;

  if (book.isError) {
    return (
      <div className={BOOK_PAGE}>
        <BackButton fallbackHref="/library" label={t('backLabel')} />
        {isMissing(book.error) ? (
          <EmptyState
            heading={t('notFoundHeading')}
            description={t('notFoundBody')}
            action={{ label: t('goToLibrary'), onClick: () => router.push('/library') }}
          />
        ) : (
          <ErrorState
            heading={t('errorHeading')}
            description={t('errorBody')}
            retryLabel={t('retry')}
            onRetry={() => void book.refetch()}
          />
        )}
      </div>
    );
  }

  return (
    <div className={BOOK_PAGE}>
      <BackButton fallbackHref="/library" label={t('backLabel')} />
      <BookHeader book={book.data} />
      <Tabs value={tab} onValueChange={show} className="mt-12">
        <TabsList aria-label={t('tabsLabel')} className="gap-5 sm:gap-7">
          <TabsTrigger value="annotations">{t('tabAnnotations')}</TabsTrigger>
          <TabsTrigger value="sessions">{t('tabSessions')}</TabsTrigger>
          <TabsTrigger value="readings">{t('tabReadings')}</TabsTrigger>
          <TabsTrigger value="review">{t('tabReview')}</TabsTrigger>
        </TabsList>
        <TabsContent value="annotations">
          <AnnotationsTab book={book.data} />
        </TabsContent>
        <TabsContent value="sessions">
          <SessionsTab book={book.data} />
        </TabsContent>
        <TabsContent value="readings">
          <ReadingsTab book={book.data} />
        </TabsContent>
        <TabsContent
          value="review"
          forceMount={reviewOpened || undefined}
          className="data-[state=inactive]:hidden"
        >
          <ReviewTab
            userBookId={book.data.userBookId}
            canReview={book.data.canReview}
            // A cached book may predate the finish: wait for the fresh one before deciding.
            startWriting={startWriting && (book.data.canReview || !book.isFetching)}
            onDoneWriting={doneWriting}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
