'use client';

import type { LibraryItem } from '@verso/shared';
import { useEffect, useRef } from 'react';

/**
 * Keeps the keyboard focus on the books when the element that had it goes away (SPEC 22):
 * a card that a status change moves out of the tab, and the "Load more" button of the last page.
 */
export function useFocusAfterLeave(books: LibraryItem[], hasMore: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const changed = useRef<{ userBookId: string; index: number } | null>(null);
  /** How many books were on screen when "Load more" was pressed. */
  const loadedFrom = useRef<number | null>(null);

  useEffect(() => {
    // Never takes the focus from where the user has moved to.
    const lost = () => document.activeElement === document.body;
    const focus = (selector: string) =>
      root.current?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });

    const count = loadedFrom.current;
    if (count !== null && books.length > count) {
      loadedFrom.current = null;
      // With another page the button stays and keeps the focus.
      const first = books[count];
      if (!hasMore && first && lost()) focus(`[data-book="${first.userBookId}"] a`);
    }

    const target = changed.current;
    // Still on screen: the reload has not arrived, or the book stays in this tab.
    if (!target || books.some((book) => book.userBookId === target.userBookId)) return;
    changed.current = null;
    if (!lost()) return;
    const next = books[target.index] ?? books[target.index - 1];
    focus(next ? `[data-book="${next.userBookId}"] button` : '[role="tab"][aria-selected="true"]');
  });

  const remember = (userBookId: string) => {
    changed.current = {
      userBookId,
      index: books.findIndex((book) => book.userBookId === userBookId),
    };
  };

  const rememberLoadMore = () => {
    loadedFrom.current = books.length;
  };

  return { root, remember, rememberLoadMore };
}
