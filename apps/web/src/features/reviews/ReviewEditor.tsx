'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { REVIEW_BODY_MAX } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { TEXT_AREA } from '@/features/annotations/dialog-layout';
import { ApiError } from '@/lib/api-client';
import { ChoiceRadios } from './ChoiceRadios';
import { reviewFormSchema, type ReviewFormValues } from './review-form';
import { useSaveReview } from './use-review';

type ReviewEditorProps = {
  userBookId: string;
  initial: ReviewFormValues;
  onClose: () => void;
};

/** Writes or rewrites the review, inline in the tab. A failed save keeps the typed text. */
export function ReviewEditor({ userBookId, initial, onClose }: ReviewEditorProps) {
  const t = useTranslations('reviews.form');
  const tCommon = useTranslations('common');
  const save = useSaveReview(userBookId);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<ReviewFormValues>({
    resolver: zodResolver(reviewFormSchema),
    defaultValues: initial,
  });
  const visibility = useWatch({ control, name: 'visibility' });
  const pending = save.isPending;

  const onSubmit = handleSubmit((values) => {
    if (pending) return;
    save.mutate({ ...values, body: values.body.trim() }, { onSuccess: onClose });
  });

  const bodyError = errors.body?.message
    ? t(errors.body.message as 'bodyRequired' | 'bodyTooLong', { max: REVIEW_BODY_MAX })
    : null;
  const code = save.error instanceof ApiError ? save.error.code : null;
  const saveError = !save.error
    ? null
    : code === 'NOT_FOUND'
      ? t('gone')
      : code === 'RATE_LIMITED'
        ? tCommon('rateLimited')
        : t('error');

  return (
    <form onSubmit={onSubmit} noValidate aria-busy={pending} className="mt-4 grid gap-4">
      <div className="grid gap-1.5">
        <label htmlFor="review-body" className="text-sm font-medium">
          {t('label')}
        </label>
        <textarea
          id="review-body"
          rows={10}
          autoFocus
          aria-invalid={bodyError ? true : undefined}
          aria-describedby={bodyError ? 'review-body-error' : undefined}
          className={TEXT_AREA}
          {...register('body')}
        />
        {bodyError ? (
          <p id="review-body-error" className="text-sm text-danger">
            {bodyError}
          </p>
        ) : null}
      </div>
      <Controller
        control={control}
        name="visibility"
        render={({ field }) => (
          <ChoiceRadios
            legend={t('visibility')}
            name="review-visibility"
            value={field.value}
            onChange={field.onChange}
            options={[
              { value: 'PUBLIC', label: t('public') },
              { value: 'PRIVATE', label: t('private') },
            ]}
          />
        )}
      />
      {visibility === 'PUBLIC' ? (
        <Controller
          control={control}
          name="containsSpoilers"
          render={({ field }) => (
            <ChoiceRadios
              inputRef={field.ref}
              legend={t('spoilersQuestion')}
              name="review-spoilers"
              value={field.value === null ? null : field.value ? 'yes' : 'no'}
              onChange={(next) => field.onChange(next === 'yes')}
              error={errors.containsSpoilers ? t('spoilersRequired') : null}
              options={[
                { value: 'yes', label: t('yes') },
                { value: 'no', label: t('no') },
              ]}
            />
          )}
        />
      ) : null}
      {saveError ? (
        <p role="alert" className="text-sm text-danger">
          {saveError}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => !pending && onClose()}>
          {t('cancel')}
        </Button>
        <Button type="submit" aria-disabled={pending}>
          {pending ? t('saving') : t('save')}
        </Button>
      </div>
    </form>
  );
}
