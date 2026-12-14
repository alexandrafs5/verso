'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

type LoadMoreProps = {
  /** Books on screen. */
  count: number;
  hasMore: boolean;
  loading: boolean;
  failed: boolean;
  onLoadMore: () => void;
};

/** The next page of the library, or the retry of a failed one. Loaded books stay. */
export function LoadMore({ count, hasMore, loading, failed, onLoadMore }: LoadMoreProps) {
  const t = useTranslations();

  return (
    <>
      <div role="status" className="sr-only">
        {loading ? t('libraryPage.loadingMore') : t('plurals.books', { count })}
      </div>
      {failed ? (
        <p role="alert" className="mt-6 text-center text-sm text-danger">
          {t('libraryPage.loadMoreError')}
        </p>
      ) : null}
      {hasMore ? (
        <div className="mt-6 flex justify-center">
          {/* aria-disabled keeps keyboard focus while the request runs. */}
          <Button
            variant="secondary"
            aria-disabled={loading}
            onClick={() => {
              if (!loading) onLoadMore();
            }}
          >
            {loading
              ? t('libraryPage.loadingMore')
              : failed
                ? t('common.retry')
                : t('libraryPage.loadMore')}
          </Button>
        </div>
      ) : null}
    </>
  );
}
