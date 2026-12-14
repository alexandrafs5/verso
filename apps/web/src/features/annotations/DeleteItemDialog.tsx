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
import { useDeleteItem } from './use-annotations';

export type Deletion =
  { kind: 'annotation'; id: string; type: 'HIGHLIGHT' | 'BOOKMARK' } | { kind: 'note'; id: string };

type DeleteItemDialogProps = {
  userBookId: string;
  item: Deletion;
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
};

/** Asks before a highlight, a bookmark or a note is deleted. Mounted only while open. */
export function DeleteItemDialog({
  userBookId,
  item,
  returnFocusRef,
  onClose,
}: DeleteItemDialogProps) {
  const t = useTranslations('annotations.deleteDialog');
  const tCommon = useTranslations('common');
  const remove = useDeleteItem(userBookId);
  const pending = remove.isPending;
  const title =
    item.kind === 'note'
      ? 'noteTitle'
      : item.type === 'HIGHLIGHT'
        ? 'highlightTitle'
        : 'bookmarkTitle';

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent
        closeLabel={tCommon('close')}
        aria-busy={pending}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // The button is gone after a delete: the focus then stays where the page puts it.
          returnFocusRef.current?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <DialogTitle>{t(title)}</DialogTitle>
          <DialogDescription>
            {t(item.kind === 'note' ? 'noteBody' : 'annotationBody')}
          </DialogDescription>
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
              remove.mutate(
                { kind: item.kind, id: item.id },
                {
                  onSuccess: onClose,
                  onError: (error) => {
                    toast.error(
                      error instanceof ApiError && error.code === 'RATE_LIMITED'
                        ? tCommon('rateLimited')
                        : t('error'),
                    );
                    onClose();
                  },
                },
              );
            }}
          >
            {t('confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
