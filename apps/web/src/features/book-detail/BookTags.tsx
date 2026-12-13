'use client';

import type { LibraryDetail } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { XIcon } from '@/components/ui/icons';
import { TagDot } from '@/components/verso';
import { TAGS_HREF } from '@/features/library/LibraryFilters';
import { useTags } from '@/features/tags/use-tags';
import { cn } from '@/lib/utils';
import { useSetBookTags } from './use-book-detail';

/** The tags of S8: a chip per tag with a remove button, and a menu to add one (SPEC 28). */
export function BookTags({ book }: { book: LibraryDetail }) {
  const t = useTranslations('bookDetail');
  const tags = useTags();
  const save = useSetBookTags(book.userBookId);
  const own = new Set(book.tags.map((tag) => tag.id));
  const available = (tags.data?.items ?? []).filter((tag) => !own.has(tag.id));
  const ids = book.tags.map((tag) => tag.id);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="w-[88px] text-[13px] text-muted">{t('tags')}</p>
      <div className="contents">
        {book.tags.map((tag) => (
          <span
            key={tag.id}
            className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-(--radius-chip) border border-border pr-1 pl-[9px] text-[13px] pointer-coarse:h-11 pointer-coarse:pr-0"
          >
            <TagDot color={tag.color} />
            <span className="truncate">{tag.name}</span>
            <button
              type="button"
              aria-label={t('removeTag', { name: tag.name })}
              disabled={save.isPending}
              onClick={() => save.mutate(ids.filter((id) => id !== tag.id))}
              className={cn(
                'inline-flex size-5 items-center justify-center pointer-coarse:size-11 rounded-(--radius-chip) text-muted hover:text-foreground disabled:opacity-50',
                focusRing,
              )}
            >
              <XIcon aria-hidden="true" width={12} height={12} />
            </button>
          </span>
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger asChild disabled={save.isPending}>
            <button
              type="button"
              className={cn(
                'inline-flex h-7 items-center pointer-coarse:h-11 rounded-(--radius-chip) border border-dashed border-border px-[9px] text-[13px] text-muted transition-colors hover:border-muted hover:text-foreground disabled:opacity-50',
                focusRing,
              )}
            >
              {t('addTag')}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-w-64">
            {available.map((tag) => (
              <DropdownMenuItem key={tag.id} onSelect={() => save.mutate([...ids, tag.id])}>
                <TagDot color={tag.color} />
                <span className="truncate">{tag.name}</span>
              </DropdownMenuItem>
            ))}
            {available.length > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem asChild>
              <Link href={TAGS_HREF}>{t('manageTags')}</Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
