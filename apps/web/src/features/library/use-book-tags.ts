'use client';

import { type InfiniteData, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  bookTagsResponseSchema,
  type LibraryItem,
  type LibraryResponse,
  type LibraryTag,
} from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { refetchCatalogViews } from './library-cache';
import { LIBRARY_PATH } from './use-add-to-library';

type UseBookTags = {
  book: LibraryItem;
  /** Every tag of the user, in the order they are listed. */
  tags: LibraryTag[];
  /** Called before the reload that may move the book out of the view. */
  onReloadStart: (userBookId: string) => void;
};

/**
 * Tag toggles from the quick menu (SPEC 23). The checkbox flips at once, and the requests of one
 * book run one after another, each with the full set. The library does not reload while the menu
 * is open, so a filtered card cannot vanish under it: it reloads when the menu closes, or after a
 * failure to show what is stored.
 */
export function useBookTags({ book, tags, onReloadStart }: UseBookTags) {
  const { userBookId } = book;
  const queryClient = useQueryClient();
  const t = useTranslations();
  const menuOpen = useRef(false);
  const pending = useRef(0);
  const changed = useRef(false);
  const failed = useRef(false);

  /** Reloads once nothing is on its way, if there is a reason to. */
  const settle = () => {
    if (pending.current > 0) return;
    if (!failed.current && (menuOpen.current || !changed.current)) return;
    failed.current = false;
    if (!menuOpen.current) changed.current = false;
    void queryClient.invalidateQueries({ queryKey: queryKeys.libraryAll });
  };

  const save = useMutation({
    scope: { id: `book-tags:${userBookId}` },
    mutationFn: (tagIds: string[]) =>
      api.put(`${LIBRARY_PATH}/${userBookId}/tags`, bookTagsResponseSchema, { tagIds }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.tags });
      // Stale without a request: the next visit of any view loads it again.
      void queryClient.invalidateQueries({ queryKey: queryKeys.libraryAll, refetchType: 'none' });
    },
    onError: (error) => {
      failed.current = true;
      const code = error instanceof ApiError ? error.code : null;
      if (code === 'TAG_NOT_FOUND') {
        toast.error(t('libraryPage.bookTags.notFound'));
      } else if (code === 'NOT_FOUND') {
        // The book left the library somewhere else.
        refetchCatalogViews(queryClient);
        toast.error(t('library.statusErrors.notFound'));
      } else if (code === 'RATE_LIMITED') {
        toast.error(t('common.rateLimited'));
      } else {
        toast.error(t('libraryPage.bookTags.save'));
      }
    },
    onSettled: () => {
      pending.current -= 1;
      settle();
    },
  });

  const toggle = async (tagId: string, checked: boolean) => {
    const ids = new Set(book.tags.map((tag) => tag.id));
    if (checked) ids.add(tagId);
    else ids.delete(tagId);
    const next = tags.filter((tag) => ids.has(tag.id));
    changed.current = true;
    pending.current += 1;
    // A load that is running would write the old tags back over this change.
    await queryClient.cancelQueries({ queryKey: queryKeys.libraryAll });
    queryClient.setQueriesData<InfiniteData<LibraryResponse>>(
      { queryKey: queryKeys.libraryAll },
      (data) =>
        data && {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((item) =>
              item.userBookId === userBookId ? { ...item, tags: next } : item,
            ),
          })),
        },
    );
    save.mutate(next.map((tag) => tag.id));
  };

  const onMenuOpenChange = (open: boolean) => {
    menuOpen.current = open;
    if (open || !changed.current) return;
    onReloadStart(userBookId);
    settle();
  };

  return { toggle, onMenuOpenChange };
}
