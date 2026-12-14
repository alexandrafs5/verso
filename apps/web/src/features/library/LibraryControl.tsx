'use client';

import type { BookStatus, LibraryStatus } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef } from 'react';
import { focusRing } from '@/components/shell/nav';
import { AddToLibraryButton } from '@/components/verso';
import { cn } from '@/lib/utils';
import { RestoreBookDialog } from './RestoreBookDialog';
import { archivedBookId, useAddToLibrary } from './use-add-to-library';
import { useChangeStatus } from './use-change-status';

type LibraryControlProps = {
  workRef: string;
  /** Used in the accessible names, so the buttons of a list differ. */
  title: string;
  libraryStatus: LibraryStatus | null;
  /** The edition to add. Without it the server picks the default one. */
  editionRef?: string;
  aliases?: string[];
  /** Smaller buttons, for rows of a list. */
  compact?: boolean;
  className?: string;
};

/** The add to library control of the catalog screens (DESIGN "Add-to-library control"). */
export function LibraryControl({
  workRef,
  title,
  libraryStatus,
  editionRef,
  aliases,
  compact,
  className,
}: LibraryControlProps) {
  const t = useTranslations();
  const add = useAddToLibrary();
  const change = useChangeStatus();
  const wrapper = useRef<HTMLDivElement>(null);

  const options: Record<BookStatus, string> = {
    WANT_TO_READ: t('status.WANT_TO_READ'),
    READING: t('status.READING'),
    READ: t('status.READ'),
    ABANDONED: t('status.ABANDONED'),
  };
  const readCount = libraryStatus?.readCount ?? 0;

  // The pressed button is disabled while pending, which drops the focus to the page. Keep the
  // keyboard user here, unless they have moved on. After an add the button is replaced, so the
  // focus goes to the control; otherwise it goes back to the button. An effect, so it runs after
  // the render. Never scrolls: the user may be reading elsewhere by the time a slow write ends.
  const restoreFocus = useCallback((to: 'control' | 'button') => {
    const element = wrapper.current;
    if (!element) return;
    const active = document.activeElement;
    if (active !== document.body && !element.contains(active)) return;
    const target = to === 'control' ? element : element.querySelector<HTMLElement>('button');
    target?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (add.isSuccess) restoreFocus('control');
    if (add.isError) restoreFocus('button');
  }, [add.isSuccess, add.isError, restoreFocus]);

  // `isSaved` changes when the refetch after a NOT_FOUND swaps the dropdown for the add button,
  // which drops the focus again.
  const isSaved = libraryStatus !== null;
  useEffect(() => {
    if (change.isSuccess || change.isError) restoreFocus('button');
  }, [change.isSuccess, change.isError, isSaved, restoreFocus]);

  const archivedId = archivedBookId(add.error);

  const onAdd = (status: BookStatus) =>
    add.mutate({ body: { workRef, editionRef, status }, aliases });

  const onChange = (status: BookStatus) => {
    if (!libraryStatus || status === libraryStatus.status) return;
    change.mutate({ userBookId: libraryStatus.userBookId, status });
  };

  return (
    <div
      ref={wrapper}
      tabIndex={-1}
      role="group"
      aria-label={title}
      className={cn(
        'inline-flex max-w-full flex-wrap items-center gap-2 rounded-(--radius-button)',
        focusRing,
        className,
      )}
    >
      <AddToLibraryButton
        status={libraryStatus?.status ?? null}
        labels={{
          add: options.WANT_TO_READ,
          addAriaLabel: t('library.wantToReadFor', { title }),
          menu: t('library.chooseStatusFor', { title }),
          options,
        }}
        onAdd={onAdd}
        onChange={onChange}
        pending={add.isPending || change.isPending}
        compact={compact}
      />
      {readCount >= 2 ? (
        <span className="text-sm text-muted">
          <span aria-hidden="true">{t('library.readCountShort', { count: readCount })}</span>
          <span className="sr-only">{t('library.readCount', { count: readCount })}</span>
        </span>
      ) : null}
      {archivedId ? (
        <RestoreBookDialog
          userBookId={archivedId}
          title={title}
          onClose={add.reset}
          restoredFocusRef={wrapper}
          cancelledFocus={() => wrapper.current?.querySelector('button') ?? null}
        />
      ) : null}
    </div>
  );
}
