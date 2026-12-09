'use client';

import type { Tag } from '@verso/shared';
import { type RefObject, useEffect, useRef } from 'react';

type Pending = { removed: string; next: string | null };

/**
 * A deleted row takes the focus with it. This moves it to the name of the next row, else the
 * previous one, else the create field, unless the user has moved on.
 */
export function useFocusAfterDelete(
  tags: Tag[] | undefined,
  fallback: RefObject<HTMLInputElement | null>,
) {
  const list = useRef<HTMLUListElement>(null);
  const pending = useRef<Pending | null>(null);

  const remember = (id: string) => {
    const ids = tags?.map((tag) => tag.id) ?? [];
    const index = ids.indexOf(id);
    pending.current = { removed: id, next: ids[index + 1] ?? ids[index - 1] ?? null };
  };

  useEffect(() => {
    const waiting = pending.current;
    if (!waiting || !tags || tags.some((tag) => tag.id === waiting.removed)) return;
    pending.current = null;
    if (document.activeElement !== document.body) return;
    const row = waiting.next
      ? list.current?.querySelector<HTMLInputElement>(`[data-tag-id="${waiting.next}"] input`)
      : null;
    (row ?? fallback.current)?.focus();
  }, [tags, fallback]);

  return { list, remember };
}
