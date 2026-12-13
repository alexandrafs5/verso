'use client';

import type { ImportReviewItem, ResolveImportItemBody } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/verso';
import { LoadMore } from '@/features/library/LoadMore';
import { ApiError } from '@/lib/api-client';
import { FindBookDialog } from './FindBookDialog';
import { useResolveItem, useReviewItems } from './use-import';

export function ReviewList({ jobId }: { jobId: string }) {
  const t = useTranslations('importPage');
  const tCommon = useTranslations('common');
  const review = useReviewItems(jobId);
  const root = useRef<HTMLDivElement>(null);
  const items = review.data?.pages.flatMap((page) => page.items) ?? [];

  if (review.isPending) {
    return (
      <div className="mt-10 flex flex-col gap-4">
        <p role="status" className="sr-only">
          {t('summary.listLoading')}
        </p>
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-16 w-full" />
        ))}
      </div>
    );
  }
  if (!review.data) {
    return (
      <ErrorState
        heading={t('summary.listErrorHeading')}
        description={t('errorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void review.refetch()}
      />
    );
  }

  /** The resolved row takes the focus with it: move it to the row that follows, else the list. */
  const focusAfter = (id: string) => {
    const index = items.findIndex((item) => item.id === id);
    const next = items[index + 1] ?? items[index - 1];
    requestAnimationFrame(() => {
      const row = next
        ? root.current?.querySelector<HTMLElement>(`[data-item="${next.id}"] button`)
        : null;
      (row ?? root.current)?.focus({ preventScroll: true });
    });
  };

  return (
    <div ref={root} tabIndex={-1} className="outline-none">
      {items.length === 0 && !review.hasNextPage ? (
        <p className="mt-8 text-[15px] text-muted">{t('summary.matched')}</p>
      ) : (
        <>
          <h2 className="mt-11 text-[20px] font-medium">{t('summary.reviewHeading')}</h2>
          <p className="mt-1.5 text-sm text-muted">{t('summary.reviewHelp')}</p>
          <ul aria-label={t('summary.listLabel')} className="mt-2">
            {items.map((item) => (
              <ReviewRow key={item.id} jobId={jobId} item={item} onResolved={focusAfter} />
            ))}
          </ul>
        </>
      )}
      <LoadMore
        count={items.length}
        hasMore={review.hasNextPage}
        loading={review.isFetchingNextPage}
        failed={review.isFetchNextPageError}
        onLoadMore={() => void review.fetchNextPage()}
      />
    </div>
  );
}

type ReviewRowProps = {
  jobId: string;
  item: ImportReviewItem;
  onResolved: (itemId: string) => void;
};

function ReviewRow({ jobId, item, onResolved }: ReviewRowProps) {
  const t = useTranslations('importPage.review');
  const tCommon = useTranslations('common');
  const resolve = useResolveItem(jobId);
  const [finding, setFinding] = useState(false);
  const findButton = useRef<HTMLButtonElement>(null);
  const pending = resolve.isPending;

  // `mutateAsync`: the row is gone once the list reloads, and the callbacks of `mutate` with it.
  const run = async (body: ResolveImportItemBody) => {
    if (pending) return;
    try {
      const { outcome } = await resolve.mutateAsync({ itemId: item.id, body });
      setFinding(false);
      if (outcome === 'ALREADY_IN_LIBRARY') toast.success(t('already'));
      else toast.success(body.action === 'MANUAL' ? t('kept') : t('added'));
      onResolved(item.id);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : null;
      // Resolved in another tab: reload the list, which takes the row away.
      if (code === 'IMPORT_ITEM_ALREADY_RESOLVED') void resolve.reload();
      toast.error(code === 'RATE_LIMITED' ? tCommon('rateLimited') : t('failed'));
    }
  };

  return (
    <li
      data-item={item.id}
      aria-busy={pending}
      className="flex flex-col gap-3 border-b border-border py-4 md:flex-row md:items-center md:gap-4"
    >
      <div className="min-w-0 flex-1">
        <p className="font-serif text-[21px] leading-tight break-words">{item.title}</p>
        <p className="text-[13px] break-words text-muted tabular-nums">
          {[
            t('meta', { author: item.author, shelf: item.shelf }),
            item.isbn ? t('isbn', { isbn: item.isbn }) : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {item.reason === 'PROVIDER_UNAVAILABLE' ? (
          <p className="text-[13px] text-muted">{t('unavailable')}</p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {/* aria-disabled keeps keyboard focus while the request runs and when it fails. */}
        <Button
          ref={findButton}
          size="sm"
          className="aria-disabled:opacity-50"
          aria-disabled={pending}
          aria-label={t('findNamed', { title: item.title })}
          onClick={() => {
            if (!pending) setFinding(true);
          }}
        >
          {t('find')}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className="aria-disabled:opacity-50"
          aria-disabled={pending}
          aria-label={t('keepNamed', { title: item.title })}
          onClick={() => void run({ action: 'MANUAL' })}
        >
          {t('keep')}
        </Button>
      </div>
      {finding ? (
        <FindBookDialog
          title={item.title}
          pending={pending}
          onClose={() => setFinding(false)}
          onPick={(workRef) => void run({ action: 'PICK', workRef })}
          returnFocusRef={findButton}
        />
      ) : null}
    </li>
  );
}
