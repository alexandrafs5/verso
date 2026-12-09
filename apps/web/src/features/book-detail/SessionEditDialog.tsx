'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { SessionItem } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useMe } from '@/features/me/use-me';
import {
  type FormErrorKey,
  logFormSchema,
  type ProgressScale,
} from '@/features/progress/progress-form';
import { ApiError } from '@/lib/api-client';
import { todayIn } from '@/lib/time-zone';
import { useUpdateSession } from './use-book-detail';

type SessionEditDialogProps = {
  session: SessionItem;
  /** Of the saved edition. */
  pageCount: number | null;
  returnFocus: HTMLElement | null;
  onClose: () => void;
};

type FormValues = { value: string; date: string };

/** Edit the date and the position of one session (SPEC 28). Mounted only while open. */
export function SessionEditDialog({
  session,
  pageCount,
  returnFocus,
  onClose,
}: SessionEditDialogProps) {
  const t = useTranslations('bookDetail.sessions');
  const tCommon = useTranslations('common');
  const timeZone = useMe().data?.settings.timeZone ?? 'UTC';
  const today = useMemo(() => todayIn(timeZone), [timeZone]);
  const update = useUpdateSession();
  // The scale the session was logged in: a page when it has one.
  const pages = session.toPage !== null;
  const scale: ProgressScale = { unit: pages ? 'PAGES' : 'PERCENT', pageCount };
  const initial = pages ? String(session.toPage) : String(Math.round(session.toPercentBp / 100));

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(logFormSchema(scale, today)),
    defaultValues: { value: initial, date: session.localDate },
  });

  const pending = update.isPending;
  const close = () => {
    if (!pending) onClose();
  };
  const fieldError = (key: unknown) => (key ? t(key as FormErrorKey) : null);
  const valueError = fieldError(errors.value?.message);
  const dateError = fieldError(errors.date?.message);

  const onSubmit = handleSubmit((values) => {
    if (pending) return;
    const number = Number(values.value);
    const position = pages ? { page: number } : { percentBp: number * 100 };
    const body = {
      ...(values.value === initial ? {} : position),
      ...(values.date === session.localDate ? {} : { localDate: values.date }),
    };
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    update.mutate(
      { id: session.id, body },
      {
        onSuccess: () => {
          onClose();
        },
      },
    );
  });

  const error = update.error;
  const code = error instanceof ApiError ? error.code : null;
  const saveError = !error
    ? null
    : code === 'READING_DATE_IN_FUTURE'
      ? t('dateFuture')
      : code === 'PROGRESS_OUT_OF_RANGE'
        ? t('valueTooHigh')
        : code === 'NOT_FOUND'
          ? t('gone')
          : code === 'RATE_LIMITED'
            ? tCommon('rateLimited')
            : t('error');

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
          <DialogTitle>{t('editTitle')}</DialogTitle>
          <DialogDescription>{t('reading', { number: session.readingNumber })}</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor="session-edit-value" className="text-sm font-medium">
              {pages ? t('fieldPage', { total: pageCount ?? 0 }) : t('fieldPercent')}
            </label>
            <Input
              id="session-edit-value"
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={valueError ? true : undefined}
              aria-describedby={valueError ? 'session-edit-value-error' : undefined}
              className="max-w-32"
              {...register('value')}
            />
            {valueError ? (
              <p id="session-edit-value-error" className="text-sm text-danger">
                {valueError}
              </p>
            ) : null}
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="session-edit-date" className="text-sm font-medium">
              {t('fieldDate')}
            </label>
            <Input
              id="session-edit-date"
              type="date"
              max={today}
              aria-invalid={dateError ? true : undefined}
              aria-describedby={dateError ? 'session-edit-date-error' : undefined}
              className="max-w-48"
              {...register('date')}
            />
            {dateError ? (
              <p id="session-edit-date-error" className="text-sm text-danger">
                {dateError}
              </p>
            ) : null}
          </div>
          {saveError ? (
            <p role="alert" className="text-sm text-danger">
              {saveError}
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
