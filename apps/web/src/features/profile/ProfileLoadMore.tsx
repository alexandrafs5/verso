'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

type ProfileLoadMoreProps = {
  hasMore: boolean;
  loading: boolean;
  failed: boolean;
  onLoadMore: () => void;
};

/** The next page of a profile tab, or the retry of a failed one. Loaded rows stay. */
export function ProfileLoadMore({ hasMore, loading, failed, onLoadMore }: ProfileLoadMoreProps) {
  const t = useTranslations('profile');
  const tCommon = useTranslations('common');

  return (
    <>
      <div role="status" className="sr-only">
        {loading ? t('loadingMore') : ''}
      </div>
      {failed ? (
        <p role="alert" className="mt-6 text-center text-sm text-danger">
          {t('loadMoreError')}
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
            {loading ? t('loadingMore') : failed ? tCommon('retry') : t('loadMore')}
          </Button>
        </div>
      ) : null}
    </>
  );
}
