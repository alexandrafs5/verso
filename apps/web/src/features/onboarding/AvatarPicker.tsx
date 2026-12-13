'use client';

import { useTranslations } from 'next-intl';
import { type ChangeEvent, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { AvatarCropper } from './AvatarCropper';
import type { useAvatarEditor } from './use-avatar-editor';

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.charAt(0) ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? '') : '';
  return (first + last).toUpperCase();
}

/** The photo, or its crop view, with the buttons to choose and remove it. */
export function AvatarPicker({ editor }: { editor: ReturnType<typeof useAvatarEditor> }) {
  const t = useTranslations('onboarding');
  const fileInput = useRef<HTMLInputElement>(null);
  const { me, image, crop, setCrop, busy } = editor;
  const hasPhoto = Boolean(me.image);

  function onFileChosen(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reset so choosing the same file again still fires a change.
    event.target.value = '';
    if (file) void editor.choose(file);
  }

  return (
    <div className="flex flex-wrap items-center gap-7">
      {image ? (
        <AvatarCropper
          image={image}
          crop={crop}
          onCropChange={setCrop}
          disabled={busy}
          labels={{
            crop: t('photo.cropLabel'),
            hint: t('photo.cropHint'),
            zoom: t('photo.zoom'),
          }}
        />
      ) : me.image ? (
        <img
          src={me.image}
          alt={t('photo.currentAlt')}
          className="size-32 rounded-(--radius-round) object-cover"
        />
      ) : (
        <span
          role="img"
          aria-label={t('photo.initialsAlt', { initials: initialsOf(me.name) })}
          className="inline-flex size-32 items-center justify-center rounded-(--radius-round) bg-(--tag-tobacco) font-serif text-[52px] text-(--cover-ink)"
        >
          {initialsOf(me.name)}
        </span>
      )}

      {busy ? (
        <p role="status" className="m-0 text-sm text-muted">
          {t('photo.processing')}
        </p>
      ) : null}

      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="sr-only"
        tabIndex={-1}
        aria-label={t('photo.fileInput')}
        onChange={onFileChosen}
      />
      <div className="flex flex-col items-start gap-2.5">
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={() => fileInput.current?.click()}
        >
          {image || hasPhoto ? t('photo.change') : t('photo.choose')}
        </Button>
        {hasPhoto && !image ? (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => void editor.remove()}
          >
            {t('photo.remove')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
