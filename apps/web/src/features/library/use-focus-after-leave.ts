'use client';

import type { LibraryItem } from '@verso/shared';
import { useEffect, useRef } from 'react';

/**
 * A status change can move a card out of the tab, taking the keyboard focus with it. Moves the
 * focus to the next card, else the previous one, else the active tab (SPEC 22).
 */
export function useFocusAfterLeave(books: LibraryItem[]) {
  const root = useRef<HTMLDivElement>(null);
  const changed = useRef<{ userBookId: string; index: number } | null>(null);

  useEffect(() => {
    const target = changed.current;
    // Still on screen: the reload has not arrived, or the book stays in this tab.
    if (!target || books.some((book) => book.userBookId === target.userBookId)) return;
    changed.current = null;
    // The user has moved on.
    if (document.activeElement !== document.body) return;
    const next = books[target.index] ?? books[target.index - 1];
    root.current
      ?.querySelector<HTMLElement>(
        next ? `[data-book="${next.userBookId}"] button` : '[role="tab"][aria-selected="true"]',
      )
      ?.focus({ preventScroll: true });
  });

  const remember = (userBookId: string) => {
    changed.current = {
      userBookId,
      index: books.findIndex((book) => book.userBookId === userBookId),
    };
  };

  return { root, remember };
}
