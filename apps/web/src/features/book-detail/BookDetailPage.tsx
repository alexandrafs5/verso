'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { AnnotationsTab } from '@/features/annotations/AnnotationsTab';
import { BackButton } from '@/components/shell/BackButton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState, ErrorState } from '@/components/verso';
import { ApiError } from '@/lib/api-client';
import { BOOK_PAGE } from './book-detail-layout';
import { BookDetailSkeleton } from './BookDetailSkeleton';
import { BookHeader } from './BookHeader';
import { ReadingsTab } from './ReadingsTab';
import { SessionsTab } from './SessionsTab';
import { useBookDetail } from './use-book-detail';

/** A missing, foreign or archived book, and an id that is no id, look the same (SPEC 28). */
const isMissing = (error: unknown): boolean =>
  error instanceof ApiError && (error.status === 404 || error.status === 400);

/** S8 My book detail (SPEC 28): header, then the Annotations, Sessions and Readings tabs. */
export function BookDetailPage({ userBookId }: { userBookId: string }) {
  const t = useTranslations('bookDetail');
  const router = useRouter();
  const book = useBookDetail(userBookId);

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
      <Tabs defaultValue="annotations" className="mt-12">
        <TabsList aria-label={t('tabsLabel')} className="gap-7">
          <TabsTrigger value="annotations">{t('tabAnnotations')}</TabsTrigger>
          <TabsTrigger value="sessions">{t('tabSessions')}</TabsTrigger>
          <TabsTrigger value="readings">{t('tabReadings')}</TabsTrigger>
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
      </Tabs>
    </div>
  );
}
