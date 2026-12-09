'use client';

import type { Reading, UpdateReadingBody } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useMe } from '@/features/me/use-me';
import { ApiError } from '@/lib/api-client';
import { todayIn } from '@/lib/time-zone';
import { toast } from 'sonner';
import { useUpdateReading } from './use-book-detail';

type ReadingDatesDialogProps = {
  reading: Reading;
  returnFocus: HTMLElement | null;
  onClose: () => void;
};

const ERROR_KEYS = {
  READING_DATE_IN_FUTURE: 'future',
  READING_DATES_ORDER: 'order',
  FINISHED_DATE_NOT_ALLOWED: 'finishNotAllowed',
  NOT_FOUND: 'gone',
} as const;

/** Edit the start date, and the finish date of a finished reading; each can be cleared. */
export function ReadingDatesDialog({ reading, returnFocus, onClose }: ReadingDatesDialogProps) {
  const t = useTranslations('bookDetail.readings');
  const tCommon = useTranslations('common');
  const timeZone = useMe().data?.settings.timeZone ?? 'UTC';
  const today = useMemo(() => todayIn(timeZone), [timeZone]);
  const update = useUpdateReading();
  const [startedOn, setStartedOn] = useState(reading.startedOn ?? '');
  const [finishedOn, setFinishedOn] = useState(reading.finishedOn ?? '');
  const canFinish = reading.state === 'FINISHED';
  const pending = update.isPending;

  const close = () => {
    if (!pending) onClose();
  };

  const submit = () => {
    if (pending) return;
    const body: UpdateReadingBody = {};
    if (startedOn !== (reading.startedOn ?? '')) body.startedOn = startedOn || null;
    if (canFinish && finishedOn !== (reading.finishedOn ?? ''))
      body.finishedOn = finishedOn || null;
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    update.mutate(
      { id: reading.id, body },
      {
        onSuccess: () => {
          toast.success(t('saved'));
          onClose();
        },
      },
    );
  };

  const code = update.error instanceof ApiError ? update.error.code : null;
  const errorText = !update.error
    ? null
    : code === 'RATE_LIMITED'
      ? tCommon('rateLimited')
      : t(`errors.${ERROR_KEYS[code as keyof typeof ERROR_KEYS] ?? 'generic'}`);

  const field = (
    id: string,
    label: string,
    value: string,
    set: (next: string) => void,
    max: string,
  ) => (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={id}
          type="date"
          value={value}
          max={max}
          onChange={(event) => set(event.target.value)}
          className="max-w-48"
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={value === ''}
          onClick={() => set('')}
        >
          {t('clear')}
        </Button>
      </div>
    </div>
  );

  return (
    <Dialog open onOpenChange={(next) => !next && close()}>
      <DialogContent
        closeLabel={tCommon('close')}
        aria-busy={pending}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('editTitle', { number: reading.number })}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          className="grid gap-4"
        >
          {field('reading-started', t('startedLabel'), startedOn, setStartedOn, today)}
          {canFinish
            ? field('reading-finished', t('finishedLabel'), finishedOn, setFinishedOn, today)
            : null}
          {errorText ? (
            <p role="alert" className="text-sm text-danger">
              {errorText}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>
              {t('cancel')}
            </Button>
            <Button type="submit" aria-disabled={pending}>
              {pending ? t('saving') : t('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
