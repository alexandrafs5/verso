'use client';

import type { Annotation, AnnotationType, LibraryDetail, Note } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/verso';
import { useMe } from '@/features/me/use-me';
import { currentPosition, savedPosition } from './annotation-form';
import { AnnotationDialog, type AnnotationTarget } from './AnnotationDialog';
import { AnnotationItem, type ItemAction } from './AnnotationItem';
import { DeleteItemDialog, type Deletion } from './DeleteItemDialog';
import { NoteDialog } from './NoteDialog';
import { useAnnotations, useSetVisibility } from './use-annotations';

type Open =
  | { kind: 'annotation'; target: AnnotationTarget }
  | { kind: 'note'; annotationId: string; note?: Note }
  | { kind: 'delete'; item: Deletion };

/** The Annotations tab of S8: highlights and bookmarks by position (SPEC 32). */
export function AnnotationsTab({ book }: { book: LibraryDetail }) {
  const t = useTranslations('annotations');
  const tTop = useTranslations('bookDetail');
  const annotations = useAnnotations(book.userBookId);
  const lock = useSetVisibility(book.userBookId);
  const items = annotations.data?.pages.flatMap((page) => page.items) ?? [];
  const [open, setOpen] = useState<Open | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  // A delete, or the first add, removes the button that opened the dialog.
  const returnFocus = useMemo(
    () => ({
      get current(): HTMLElement | null {
        return opener.current?.isConnected ? opener.current : addButton.current;
      },
    }),
    [],
  );
  const defaultStyle = useMe().data?.settings.progressStyle;
  const pageCount = book.edition.pageCount;

  if (annotations.isPending) {
    return (
      <>
        <p role="status" className="sr-only">
          {t('loading')}
        </p>
        <div aria-hidden="true" className="space-y-3">
          <Skeleton className="h-11 w-64 md:pointer-fine:h-10" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </>
    );
  }

  if (annotations.isError && !annotations.data) {
    return (
      <ErrorState
        heading={t('heading')}
        description={t('errorBody')}
        retryLabel={tTop('retry')}
        onRetry={() => void annotations.refetch()}
      />
    );
  }

  const add = (type: AnnotationType, from: HTMLElement) => {
    opener.current = from;
    setOpen({ kind: 'annotation', target: { mode: 'add', type } });
  };

  const act = (annotation: Annotation) => (action: ItemAction, from: HTMLElement) => {
    opener.current = from;
    switch (action.kind) {
      case 'edit':
        return setOpen({ kind: 'annotation', target: { mode: 'edit', annotation } });
      case 'delete':
        return setOpen({
          kind: 'delete',
          item: { kind: 'annotation', id: annotation.id, type: annotation.type },
        });
      case 'addNote':
        return setOpen({ kind: 'note', annotationId: annotation.id });
      case 'editNote':
        return setOpen({ kind: 'note', annotationId: annotation.id, note: action.note });
      case 'deleteNote':
        return setOpen({ kind: 'delete', item: { kind: 'note', id: action.note.id } });
    }
  };

  const shared = {
    userBookId: book.userBookId,
    returnFocusRef: returnFocus,
    onClose: () => setOpen(null),
  };
  const dialog =
    open === null ? null : open.kind === 'annotation' ? (
      <AnnotationDialog
        {...shared}
        pageCount={pageCount}
        target={open.target}
        start={
          open.target.mode === 'edit'
            ? savedPosition(pageCount, open.target.annotation)
            : currentPosition(pageCount, book.progress, defaultStyle)
        }
      />
    ) : open.kind === 'note' ? (
      <NoteDialog {...shared} annotationId={open.annotationId} note={open.note} />
    ) : (
      <DeleteItemDialog {...shared} item={open.item} />
    );

  const addButtons = book.canAnnotate ? (
    <div className="flex flex-wrap gap-2">
      <Button ref={addButton} onClick={(event) => add('HIGHLIGHT', event.currentTarget)}>
        {t('addHighlight')}
      </Button>
      <Button variant="secondary" onClick={(event) => add('BOOKMARK', event.currentTarget)}>
        {t('addBookmark')}
      </Button>
    </div>
  ) : null;

  return (
    <section aria-label={t('heading')}>
      {items.length === 0 ? (
        <div className="flex flex-col items-start gap-1.5 py-12 md:py-16">
          <h3 className="text-[26px] leading-tight break-words">{t('empty')}</h3>
          <p className="mb-3 text-[15px] break-words text-muted">
            {t(book.canAnnotate ? 'emptyBody' : 'lockedBody')}
          </p>
          {addButtons}
        </div>
      ) : (
        <>
          {addButtons ? <div className="mt-4">{addButtons}</div> : null}
          <ul className="divide-y divide-border">
            {items.map((annotation) => (
              <li key={annotation.id}>
                <AnnotationItem
                  annotation={annotation}
                  canAnnotate={book.canAnnotate}
                  onAction={act(annotation)}
                  onLock={(visibility, noteId) =>
                    lock.mutate({
                      annotationId: annotation.id,
                      visibility,
                      ...(noteId ? { noteId } : {}),
                    })
                  }
                />
              </li>
            ))}
          </ul>
        </>
      )}
      {annotations.hasNextPage ? (
        <div className="mt-4 flex justify-center">
          <Button
            variant="secondary"
            disabled={annotations.isFetchingNextPage}
            onClick={() => void annotations.fetchNextPage()}
          >
            {t('loadMore')}
          </Button>
        </div>
      ) : null}
      {annotations.isError ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {t('errorBody')}
        </p>
      ) : null}
      {dialog}
    </section>
  );
}
