'use client';

import { type WorkSummary, pickCoverTone } from '@verso/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { BackButton } from '@/components/shell/BackButton';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { BookCover, ErrorState } from '@/components/verso';
import { ApiError } from '@/lib/api-client';
import { useAuthorLine } from '@/lib/use-author-line';
import { AdminGate } from './AdminGate';
import { MergePanel } from './MergePanel';
import { ReviewDialog, type ReviewDecision } from './ReviewDialog';
import {
  useAdminManualBook,
  useApproveManualBook,
  useMergeManualBook,
  useRejectManualBook,
} from './use-admin-manual-books';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[12px] tracking-wide text-muted uppercase">{label}</dt>
      <dd className="mt-0.5 text-[15px] break-words">{children}</dd>
    </div>
  );
}

function BookDetail({ workRef }: { workRef: string }) {
  const t = useTranslations('admin');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const format = useFormatter();
  const authorLine = useAuthorLine();
  const query = useAdminManualBook(workRef);
  const approve = useApproveManualBook(workRef);
  const reject = useRejectManualBook(workRef);
  const merge = useMergeManualBook(workRef);
  const [target, setTarget] = useState<WorkSummary | null>(null);
  const [decision, setDecision] = useState<ReviewDecision | null>(null);

  if (query.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-4">
        <p role="status" className="sr-only">
          {t('detail.loading')}
        </p>
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }
  if (query.isError) {
    const gone = query.error instanceof ApiError && query.error.status === 404;
    return gone ? (
      <div role="alert" className="flex flex-col items-center gap-2 py-12 text-center">
        <h2 className="text-[26px]">{t('detail.notFoundTitle')}</h2>
        <p className="text-[15px] text-muted">{t('detail.notFoundBody')}</p>
        <Button asChild variant="secondary" className="mt-3">
          <Link href="/admin">{t('detail.backToQueue')}</Link>
        </Button>
      </div>
    ) : (
      <ErrorState
        heading={t('detail.errorTitle')}
        description={t('errorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const book = query.data;
  const none = t('detail.none');
  const creator = book.creator ? (book.creator.username ?? book.creator.name) : t('unknownReader');
  const pending = approve.isPending || reject.isPending || merge.isPending;
  const rejected = book.reviewStatus === 'REJECTED';

  const fail = (error: unknown) => {
    setDecision(null);
    if (error instanceof ApiError && error.code === 'REVIEW_NOT_PENDING') {
      toast.error(t('errors.alreadyReviewed'));
      router.replace('/admin');
    } else if (error instanceof ApiError && error.code === 'MERGE_TARGET_INVALID') {
      toast.error(t('errors.targetInvalid'));
      setTarget(null);
    } else if (error instanceof ApiError && error.code === 'RATE_LIMITED') {
      toast.error(tCommon('rateLimited'));
    } else {
      toast.error(t('errors.actionFailed'));
    }
  };
  const done = (message: string) => {
    toast.success(message);
    router.replace('/admin');
  };

  const confirm = () => {
    if (!decision) return;
    if (decision.kind === 'approve') {
      approve.mutate(undefined, { onSuccess: () => done(t('toast.approved')), onError: fail });
    } else if (decision.kind === 'reject') {
      reject.mutate(undefined, { onSuccess: () => done(t('toast.rejected')), onError: fail });
    } else if (target) {
      merge.mutate(
        { targetWorkRef: target.ref },
        { onSuccess: () => done(t('toast.merged')), onError: fail },
      );
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-start gap-3">
        <h1 className="font-serif text-[30px] leading-[1.15] font-medium break-words">
          {book.title}
        </h1>
        {rejected ? (
          <span className="mt-2 rounded-(--radius-chip) border border-border px-2 py-0.5 text-[12px] text-muted">
            {t('detail.rejected')}
          </span>
        ) : null}
      </div>
      <div className="mt-6 grid grid-cols-1 gap-8 md:grid-cols-2">
        <div className="flex flex-col gap-6">
          <div className="flex gap-4">
            <BookCover
              size="md"
              title={book.title}
              author={book.authors[0]}
              coverUrl={book.coverUrl}
              coverAlt={t('coverAlt', { title: book.title })}
              tone={pickCoverTone(book.title)}
              className="shrink-0"
            />
            <dl className="flex min-w-0 flex-col gap-3">
              <Field label={t('detail.authors')}>{authorLine(book.authors)}</Field>
              <Field label={t('detail.addedBy')}>
                {creator} · {format.dateTime(new Date(book.createdAt), { dateStyle: 'medium' })}
              </Field>
              <Field label={t('detail.holders')}>{book.userCount}</Field>
            </dl>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            <Field label={t('detail.year')}>{book.firstPublishYear ?? none}</Field>
            <Field label={t('detail.isbn')}>{book.isbn13 ?? none}</Field>
            <Field label={t('detail.publisher')}>{book.publisher ?? none}</Field>
            <Field label={t('detail.pages')}>{book.pageCount ?? none}</Field>
            <Field label={t('detail.language')}>{book.language ?? none}</Field>
            <Field label={t('detail.genres')}>
              {book.genres.length > 0 ? book.genres.join(', ') : none}
            </Field>
            <Field label={t('detail.series')}>
              {book.series
                ? book.series.position === null
                  ? t('detail.seriesNoPosition', { name: book.series.name })
                  : t('detail.seriesValue', {
                      name: book.series.name,
                      position: book.series.position,
                    })
                : none}
            </Field>
          </dl>
          <div>
            <h2 className="text-[12px] tracking-wide text-muted uppercase">
              {t('detail.description')}
            </h2>
            <p className="mt-0.5 text-[15px] break-words whitespace-pre-line">
              {book.description ?? none}
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-6">
          <MergePanel selected={target} onSelect={setTarget} />
          <section aria-labelledby="decision-heading" className="flex flex-col gap-3">
            <h2 id="decision-heading" className="text-[20px] font-medium">
              {t('actions.heading')}
            </h2>
            <div className="flex flex-wrap gap-3">
              {rejected ? null : (
                <>
                  <Button onClick={() => setDecision({ kind: 'approve' })}>
                    {t('actions.approve')}
                  </Button>
                  <Button variant="secondary" onClick={() => setDecision({ kind: 'reject' })}>
                    {t('actions.reject')}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={target === null}
                    onClick={() =>
                      target &&
                      setDecision({
                        kind: 'merge',
                        targetTitle: target.title,
                        userCount: book.userCount,
                      })
                    }
                  >
                    {t('actions.merge')}
                  </Button>
                </>
              )}
            </div>
          </section>
        </div>
      </div>
      {decision ? (
        <ReviewDialog
          title={book.title}
          decision={decision}
          pending={pending}
          onConfirm={confirm}
          onClose={() => setDecision(null)}
        />
      ) : null}
    </>
  );
}

/** S16, the detail: one pending manual book and the three decisions (SPEC 51). */
export function AdminBookPage({ workRef }: { workRef: string }) {
  const t = useTranslations('admin');
  return (
    <AdminGate>
      <div className="mx-auto w-full max-w-[1000px] px-4 py-6 md:px-10 md:py-10">
        <BackButton fallbackHref="/admin" label={t('detail.back')} />
        <BookDetail workRef={workRef} />
      </div>
    </AdminGate>
  );
}
