'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export type ReviewDecision =
  | { kind: 'approve' }
  | { kind: 'reject' }
  | { kind: 'merge'; targetTitle: string; userCount: number };

type ReviewDialogProps = {
  title: string;
  decision: ReviewDecision;
  pending: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

/** Asks before an approve, a reject or a merge. A merge cannot be undone, so it says so. */
export function ReviewDialog({ title, decision, pending, onConfirm, onClose }: ReviewDialogProps) {
  const t = useTranslations('admin.confirm');
  const tCommon = useTranslations('common');

  const copy =
    decision.kind === 'approve'
      ? {
          heading: t('approveTitle', { title }),
          body: t('approveBody'),
          confirm: t('approveConfirm'),
        }
      : decision.kind === 'reject'
        ? {
            heading: t('rejectTitle', { title }),
            body: t('rejectBody'),
            confirm: t('rejectConfirm'),
          }
        : {
            heading: t('mergeTitle', { title }),
            body: t('mergeBody', { target: decision.targetTitle, count: decision.userCount }),
            confirm: t('mergeConfirm'),
          };

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent closeLabel={tCommon('close')} aria-busy={pending}>
        <DialogHeader>
          <DialogTitle>{copy.heading}</DialogTitle>
          <DialogDescription>{copy.body}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={() => !pending && onClose()}>
            {t('cancel')}
          </Button>
          <Button aria-disabled={pending} onClick={() => !pending && onConfirm()}>
            {copy.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
