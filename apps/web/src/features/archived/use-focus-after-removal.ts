'use client';

import type { ArchivedItem } from '@verso/shared';
import { type RefObject, useEffect, useRef } from 'react';

type Pending = { removed: string; next: string | null };

/**
 * A restored or deleted row takes the focus with it. This moves it to the next row, else the
 * previous one, else the heading, unless the user has moved on.
 */
export function useFocusAfterRemoval(
  books: ArchivedItem[],
  fallback: RefObject<HTMLHeadingElement | null>,
) {
  const root = useRef<HTMLDivElement>(null);
  const pending = useRef<Pending | null>(null);

  const remember = (userBookId: string) => {
    const ids = books.map((book) => book.userBookId);
    const index = ids.indexOf(userBookId);
    pending.current = { removed: userBookId, next: ids[index + 1] ?? ids[index - 1] ?? null };
  };

  useEffect(() => {
    const waiting = pending.current;
    if (!waiting || books.some((book) => book.userBookId === waiting.removed)) return;
    pending.current = null;
    if (document.activeElement !== document.body) return;
    const row = waiting.next
      ? root.current?.querySelector<HTMLElement>(`[data-book="${waiting.next}"] button`)
      : null;
    (row ?? fallback.current)?.focus({ preventScroll: true });
  });

  return { root, remember };
}
