'use client';

import { libraryResponseSchema, type ProfileBook } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { buildLibraryPath } from '@/features/library/use-library';
import { useTags } from '@/features/tags/use-tags';
import { api } from '@/lib/api-client';

/** The first books of a tag that can be pinned, in the order of the library. */
async function booksOfTag(tagId: string, max: number): Promise<ProfileBook[]> {
  const path = buildLibraryPath({ status: null, tags: [tagId], sort: 'added' });
  const { items } = await api.get(path, libraryResponseSchema);
  // A book hidden from the profile cannot be pinned.
  return items
    .filter((book) => !book.hiddenFromProfile)
    .slice(0, max)
    .map(({ workRef, title, authors, coverUrl }) => ({ workRef, title, authors, coverUrl }));
}

/** Fills the selection with the first books of one of the user's tags. Nothing is saved yet. */
export function TagFill({ max, onFill }: { max: number; onFill: (books: ProfileBook[]) => void }) {
  const t = useTranslations('profile.favoritesDialog');
  const tags = useTags();
  const [message, setMessage] = useState<string | null>(null);

  const items = tags.data?.items ?? [];
  if (items.length === 0) return null;

  const fill = async (tagId: string) => {
    setMessage(null);
    try {
      const books = await booksOfTag(tagId, max);
      if (books.length === 0) setMessage(t('tagEmpty'));
      else onFill(books);
    } catch {
      setMessage(t('tagError'));
    }
  };

  return (
    <div>
      <Select value="" onValueChange={(id) => void fill(id)}>
        <SelectTrigger aria-label={t('fromTag')}>
          <SelectValue placeholder={t('fromTag')} />
        </SelectTrigger>
        <SelectContent>
          {items.map((tag) => (
            <SelectItem key={tag.id} value={tag.id}>
              {tag.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {message ? (
        <p role="status" className="mt-2 text-sm text-muted">
          {message}
        </p>
      ) : null}
    </div>
  );
}
