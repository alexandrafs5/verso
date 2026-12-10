'use client';

import type { LibraryItem } from '@verso/shared';
import { type RefObject, useState } from 'react';
import { FinishDialog } from './FinishDialog';
import { LogProgressModal } from './LogProgressModal';

type LogProgressProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  book: Pick<LibraryItem, 'userBookId' | 'title' | 'progress' | 'rating'>;
  returnFocusRef: RefObject<HTMLElement | null>;
};

/** The Log progress modal and, when a save reaches the end of the book, the finish dialog. */
export function LogProgress({ open, onOpenChange, book, returnFocusRef }: LogProgressProps) {
  const [finishing, setFinishing] = useState(false);
  return (
    <>
      <LogProgressModal
        open={open}
        onOpenChange={onOpenChange}
        book={book}
        returnFocusRef={returnFocusRef}
        onSuggestFinish={() => setFinishing(true)}
      />
      <FinishDialog
        open={finishing}
        onOpenChange={setFinishing}
        book={book}
        returnFocusRef={returnFocusRef}
      />
    </>
  );
}
