'use client';

import type { AnnotationType, LibraryItem } from '@verso/shared';
import { type RefObject, useState } from 'react';
import type { StartPosition } from '@/features/annotations/annotation-form';
import { AnnotationDialog } from '@/features/annotations/AnnotationDialog';
import { FinishDialog } from './FinishDialog';
import { LogProgressModal } from './LogProgressModal';

type LogProgressProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  book: Pick<LibraryItem, 'userBookId' | 'title' | 'progress' | 'rating'>;
  returnFocusRef: RefObject<HTMLElement | null>;
};

/**
 * The Log progress modal, the finish dialog when a save reaches the end of the book, and the
 * annotation form the modal can open (SPEC 32).
 */
export function LogProgress({ open, onOpenChange, book, returnFocusRef }: LogProgressProps) {
  const [finishing, setFinishing] = useState(false);
  const [annotating, setAnnotating] = useState<{
    type: AnnotationType;
    pageCount: number | null;
    start: StartPosition;
  } | null>(null);
  return (
    <>
      <LogProgressModal
        open={open}
        onOpenChange={onOpenChange}
        book={book}
        returnFocusRef={returnFocusRef}
        onSuggestFinish={() => setFinishing(true)}
        onAnnotate={(type, start) =>
          setAnnotating({ type, start, pageCount: book.progress?.pageCount ?? null })
        }
      />
      {annotating ? (
        <AnnotationDialog
          userBookId={book.userBookId}
          pageCount={annotating.pageCount}
          target={{ mode: 'add', type: annotating.type }}
          start={annotating.start}
          returnFocusRef={returnFocusRef}
          onClose={() => setAnnotating(null)}
        />
      ) : null}
      <FinishDialog
        open={finishing}
        onOpenChange={setFinishing}
        book={book}
        returnFocusRef={returnFocusRef}
      />
    </>
  );
}
