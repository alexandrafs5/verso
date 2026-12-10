'use client';

import { useTranslations } from 'next-intl';
import type { RefObject } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ApiError } from '@/lib/api-client';
import { useDeleteReview } from './use-review';

type DeleteReviewDialogProps = {
  userBookId: string;
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
};

/** Asks before the review is deleted. Mounted only while open. */
export function DeleteReviewDialog({
  userBookId,
  returnFocusRef,
  onClose,
}: DeleteReviewDialogProps) {
  const t = useTranslations('reviews.deleteDialog');
  const tCommon = useTranslations('common');
  const remove = useDeleteReview(userBookId);
  const pending = remove.isPending;

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent
        closeLabel={tCommon('close')}
        aria-busy={pending}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusRef.current?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('body')}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={() => !pending && onClose()}>
            {t('cancel')}
          </Button>
          <Button
            variant="destructive"
            aria-disabled={pending}
            onClick={() => {
              if (pending) return;
              remove.mutate(undefined, {
                onSuccess: onClose,
                onError: (error) => {
                  toast.error(
                    error instanceof ApiError && error.code === 'RATE_LIMITED'
                      ? tCommon('rateLimited')
                      : t('error'),
                  );
                  onClose();
                },
              });
            }}
          >
            {t('confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
