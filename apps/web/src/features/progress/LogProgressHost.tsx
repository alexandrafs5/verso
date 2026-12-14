'use client';

import type { LibraryItem } from '@verso/shared';
import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useMemo,
  useState,
} from 'react';
import { LogProgress } from './LogProgress';

type LoggedBook = Pick<LibraryItem, 'userBookId' | 'title' | 'progress' | 'rating'>;

type Open = (book: LoggedBook, returnFocusRef: RefObject<HTMLElement | null>) => void;

const LogProgressContext = createContext<Open | null>(null);

/** Opens the Log progress modal of a book from a list (SPEC 27, 28). */
export function useOpenLogProgress(): Open {
  const open = useContext(LogProgressContext);
  if (!open) throw new Error('useOpenLogProgress needs a LogProgressHost');
  return open;
}

/**
 * Owns the Log progress modal and the finish dialog of a list. They live here and not in the card
 * that opened them: finishing a book can take its card out of the list, and the dialog, with its
 * rating step, must outlive it.
 */
export function LogProgressHost({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  // Kept after the modal closes: the finish dialog still needs the book.
  const [target, setTarget] = useState<{
    book: LoggedBook;
    returnFocusRef: RefObject<HTMLElement | null>;
  } | null>(null);

  const openModal = useMemo<Open>(
    () => (book, returnFocusRef) => {
      setTarget({ book, returnFocusRef });
      setOpen(true);
    },
    [],
  );

  return (
    <LogProgressContext.Provider value={openModal}>
      {children}
      {target ? (
        <LogProgress
          open={open}
          onOpenChange={setOpen}
          book={target.book}
          returnFocusRef={target.returnFocusRef}
        />
      ) : null}
    </LogProgressContext.Provider>
  );
}
