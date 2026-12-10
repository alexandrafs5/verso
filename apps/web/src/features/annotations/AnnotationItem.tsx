'use client';

import type { Annotation, InheritableVisibility, Note } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { CollapsibleText } from './CollapsibleText';
import { ItemLock } from './ItemLock';
import { usePositionLabel } from './use-position-label';
import { nextVisibility } from './visibility';

export type ItemAction =
  | { kind: 'edit' }
  | { kind: 'delete' }
  | { kind: 'addNote' }
  | { kind: 'editNote'; note: Note }
  | { kind: 'deleteNote'; note: Note };

type AnnotationItemProps = {
  annotation: Annotation;
  /** False for a book never started: no new notes. */
  canAnnotate: boolean;
  /** `opener` takes the focus back when the dialog closes. */
  onAction: (action: ItemAction, opener: HTMLElement) => void;
  /** `noteId` is absent for the lock of the annotation itself. */
  onLock: (visibility: InheritableVisibility, noteId?: string) => void;
};

/** One highlight or bookmark with its notes nested below (DESIGN S8). */
export function AnnotationItem({ annotation, canAnnotate, onAction, onLock }: AnnotationItemProps) {
  const t = useTranslations('annotations');
  const position = usePositionLabel()(annotation);
  const highlight = annotation.type === 'HIGHLIGHT';

  return (
    <article
      aria-label={t(highlight ? 'highlightName' : 'bookmarkName', { position })}
      className="py-5"
    >
      {highlight ? (
        <blockquote className="border-l-2 border-brass pl-4 font-serif text-[20px] leading-snug break-words whitespace-pre-wrap italic">
          {annotation.text}
        </blockquote>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">{position}</p>
        <div className="flex flex-wrap items-center gap-1">
          <ItemLock
            effective={annotation.effective}
            type={annotation.type}
            item={t(highlight ? 'highlightName' : 'bookmarkName', { position })}
            onToggle={() => onLock(nextVisibility(annotation))}
          />
          {canAnnotate ? (
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('addNoteTo', { position })}
              onClick={(event) => onAction({ kind: 'addNote' }, event.currentTarget)}
            >
              {t('addNote')}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            aria-label={t(highlight ? 'editHighlight' : 'editBookmark', { position })}
            onClick={(event) => onAction({ kind: 'edit' }, event.currentTarget)}
          >
            {t('edit')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={t(highlight ? 'deleteHighlight' : 'deleteBookmark', { position })}
            onClick={(event) => onAction({ kind: 'delete' }, event.currentTarget)}
          >
            {t('delete')}
          </Button>
        </div>
      </div>
      {annotation.notes.length > 0 ? (
        <ul className="mt-3 space-y-3 border-l border-border pl-4">
          {annotation.notes.map((note, index) => (
            <li key={note.id}>
              {/* A new text starts collapsed again. */}
              <CollapsibleText key={note.body} text={note.body} />
              <div className="flex flex-wrap items-center gap-1">
                <ItemLock
                  effective={note.effective}
                  type={annotation.type}
                  item={t('noteName', { number: index + 1, position })}
                  onToggle={() => onLock(nextVisibility(note), note.id)}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('editNote', { number: index + 1, position })}
                  onClick={(event) => onAction({ kind: 'editNote', note }, event.currentTarget)}
                >
                  {t('edit')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('deleteNote', { number: index + 1, position })}
                  onClick={(event) => onAction({ kind: 'deleteNote', note }, event.currentTarget)}
                >
                  {t('delete')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}
