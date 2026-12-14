'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type RefObject, useRef, useState } from 'react';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { RatingInput } from '@/components/verso';
import { useSetRating } from '@/features/book-detail/use-book-detail';
import { useMe } from '@/features/me/use-me';
import { cn } from '@/lib/utils';
import { useFinishReading } from './use-finish-reading';

type FinishDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  book: { userBookId: string; title: string; rating?: number | null };
  returnFocusRef: RefObject<HTMLElement | null>;
};

/**
 * "Did you finish it?" (DESIGN S9). Yes finishes the book and a brass shimmer plays once; then an
 * unrated book asks for a rating, and every book offers a review (SPEC 34).
 */
export function FinishDialog(props: FinishDialogProps) {
  return props.open ? <FinishContent {...props} /> : null;
}

function FinishContent({ onOpenChange, book, returnFocusRef }: FinishDialogProps) {
  const t = useTranslations('logProgress');
  const tCommon = useTranslations('common');
  const finish = useFinishReading();
  const [done, setDone] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const ratingStyle = useMe().data?.settings.ratingStyle;
  const setRating = useSetRating(book.userBookId);
  const tRating = useTranslations('rating');
  // Only a book known to be unrated asks (SPEC 28).
  const [rated, setRated] = useState(false);
  const asksRating = !rated && book.rating === null && ratingStyle !== undefined;
  const pending = finish.isPending;
  const router = useRouter();
  /** The editor takes the focus, so it does not go back to the opener. */
  const writing = useRef(false);

  const writeReview = () => {
    writing.current = true;
    onOpenChange(false);
    router.push(`/library/${book.userBookId}?tab=review&write=1`);
  };

  const close = () => {
    if (!pending) onOpenChange(false);
  };
  const busy = { 'aria-disabled': pending, className: cn(focusRing, pending && 'opacity-50') };

  return (
    <Dialog open onOpenChange={(next) => !next && close()}>
      <DialogContent
        closeLabel={tCommon('close')}
        aria-busy={pending}
        className="max-w-[420px] justify-items-center gap-3.5 p-8 text-center"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (writing.current) return;
          // The book may have left this list: the focus then stays where the page puts it.
          returnFocusRef.current?.focus({ preventScroll: true });
        }}
      >
        <span aria-hidden="true" className="h-px w-10 bg-brass" />
        <DialogHeader className="items-center pr-0">
          <DialogTitle className="text-[30px]">
            {done ? t('finishDone') : t('finishTitle')}
          </DialogTitle>
          <DialogDescription className="text-[15px] break-words text-muted">
            {done ? t('finished') : t('finishBody', { title: book.title })}
          </DialogDescription>
        </DialogHeader>
        {done ? (
          <>
            <div
              aria-hidden="true"
              data-testid="finish-shimmer"
              className="brass-shimmer h-1.5 w-full rounded-full"
            />
            {asksRating && ratingStyle ? (
              <div className="grid gap-3">
                <p className="text-sm font-medium">{t('rateTitle')}</p>
                <RatingInput
                  value={picked}
                  style={ratingStyle}
                  onChange={setPicked}
                  labels={{
                    clear: tRating('clear'),
                    decrease: tRating('decrease'),
                    increase: tRating('increase'),
                    hint: tRating('hint'),
                    star: (count) => tRating('star', { count }),
                    slider: tRating('slider'),
                    field: tRating('field'),
                  }}
                />
                <DialogFooter>
                  <Button variant="ghost" onClick={() => setRated(true)}>
                    {t('rateSkip')}
                  </Button>
                  <Button
                    disabled={picked === null || setRating.isPending}
                    onClick={() => setRating.mutate(picked, { onSuccess: () => setRated(true) })}
                  >
                    {t('rateSave')}
                  </Button>
                </DialogFooter>
              </div>
            ) : (
              <DialogFooter className="mt-2.5 flex-row justify-center">
                <Button variant="ghost" onClick={() => onOpenChange(false)}>
                  {t('reviewLater')}
                </Button>
                <Button autoFocus onClick={writeReview}>
                  {t('writeReview')}
                </Button>
              </DialogFooter>
            )}
          </>
        ) : (
          <DialogFooter className="mt-2.5 flex-row justify-center">
            <Button
              variant="secondary"
              {...busy}
              className={cn(busy.className, 'h-11 bg-transparent px-[18px]')}
              onClick={close}
            >
              {t('finishNo')}
            </Button>
            <Button
              {...busy}
              className={cn(busy.className, 'h-11 px-[18px]')}
              onClick={() => {
                if (pending) return;
                finish.mutate(book.userBookId, { onSuccess: () => setDone(true) });
              }}
            >
              {t('finishYes')}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
