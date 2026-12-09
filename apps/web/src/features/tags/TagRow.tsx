'use client';

import { type Tag, TAG_NAME_MAX, type TagColor, tagNameSchema } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { type KeyboardEvent, useId, useRef, useState } from 'react';
import { focusRing } from '@/components/shell/nav';
import { Input } from '@/components/ui/input';
import { TagDot } from '@/components/verso';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { ColorSwatches } from './ColorSwatches';
import { type TagNameError, tagNameError } from './tag-errors';
import { useUpdateTag } from './use-tags';

export function TagRow({ tag }: { tag: Tag }) {
  const t = useTranslations('tagsPage');
  const tPlurals = useTranslations('plurals');
  const update = useUpdateTag(tag.id);
  const id = useId();
  const errorId = `${id}-error`;
  const paletteId = `${id}-colors`;
  const colorButton = useRef<HTMLButtonElement>(null);

  /** What the user typed, until it is saved or dropped. Null: the field shows the stored name. */
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<TagNameError | null>(null);
  const [picking, setPicking] = useState(false);
  // Enter and the blur that may follow it must send one request.
  const saving = useRef(false);

  const reset = () => {
    setDraft(null);
    setError(null);
  };

  const rename = async () => {
    if (draft === null || saving.current) return;
    const broken = tagNameError(draft);
    if (broken) {
      setError(broken);
      return;
    }
    const name = tagNameSchema.parse(draft);
    if (name === tag.name) {
      reset();
      return;
    }
    saving.current = true;
    setError(null);
    try {
      await update.mutateAsync({ name });
      setDraft(null);
    } catch (failure) {
      // The hook shows every other failure. The field keeps the typed text.
      if (failure instanceof ApiError && failure.code === 'TAG_NAME_TAKEN') setError('nameTaken');
    } finally {
      saving.current = false;
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Not while an input method is composing.
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') void rename();
    if (event.key === 'Escape') reset();
  };

  const closePalette = () => {
    setPicking(false);
    colorButton.current?.focus();
  };

  const recolor = (color: TagColor) => {
    closePalette();
    if (color !== tag.color) update.mutate({ color });
  };

  return (
    <li aria-busy={update.isPending} className="border-t border-border py-2">
      <div className="flex min-h-11 items-center gap-2 md:gap-3">
        <button
          ref={colorButton}
          type="button"
          aria-label={t('changeColor', { name: tag.name })}
          aria-expanded={picking}
          aria-controls={picking ? paletteId : undefined}
          // Not `disabled` while pending: that would drop the focus a pick has just returned.
          aria-disabled={update.isPending || undefined}
          onClick={() => {
            if (!update.isPending) setPicking((open) => !open);
          }}
          className={cn(
            'inline-flex size-11 shrink-0 items-center justify-center rounded-(--radius-button) border border-border bg-surface aria-disabled:opacity-50 md:size-9',
            focusRing,
          )}
        >
          <TagDot color={tag.color} className="size-3.5" />
        </button>
        <Input
          aria-label={t('nameLabel', { name: tag.name })}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          autoComplete="off"
          // Read only rather than disabled, so a save with Enter keeps the focus.
          readOnly={update.isPending}
          value={draft ?? tag.name}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => void rename()}
          className="flex-1 border-transparent bg-transparent text-ellipsis read-only:opacity-50"
        />
        <span className="text-sm whitespace-nowrap text-muted tabular-nums">
          {tPlurals('books', { count: tag.bookCount })}
        </span>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="mt-1 text-sm text-danger">
          {t(`errors.${error}`, { max: TAG_NAME_MAX })}
        </p>
      ) : null}
      {picking ? (
        <div className="mt-2">
          <ColorSwatches
            id={paletteId}
            label={t('colorGroup', { name: tag.name })}
            value={tag.color}
            onSelect={recolor}
            onCancel={closePalette}
          />
        </div>
      ) : null}
    </li>
  );
}
