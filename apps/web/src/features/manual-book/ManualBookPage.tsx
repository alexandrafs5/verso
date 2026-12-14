'use client';

import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { type Resolver, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { BackButton } from '@/components/shell/BackButton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { searchHref } from '@/features/search/search-href';
import { ApiError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { CoverField } from './CoverField';
import {
  AuthorsField,
  FieldShell,
  GenresField,
  LanguageField,
  TextField,
} from './ManualBookFields';
import { ManualBookSuccess } from './ManualBookSuccess';
import {
  buildManualBookInput,
  type CoverProblem,
  coverProblem,
  EMPTY_FORM,
  type ManualBookField,
  type ManualBookFormValues,
} from './manual-book-form';
import { createManualBook, uploadCover } from './manual-book-api';

type Saved = {
  workRef: string;
  editionRef: string;
  title: string;
  authors: string[];
  coverUrl: string | null;
};

type SubmitError = 'isbnInvalid' | 'isbnTaken' | 'create' | 'cover' | null;

const resolver: Resolver<ManualBookFormValues> = async (values) => {
  const built = buildManualBookInput(values, new Date());
  if (built.ok) return { values, errors: {} };
  const errors: Record<string, { type: string; message: string }> = {};
  for (const field of Object.keys(built.errors))
    errors[field] = { type: 'invalid', message: field };
  return { values: {}, errors: errors as never };
};

/** S14 Add a book manually (SPEC 50). */
export function ManualBookPage() {
  const t = useTranslations('manualBook');
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<CoverProblem | null>(null);
  const [submitError, setSubmitError] = useState<SubmitError>(null);
  const [saved, setSaved] = useState<Saved | null>(null);

  const form = useForm<ManualBookFormValues>({
    resolver,
    defaultValues: EMPTY_FORM,
    shouldFocusError: true,
  });
  const { register, control, watch, formState, reset } = form;
  const { errors, isSubmitting } = formState;
  const title = watch('title');
  const firstAuthor = watch('authors.0.value');

  const errorText = (field: ManualBookField): string | undefined => {
    if (field === 'isbn' && submitError === 'isbnInvalid') return t('errors.isbnInvalid');
    if (field === 'isbn' && submitError === 'isbnTaken') return t('errors.isbnTaken');
    return errors[field] ? t(`errors.${field}`) : undefined;
  };

  const pickCover = (next: File | null) => {
    setFile(next);
    setProblem(next ? coverProblem(next) : null);
    setSubmitError((current) => (current === 'cover' ? null : current));
  };

  const save = async (values: ManualBookFormValues, skipCover: boolean) => {
    const built = buildManualBookInput(values, new Date());
    if (!built.ok) return;
    setSubmitError(null);

    let coverPath: string | undefined;
    const upload = skipCover || problem ? null : file;
    if (upload) {
      try {
        coverPath = await uploadCover(upload);
      } catch {
        setSubmitError('cover');
        return;
      }
    }

    try {
      const created = await createManualBook({ ...built.input, coverPath });
      void queryClient.invalidateQueries({ queryKey: queryKeys.libraryAll });
      setSaved({
        ...created,
        title: built.input.title,
        authors: built.input.authors,
        coverUrl: upload && file ? URL.createObjectURL(file) : null,
      });
    } catch (error) {
      const code = error instanceof ApiError ? error.code : null;
      if (code === 'INVALID_ISBN') setSubmitError('isbnInvalid');
      else if (code === 'MANUAL_ISBN_TAKEN') setSubmitError('isbnTaken');
      else if (code === 'RATE_LIMITED') toast.error(t('errors.rateLimited'));
      else setSubmitError('create');
    }
  };

  const onSubmit = form.handleSubmit((values) => save(values, false));
  const continueWithoutCover = form.handleSubmit((values) => save(values, true));

  if (saved) {
    return (
      <ManualBookSuccess
        {...saved}
        onAddAnother={() => {
          if (saved.coverUrl) URL.revokeObjectURL(saved.coverUrl);
          setSaved(null);
          setFile(null);
          setProblem(null);
          setSubmitError(null);
          reset(EMPTY_FORM);
        }}
      />
    );
  }

  const isbnValue = watch('isbn').trim();
  return (
    <div className="w-full">
      <BackButton fallbackHref="/search" />
      <h1 className="font-serif text-[30px] leading-[1.15] font-medium">{t('title')}</h1>
      <p className="mt-1.5 mb-7 text-[15px] leading-normal text-muted">{t('intro')}</p>

      <form
        noValidate
        onSubmit={(event) => void onSubmit(event)}
        className="grid items-start gap-8 md:grid-cols-[240px_minmax(0,1fr)] md:gap-12"
      >
        <CoverField
          file={file}
          problem={problem}
          onPick={pickCover}
          title={title}
          author={firstAuthor?.trim() || undefined}
        />

        <div className="flex max-w-2xl flex-col gap-5">
          <FieldShell id="manual-title" label={t('fields.title')} error={errorText('title')}>
            <Input
              id="manual-title"
              aria-invalid={errors.title ? true : undefined}
              aria-describedby={errors.title ? 'manual-title-error' : undefined}
              aria-required="true"
              {...register('title')}
            />
          </FieldShell>

          <AuthorsField control={control} register={register} error={errorText('authors')} />

          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              name="pageCount"
              label={t('fields.pageCount')}
              register={register}
              errors={errors}
              errorText={errorText}
              inputMode="numeric"
              hint={watch('pageCount').trim() === '' ? t('pageCountHelper') : undefined}
            />
            <TextField
              name="year"
              label={t('fields.year')}
              register={register}
              errors={errors}
              errorText={errorText}
              inputMode="numeric"
            />
            <TextField
              name="isbn"
              label={t('fields.isbn')}
              register={register}
              errors={errors}
              errorText={errorText}
              extra={
                submitError === 'isbnTaken' ? (
                  <Link
                    href={searchHref(isbnValue)}
                    className="text-[13px] text-accent-text underline underline-offset-4"
                  >
                    {t('searchThisIsbn')}
                  </Link>
                ) : null
              }
            />
            <TextField
              name="publisher"
              label={t('fields.publisher')}
              register={register}
              errors={errors}
              errorText={errorText}
            />
            <LanguageField register={register} error={errorText('language')} />
          </div>

          <FieldShell
            id="manual-description"
            label={t('fields.description')}
            error={errorText('description')}
          >
            <textarea
              id="manual-description"
              rows={5}
              aria-invalid={errors.description ? true : undefined}
              className="w-full rounded-(--radius-input) border border-border bg-surface px-3 py-2 text-base text-foreground hover:border-muted focus-visible:border-ring md:text-sm"
              {...register('description')}
            />
          </FieldShell>

          <GenresField control={control} />

          <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_140px]">
            <TextField
              name="seriesName"
              label={t('fields.seriesName')}
              register={register}
              errors={errors}
              errorText={errorText}
            />
            <TextField
              name="seriesPosition"
              label={t('fields.seriesPosition')}
              register={register}
              errors={errors}
              errorText={errorText}
              inputMode="decimal"
            />
          </div>

          {submitError === 'create' ? (
            <p role="alert" className="text-sm text-danger">
              {t('errors.create')}
            </p>
          ) : null}
          {submitError === 'cover' ? (
            <div role="alert" className="flex flex-col gap-2 text-sm text-danger">
              <p>{t('errors.uploadFailed')}</p>
              <div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isSubmitting}
                  onClick={() => void continueWithoutCover()}
                >
                  {t('continueWithoutCover')}
                </Button>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? t('saving') : submitError ? t('tryAgain') : t('save')}
            </Button>
            <Button asChild variant="ghost">
              <Link href="/search">{t('cancel')}</Link>
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
