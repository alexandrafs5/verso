'use client';

import { IMPORT_MAX_FILE_BYTES } from '@verso/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type DragEvent, useId, useState } from 'react';
import { ApiError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { cn } from '@/lib/utils';
import { useUploadImport } from './use-import';

type UploadError = 'notCsv' | 'tooLarge' | 'tooMany' | 'invalid' | 'failed';

const BY_CODE: Partial<Record<string, UploadError>> = {
  IMPORT_FILE_INVALID: 'invalid',
  IMPORT_FILE_TOO_LARGE: 'tooLarge',
  IMPORT_TOO_MANY_ROWS: 'tooMany',
};

const HOWTO = ['howto1', 'howto2', 'howto3', 'howto4'] as const;

type UploadStepProps = {
  /** The last job failed. */
  failed: boolean;
  onUploaded: () => void;
};

export function UploadStep({ failed, onUploaded }: UploadStepProps) {
  const t = useTranslations('importPage.upload');
  const queryClient = useQueryClient();
  const upload = useUploadImport();
  const [error, setError] = useState<UploadError | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputId = useId();
  const errorId = useId();
  const busy = upload.isPending;

  const take = (file: File | undefined) => {
    if (!file || busy) return;
    if (!/\.csv$/i.test(file.name)) return setError('notCsv');
    if (file.size > IMPORT_MAX_FILE_BYTES) return setError('tooLarge');
    setError(null);
    upload.mutate(file, {
      onSuccess: onUploaded,
      onError: (failure) => {
        const code = failure instanceof ApiError ? failure.code : null;
        // Another tab already started one: show it.
        if (code === 'IMPORT_IN_PROGRESS') {
          onUploaded();
          void queryClient.invalidateQueries({ queryKey: queryKeys.importLatest });
          return;
        }
        setError((code && BY_CODE[code]) || 'failed');
      },
    });
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    take(event.dataTransfer.files[0]);
  };

  return (
    <>
      {failed ? (
        <p role="alert" className="mt-6 text-sm text-danger">
          {t('lastFailed')}
        </p>
      ) : null}
      <ol className="mt-7 border-t border-border">
        {HOWTO.map((key, index) => (
          <li key={key} className="flex gap-4 border-b border-border py-3.5">
            <span
              aria-hidden="true"
              className="w-6 shrink-0 font-serif text-[22px] leading-none text-muted italic"
            >
              {index + 1}
            </span>
            <span className="text-[15px]">{t(key)}</span>
          </li>
        ))}
      </ol>
      <label
        htmlFor={inputId}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        aria-busy={busy}
        className={cn(
          'mt-7 flex cursor-pointer flex-col items-center gap-2 rounded-(--radius-card) border border-dashed border-muted px-6 py-11 text-center',
          'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring',
          dragging && 'border-brass bg-surface',
          error && 'border-danger',
          busy && 'cursor-progress opacity-60',
        )}
      >
        <span className="text-[15px] font-medium">{busy ? t('uploading') : t('drop')}</span>
        <span className="text-[13px] text-accent-text">{t('choose')}</span>
        <input
          id={inputId}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          disabled={busy}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => {
            take(event.target.files?.[0]);
            // The same file can be picked again after an error.
            event.target.value = '';
          }}
        />
      </label>
      {error ? (
        <p id={errorId} role="alert" className="mt-2.5 text-sm text-danger">
          {t(error)}
        </p>
      ) : null}
    </>
  );
}
