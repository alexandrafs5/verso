'use client';

import type { Visibility } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, LockToggle } from '@/components/verso';
import { useLibraryFormat } from '@/features/library/library-format';
import { ApiError } from '@/lib/api-client';
import { DeleteReviewDialog } from './DeleteReviewDialog';
import { ReviewEditor } from './ReviewEditor';
import { useReview, useSaveReview } from './use-review';

type ReviewTabProps = {
  userBookId: string;
  /** False until a read is finished or abandoned: no new review then. */
  canReview: boolean;
  /** Opens the editor of a book without a review (the finish dialog). Used once. */
  startWriting: boolean;
  onDoneWriting: () => void;
};

/** The Review tab of S8: the one review of the book (SPEC 34). */
export function ReviewTab({ userBookId, canReview, startWriting, onDoneWriting }: ReviewTabProps) {
  const t = useTranslations('reviews');
  const tTop = useTranslations('bookDetail');
  const tCommon = useTranslations('common');
  const format = useLibraryFormat();
  const query = useReview(userBookId);
  const lock = useSaveReview(userBookId);
  /** Set while the editor is open; `publish` starts it on Public. */
  const [editor, setEditor] = useState<{ publish?: boolean } | null>(null);
  const [deleting, setDeleting] = useState(false);
  /** The button to go back to: "Write a review" or "Edit", whichever is on screen. */
  const main = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  const returnFocus = useMemo(
    () => ({
      get current(): HTMLElement | null {
        return main.current;
      },
    }),
    [],
  );
  const focusMain = useCallback((node: HTMLButtonElement | null) => {
    main.current = node;
    if (node && refocus.current) {
      refocus.current = false;
      node.focus({ preventScroll: true });
    }
  }, []);

  // Adjusted while rendering: the request becomes editor state, so it outlives the address.
  if (startWriting && canReview && editor === null && query.data && !query.data.review) {
    setEditor({});
  }
  const loaded = query.data !== undefined;
  useEffect(() => {
    if (!startWriting || !loaded) return;
    // With a review there is no editor to take the focus the finish dialog let go.
    main.current?.focus({ preventScroll: true });
    onDoneWriting();
  }, [startWriting, loaded, onDoneWriting]);

  if (query.isPending) {
    return (
      <>
        <p role="status" className="sr-only">
          {t('loading')}
        </p>
        <div aria-hidden="true" className="mt-4 space-y-3">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-32 w-full" />
        </div>
      </>
    );
  }

  if (query.isError && !query.data) {
    return (
      <ErrorState
        heading={t('heading')}
        description={t('errorBody')}
        retryLabel={tTop('retry')}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const review = query.data.review;
  const closeEditor = () => {
    refocus.current = true;
    setEditor(null);
  };

  if (editor) {
    const visibility: Visibility = editor.publish ? 'PUBLIC' : (review?.visibility ?? 'PRIVATE');
    return (
      <section aria-label={t('heading')}>
        <ReviewEditor
          userBookId={userBookId}
          initial={{
            body: review?.body ?? '',
            visibility,
            containsSpoilers: review?.containsSpoilers ?? null,
          }}
          onClose={closeEditor}
        />
      </section>
    );
  }

  if (!review) {
    return (
      <section aria-label={t('heading')}>
        <div className="flex flex-col items-start gap-1.5 py-12 md:py-16">
          <h3 className="text-[26px] leading-tight break-words">{t('empty')}</h3>
          <p className="mb-3 text-[15px] break-words text-muted">
            {t(canReview ? 'emptyBody' : 'lockedBody')}
          </p>
          {canReview ? (
            <Button ref={focusMain} onClick={() => setEditor({})}>
              {t('write')}
            </Button>
          ) : null}
        </div>
      </section>
    );
  }

  const isPrivate = review.visibility === 'PRIVATE';
  const value = t(isPrivate ? 'lock.private' : 'lock.public');
  const toggle = () => {
    // Publishing goes through the editor, where the spoiler question is asked.
    if (isPrivate) return setEditor({ publish: true });
    if (lock.isPending) return;
    lock.mutate(
      { body: review.body, visibility: 'PRIVATE', containsSpoilers: review.containsSpoilers },
      {
        onError: (error) =>
          toast.error(
            error instanceof ApiError && error.code === 'RATE_LIMITED'
              ? tCommon('rateLimited')
              : t('lock.error'),
          ),
      },
    );
  };

  return (
    <section aria-label={t('heading')} className="mt-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
        <LockToggle
          visibility={review.visibility}
          label={value}
          tooltip={t('lock.tooltip', { value })}
          onToggle={toggle}
          className="-ml-2"
        />
        {review.containsSpoilers ? <span>{t('spoilers')}</span> : null}
        <span>{t('edited', { date: format.day(review.updatedAt) })}</span>
      </div>
      <p className="mt-3 text-base leading-relaxed break-words whitespace-pre-wrap">
        {review.body}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button ref={focusMain} variant="secondary" onClick={() => setEditor({})}>
          {t('edit')}
        </Button>
        <Button variant="ghost" onClick={() => setDeleting(true)}>
          {t('delete')}
        </Button>
      </div>
      {deleting ? (
        <DeleteReviewDialog
          userBookId={userBookId}
          returnFocusRef={returnFocus}
          onClose={() => {
            refocus.current = true;
            setDeleting(false);
          }}
        />
      ) : null}
    </section>
  );
}
