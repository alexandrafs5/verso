'use client';

import type { LibraryDetail } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { PlusIcon, XIcon } from '@/components/ui/icons';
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
    <div className="space-y-1">
      <p className="text-sm font-medium">{t('tags')}</p>
      <div className="flex flex-wrap items-center gap-2">
        {book.tags.length === 0 ? <span className="text-sm text-muted">{t('noTags')}</span> : null}
        {book.tags.map((tag) => (
          <span
            key={tag.id}
            className="inline-flex min-h-8 max-w-full items-center gap-2 rounded-(--radius-chip) border border-border bg-surface pr-1 pl-2.5 text-sm"
          >
            <TagDot color={tag.color} />
            <span className="truncate">{tag.name}</span>
            <button
              type="button"
              aria-label={t('removeTag', { name: tag.name })}
              disabled={save.isPending}
              onClick={() => save.mutate(ids.filter((id) => id !== tag.id))}
              className={cn(
                'inline-flex size-8 items-center justify-center rounded-(--radius-chip) text-muted hover:text-foreground disabled:opacity-50',
                focusRing,
              )}
            >
              <XIcon aria-hidden="true" />
            </button>
          </span>
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger asChild disabled={save.isPending}>
            <Button variant="secondary" size="sm">
              <PlusIcon />
              {t('addTag')}
            </Button>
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
