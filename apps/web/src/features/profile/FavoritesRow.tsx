'use client';

import { type ProfileBook, pickCoverTone } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import { PlusIcon } from '@/components/ui/icons';
import { BookCover } from '@/components/verso';
import { workHref } from '@/features/catalog/hrefs';
import { SectionLabel } from '@/features/home/SectionLabel';
import { useAuthorLine } from '@/lib/use-author-line';
import { cn } from '@/lib/utils';
import { FavoritesDialog } from './FavoritesDialog';

export const FAVORITES_SLOTS = 4;

const ROW = 'grid max-w-[560px] grid-cols-4 gap-3 md:gap-5';

/**
 * Four pinned covers above the tabs (DESIGN S11). Another reader sees the filled ones only, and
 * nothing when there are none. The owner sees four slots and a way to change them.
 */
export function FavoritesRow({
  username,
  favorites,
  isOwner,
}: {
  username: string;
  favorites: ProfileBook[];
  isOwner: boolean;
}) {
  const t = useTranslations('profile.favorites');
  const tFavorites = useTranslations('profile.favorites');
  const authorLine = useAuthorLine();
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);

  if (!isOwner && favorites.length === 0) return null;

  const openDialog = (button: HTMLElement) => {
    opener.current = button;
    setOpen(true);
  };

  return (
    <section aria-labelledby="profile-favorites" className="mt-10">
      <div className="mb-3 flex items-center justify-between gap-3">
        <SectionLabel id="profile-favorites">{t('heading')}</SectionLabel>
        {isOwner && favorites.length > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={(event) => openDialog(event.currentTarget)}
          >
            {t('change')}
          </Button>
        ) : null}
      </div>
      <ul className={ROW}>
        {favorites.map((book) => (
          <li key={book.workRef} className="min-w-0">
            <Link
              href={workHref(book.workRef)}
              className={cn('block rounded-(--radius-card)', focusRing)}
            >
              <BookCover
                size="md"
                title={book.title}
                author={book.authors[0]}
                coverUrl={book.coverUrl}
                coverAlt={
                  book.authors.length > 0
                    ? t('coverAltBy', { title: book.title, authors: authorLine(book.authors) })
                    : t('coverAlt', { title: book.title })
                }
                tone={pickCoverTone(book.title)}
                className="w-full"
              />
            </Link>
          </li>
        ))}
        {isOwner
          ? Array.from({ length: FAVORITES_SLOTS - favorites.length }, (_, i) => {
              const position = favorites.length + i + 1;
              return (
                <li key={`empty-${position}`} className="min-w-0">
                  <button
                    type="button"
                    aria-label={t('emptySlot', { position })}
                    onClick={(event) => openDialog(event.currentTarget)}
                    className={cn(
                      'flex aspect-[2/3] w-full items-center justify-center rounded-(--radius-card) border border-dashed border-border text-muted',
                      'transition-colors duration-(--duration-fast) hover:bg-surface hover:text-foreground',
                      focusRing,
                    )}
                  >
                    <span className="flex flex-col items-center gap-1 px-1 text-center text-[11px] leading-tight">
                      <PlusIcon aria-hidden="true" />
                      {tFavorites('empty')}
                    </span>
                  </button>
                </li>
              );
            })
          : null}
      </ul>
      {open ? (
        <FavoritesDialog
          username={username}
          current={favorites}
          opener={opener.current}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </section>
  );
}
