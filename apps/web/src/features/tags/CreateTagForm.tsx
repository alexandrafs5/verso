'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { type Tag, TAG_NAME_MAX, TAGS_PER_USER_MAX, tagNameSchema } from '@verso/shared';
import { useTranslations } from 'next-intl';
import type { Ref } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ApiError } from '@/lib/api-client';
import { nextTagColor } from './tag-color';
import { type TagNameError, tagNameError } from './tag-errors';
import { refreshTagData, useCreateTag } from './use-tags';

const formSchema = z.object({ name: tagNameSchema });

const NAME_ID = 'new-tag-name';
const ERROR_ID = `${NAME_ID}-error`;
const LIMIT_ID = `${NAME_ID}-limit`;

type CreateTagFormProps = {
  /** The tags the user has, for the default color and the limit. */
  tags: Tag[];
  /** The name field, for the focus after the last tag is deleted. */
  inputRef?: Ref<HTMLInputElement>;
};

export function CreateTagForm({ tags, inputRef }: CreateTagFormProps) {
  const t = useTranslations('tagsPage');
  const tCommon = useTranslations('common');
  const queryClient = useQueryClient();
  const create = useCreateTag();
  const full = tags.length >= TAGS_PER_USER_MAX;

  const { register, handleSubmit, reset, setError, setFocus, getValues, formState } = useForm({
    resolver: zodResolver(formSchema),
    defaultValues: { name: '' },
  });
  const field = register('name');

  const onSubmit = handleSubmit(
    async ({ name }) => {
      try {
        await create.mutateAsync({ name, color: nextTagColor(tags) });
        reset({ name: '' });
        toast.success(t('created'));
      } catch (error) {
        const code = error instanceof ApiError ? error.code : null;
        if (code === 'TAG_NAME_TAKEN') setError('name', { message: 'nameTaken' });
        // Tags made somewhere else: the list then shows the limit.
        else if (code === 'TAG_LIMIT_REACHED') await refreshTagData(queryClient);
        else if (code === 'RATE_LIMITED') toast.error(tCommon('rateLimited'));
        else toast.error(t('errors.save'));
      }
      setFocus('name');
    },
    () => {
      setError('name', { message: tagNameError(getValues('name')) ?? 'nameRequired' });
      setFocus('name');
    },
  );

  const error = formState.errors.name?.message as TagNameError | undefined;

  return (
    <form noValidate onSubmit={onSubmit} className="border-t border-border pt-5">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor={NAME_ID} className="sr-only">
          {t('newLabel')}
        </label>
        <Input
          id={NAME_ID}
          className="flex-1"
          placeholder={t('newLabel')}
          autoComplete="off"
          disabled={full}
          readOnly={formState.isSubmitting}
          aria-invalid={error ? true : undefined}
          aria-describedby={full ? LIMIT_ID : error ? ERROR_ID : undefined}
          {...field}
          ref={(element) => {
            field.ref(element);
            if (typeof inputRef === 'function') inputRef(element);
            else if (inputRef) inputRef.current = element;
          }}
        />
        <Button type="submit" disabled={full || formState.isSubmitting}>
          {t('create')}
        </Button>
      </div>
      {full ? (
        <p id={LIMIT_ID} className="mt-2 text-sm text-muted">
          {t('limit', { max: TAGS_PER_USER_MAX })}
        </p>
      ) : error ? (
        <p id={ERROR_ID} role="alert" className="mt-2 text-sm text-danger">
          {t(`errors.${error}`, { max: TAG_NAME_MAX })}
        </p>
      ) : null}
    </form>
  );
}
