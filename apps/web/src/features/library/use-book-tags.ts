'use client';

import {
  type InfiniteData,
  type QueryClient,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import {
  bookTagsResponseSchema,
  type LibraryItem,
  type LibraryResponse,
  type LibraryTag,
} from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { refetchCatalogViews } from './library-cache';
import { LIBRARY_PATH } from './use-add-to-library';

/**
 * What every card shares. A reload reads the whole library, so it must wait for the saves of all
 * books: one that ran early would write old tags over another card's unsaved toggle.
 */
type Saves = {
  pending: number;
  /** The card whose menu is open. */
  openMenu: string | null;
  /** A save changed something that is not reloaded yet. */
  changed: boolean;
  /** Per book with unfinished business: the last tags the server is known to have. */
  stored: Map<string, LibraryTag[]>;
  failed: Set<string>;
};

const savesByClient = new WeakMap<QueryClient, Saves>();

function savesOf(client: QueryClient): Saves {
  let saves = savesByClient.get(client);
  if (!saves) {
    saves = { pending: 0, openMenu: null, changed: false, stored: new Map(), failed: new Set() };
    savesByClient.set(client, saves);
  }
  return saves;
}

/** Writes the tags of one book into every cached library list. */
function writeTags(client: QueryClient, userBookId: string, tags: LibraryTag[]): void {
  client.setQueriesData<InfiniteData<LibraryResponse>>(
    { queryKey: queryKeys.libraryAll },
    (data) =>
      data && {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          items: page.items.map((item) =>
            item.userBookId === userBookId ? { ...item, tags } : item,
          ),
        })),
      },
  );
}

/** Reloads once nothing is on its way, if there is a reason to. */
function settle(client: QueryClient): void {
  const saves = savesOf(client);
  if (saves.pending > 0) return;
  const failed = saves.failed.size > 0;
  if (!failed && (saves.openMenu !== null || !saves.changed)) return;
  // Before the reload, so the checkboxes are right even if the reload fails too.
  for (const id of saves.failed) writeTags(client, id, saves.stored.get(id) ?? []);
  saves.failed.clear();
  saves.stored.clear();
  if (saves.openMenu === null) saves.changed = false;
  void client.invalidateQueries({ queryKey: queryKeys.libraryAll });
}

type UseBookTags = {
  book: LibraryItem;
  /** Every tag of the user, in the order they are listed. */
  tags: LibraryTag[];
  /** Called before a reload that may move the book out of the view. */
  onReloadStart: (userBookId: string) => void;
};

/**
 * Tag toggles from the quick menu (SPEC 23). The checkbox flips at once, and the requests of one
 * book run one after another, each with the full set. The library does not reload while a menu is
 * open, so a filtered card cannot vanish under it: it reloads when the menu closes, or after a
 * failure to show what is stored.
 */
export function useBookTags({ book, tags, onReloadStart }: UseBookTags) {
  const { userBookId } = book;
  const queryClient = useQueryClient();
  const t = useTranslations();
  /** This card changed since its menu last closed. */
  const touched = useRef(false);

  // A card that goes away with its menu open must not hold back later reloads.
  useEffect(
    () => () => {
      const saves = savesOf(queryClient);
      if (saves.openMenu === userBookId) saves.openMenu = null;
    },
    [queryClient, userBookId],
  );

  const save = useMutation({
    scope: { id: `book-tags:${userBookId}` },
    mutationFn: (tagIds: string[]) =>
      api.put(`${LIBRARY_PATH}/${userBookId}/tags`, bookTagsResponseSchema, { tagIds }),
    onSuccess: (response) => {
      savesOf(queryClient).stored.set(userBookId, response.tags);
      void queryClient.invalidateQueries({ queryKey: queryKeys.tags });
      // Stale without a request: the next visit of any view loads it again.
      void queryClient.invalidateQueries({ queryKey: queryKeys.libraryAll, refetchType: 'none' });
    },
    onError: (error) => {
      savesOf(queryClient).failed.add(userBookId);
      const code = error instanceof ApiError ? error.code : null;
      if (code === 'TAG_NOT_FOUND') {
        toast.error(t('libraryPage.bookTags.notFound'));
      } else if (code === 'NOT_FOUND') {
        // The book left the library somewhere else.
        onReloadStart(userBookId);
        refetchCatalogViews(queryClient);
        toast.error(t('library.statusErrors.notFound'));
      } else if (code === 'RATE_LIMITED') {
        toast.error(t('common.rateLimited'));
      } else {
        toast.error(t('libraryPage.bookTags.save'));
      }
    },
    onSettled: () => {
      savesOf(queryClient).pending -= 1;
      settle(queryClient);
    },
  });

  const toggle = async (tagId: string, checked: boolean) => {
    const ids = new Set(book.tags.map((tag) => tag.id));
    if (checked) ids.add(tagId);
    else ids.delete(tagId);
    const next = tags.filter((tag) => ids.has(tag.id));
    const saves = savesOf(queryClient);
    if (!saves.stored.has(userBookId)) saves.stored.set(userBookId, book.tags);
    saves.changed = true;
    saves.pending += 1;
    touched.current = true;
    // A load that is running would write the old tags back over this change.
    await queryClient.cancelQueries({ queryKey: queryKeys.libraryAll });
    writeTags(queryClient, userBookId, next);
    save.mutate(next.map((tag) => tag.id));
  };

  const onMenuOpenChange = (open: boolean) => {
    const saves = savesOf(queryClient);
    if (open) {
      saves.openMenu = userBookId;
      return;
    }
    if (saves.openMenu === userBookId) saves.openMenu = null;
    if (touched.current) {
      touched.current = false;
      onReloadStart(userBookId);
    }
    settle(queryClient);
  };

  return { toggle, onMenuOpenChange };
}
