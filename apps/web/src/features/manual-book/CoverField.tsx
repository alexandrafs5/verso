'use client';

import { MANUAL_COVER_MAX_BYTES, MANUAL_COVER_TYPES, pickCoverTone } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { BookCover } from '@/components/verso';
import type { CoverProblem } from './manual-book-form';

type CoverFieldProps = {
  file: File | null;
  problem: CoverProblem | null;
  onPick: (file: File | null) => void;
  /** Live preview of the generated cover while no file is chosen. */
  title: string;
  author?: string;
};

/** The S14 cover: upload a file, or keep the generated cover with a live preview. */
export function CoverField({ file, problem, onPick, title, author }: CoverFieldProps) {
  const t = useTranslations('manualBook');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file || problem) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file, problem]);

  const shownTitle = title.trim() || t('previewTitle');
  return (
    <div className="flex flex-col items-center gap-4 md:items-start">
      <BookCover
        title={shownTitle}
        author={author}
        coverUrl={previewUrl}
        coverAlt={previewUrl ? t('coverPreviewAlt') : t('generatedCoverAlt', { title: shownTitle })}
        tone={pickCoverTone(shownTitle)}
        size="lg"
        hero
      />
      <div className="flex w-full flex-col gap-2">
        <label htmlFor="manual-cover" className="text-sm font-medium">
          {t('fields.cover')}
        </label>
        <input
          id="manual-cover"
          type="file"
          accept={MANUAL_COVER_TYPES.join(',')}
          aria-describedby={problem ? 'manual-cover-error' : 'manual-cover-hint'}
          aria-invalid={problem ? true : undefined}
          onChange={(event) => onPick(event.target.files?.[0] ?? null)}
          className="block w-full text-sm text-muted file:mr-3 file:rounded-(--radius-button) file:border file:border-border file:bg-surface file:px-3 file:py-2 file:text-sm file:text-foreground pointer-coarse:min-h-11 pointer-coarse:file:py-3"
        />
        <p id="manual-cover-hint" className="text-[13px] text-muted">
          {file && !problem
            ? t('coverChosen', { name: file.name })
            : t('coverHint', { mb: MANUAL_COVER_MAX_BYTES / (1024 * 1024) })}
        </p>
        {problem ? (
          <p id="manual-cover-error" role="alert" className="text-[13px] text-danger">
            {t(`errors.cover.${problem}`, { mb: MANUAL_COVER_MAX_BYTES / (1024 * 1024) })}
          </p>
        ) : null}
        {file ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => onPick(null)}
          >
            {t('removeCover')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
