'use client';

import { libraryResponseSchema, type LibraryTag, type ProfileBook } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { buildLibraryPath } from '@/features/library/use-library';
import { useTags } from '@/features/tags/use-tags';
import { api } from '@/lib/api-client';

/** What a tag gives: every book fits (fill the selection) or there are more than can be pinned. */
export type TagResult =
  { kind: 'fill'; books: ProfileBook[] } | { kind: 'choose'; tag: Pick<LibraryTag, 'id' | 'name'> };

async function resolveTag(
  tag: Pick<LibraryTag, 'id' | 'name'>,
  max: number,
): Promise<TagResult | null> {
  const path = buildLibraryPath({ status: null, tags: [tag.id], sort: 'added' });
  const { items, nextCursor } = await api.get(path, libraryResponseSchema);
  // A book hidden from the profile cannot be pinned.
  const books = items
    .filter((book) => !book.hiddenFromProfile)
    .map(({ workRef, title, authors, coverUrl }) => ({ workRef, title, authors, coverUrl }));
  if (books.length === 0) return null;
  if (books.length > max || nextCursor) return { kind: 'choose', tag };
  return { kind: 'fill', books };
}

/**
 * Picks one of the user's tags. A tag with up to four pinnable books fills the selection; with more
 * the dialog lists that tag's books so the user chooses which. Nothing is saved yet.
 */
export function TagFill({
  max,
  value,
  onResult,
}: {
  max: number;
  /** The tag the list is filtered by, if any. */
  value: string | null;
  onResult: (result: TagResult) => void;
}) {
  const t = useTranslations('profile.favoritesDialog');
  const tags = useTags();
  const [message, setMessage] = useState<string | null>(null);

  const items = tags.data?.items ?? [];
  if (items.length === 0) return null;

  const choose = async (tagId: string) => {
    const tag = items.find((item) => item.id === tagId);
    if (!tag) return;
    setMessage(null);
    try {
      const result = await resolveTag(tag, max);
      if (result) onResult(result);
      else setMessage(t('tagEmpty'));
    } catch {
      setMessage(t('tagError'));
    }
  };

  return (
    <div>
      <Select value={value ?? ''} onValueChange={(id) => void choose(id)}>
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
