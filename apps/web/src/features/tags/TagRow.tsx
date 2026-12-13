'use client';

import { type Tag, TAG_NAME_MAX, type TagColor, tagNameSchema } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TagDot } from '@/components/verso';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { ColorSwatches } from './ColorSwatches';
import { type TagNameError, tagNameError } from './tag-errors';
import { useDeleteTag, useUpdateTag } from './use-tags';

type TagRowProps = {
  tag: Tag;
  /** Called when the row is about to leave, so the list can keep the focus. */
  onLeaveStart: (id: string) => void;
};

export function TagRow({ tag, onLeaveStart }: TagRowProps) {
  const t = useTranslations('tagsPage');
  const tPlurals = useTranslations('plurals');
  const update = useUpdateTag(tag.id);
  const remove = useDeleteTag(tag.id);
  const id = useId();
  const errorId = `${id}-error`;
  const paletteId = `${id}-colors`;
  const colorButton = useRef<HTMLButtonElement>(null);

  /** What the user typed, until it is saved or dropped. Null: the field shows the stored name. */
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<TagNameError | null>(null);
  const [picking, setPicking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  const busy = update.isPending || remove.isPending;

  // The confirm line takes the place of the row, so the focus follows it both ways. Cancel gets
  // it first: Enter pressed twice must not delete.
  useEffect(() => {
    if (confirming) cancelButton.current?.focus();
    else if (wasConfirming.current) deleteButton.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  // Enter and the blur that may follow it must send one request.
  const saving = useRef(false);
  /** The name the server last refused or failed to save: a blur does not send it again. */
  const failedName = useRef<string | null>(null);

  const reset = () => {
    failedName.current = null;
    setDraft(null);
    setError(null);
  };

  // The tag was deleted somewhere else: the reload takes the row away.
  const leaveIfGone = (failure: unknown) => {
    if (failure instanceof ApiError && failure.code === 'NOT_FOUND') onLeaveStart(tag.id);
  };

  const rename = async (trigger: 'enter' | 'blur') => {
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
    if (trigger === 'blur' && name === failedName.current) return;
    saving.current = true;
    setError(null);
    try {
      await update.mutateAsync({ name });
      failedName.current = null;
      setDraft(null);
    } catch (failure) {
      // The hook shows every other failure. The field keeps the typed text.
      failedName.current = name;
      leaveIfGone(failure);
      if (failure instanceof ApiError && failure.code === 'TAG_NAME_TAKEN') setError('nameTaken');
    } finally {
      saving.current = false;
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Not while an input method is composing.
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') void rename('enter');
    if (event.key === 'Escape') reset();
  };

  const closePalette = () => {
    setPicking(false);
    colorButton.current?.focus();
  };

  const recolor = (color: TagColor) => {
    if (update.isPending) return;
    closePalette();
    if (color !== tag.color) update.mutate({ color }, { onError: leaveIfGone });
  };

  const confirmDelete = () => {
    if (remove.isPending) return;
    onLeaveStart(tag.id);
    remove.mutate();
  };

  const cancelDelete = () => {
    if (!remove.isPending) setConfirming(false);
  };

  if (confirming) {
    return (
      <li
        data-tag-id={tag.id}
        aria-busy={busy}
        onKeyDown={(event) => {
          if (event.key === 'Escape') cancelDelete();
        }}
        className="flex min-h-15.25 flex-wrap items-center gap-3 border-t border-border py-2"
      >
        <p id={errorId} className="m-0 min-w-0 flex-1 basis-48 text-sm break-words">
          {t('deleteConfirm', { name: tag.name, count: tag.bookCount })}
        </p>
        {/* aria-disabled, so a pending delete does not drop the focus. */}
        <Button
          variant="destructive"
          size="sm"
          aria-describedby={errorId}
          aria-disabled={remove.isPending || undefined}
          onClick={confirmDelete}
          className="aria-disabled:opacity-50"
        >
          {t('deleteTag')}
        </Button>
        <Button
          ref={cancelButton}
          variant="secondary"
          size="sm"
          aria-describedby={errorId}
          aria-disabled={remove.isPending || undefined}
          onClick={cancelDelete}
          className="aria-disabled:opacity-50"
        >
          {t('cancel')}
        </Button>
      </li>
    );
  }

  return (
    <li data-tag-id={tag.id} aria-busy={busy} className="border-t border-border py-2 md:py-3.5">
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
          onKeyDown={(event) => {
            if (event.key === 'Escape') setPicking(false);
          }}
          className={cn(
            'inline-flex size-11 shrink-0 items-center justify-center rounded-(--radius-chip) border border-border bg-surface aria-disabled:opacity-50 md:pointer-fine:size-7',
            focusRing,
          )}
        >
          <TagDot color={tag.color} className="size-3" />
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
            // Only an untouched failed name is held back on blur.
            failedName.current = null;
            setDraft(event.target.value);
            setError(null);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => void rename('blur')}
          className="flex-1 border-transparent bg-transparent text-ellipsis read-only:opacity-50 md:pointer-fine:h-9 md:px-2.5 md:text-[15px] md:focus-visible:bg-raised"
        />
        <span className="text-[13px] whitespace-nowrap text-muted tabular-nums">
          {tPlurals('books', { count: tag.bookCount })}
        </span>
        <Button
          ref={deleteButton}
          variant="ghost"
          size="sm"
          aria-label={t('deleteNamed', { name: tag.name })}
          // Not `disabled`: Tab from a changed name lands here while the save starts, and a
          // disabled button would drop that focus. A press during the save does nothing.
          aria-disabled={update.isPending || undefined}
          onClick={() => {
            if (!update.isPending) setConfirming(true);
          }}
          className="px-2 text-muted hover:text-danger aria-disabled:opacity-50"
        >
          {t('delete')}
        </Button>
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
            busy={update.isPending}
            onSelect={recolor}
            onCancel={closePalette}
          />
        </div>
      ) : null}
    </li>
  );
}
