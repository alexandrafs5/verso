'use client';

import { type UserSearchItem, type WorkSummary, pickCoverTone } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';
import { BookCover } from '@/components/verso';
import { useAuthorLine } from '@/lib/use-author-line';
import { cn } from '@/lib/utils';
import { UserResultContent } from './UserResultRow';

export type QuickOption =
  | { kind: 'recent'; text: string }
  | { kind: 'work'; work: WorkSummary }
  | { kind: 'user'; user: UserSearchItem }
  | { kind: 'all' };

export type QuickStatus = 'loading' | 'error' | 'empty' | 'ready';

type Props = {
  listId: string;
  query: string;
  status: QuickStatus;
  works: WorkSummary[];
  /** Up to 5 users, listed after the works (SPEC 44). Empty draws no group. */
  users: UserSearchItem[];
  /** Index in the option list of the footer item: after the works and the users. */
  footerIndex: number;
  activeIndex: number;
  optionId: (index: number) => string;
  onActivate: (option: QuickOption) => void;
  onRetry: () => void;
  busy: boolean;
};

const groupHeading = 'px-3 pt-2 pb-1 text-xs font-medium tracking-wide text-muted uppercase';
const rowBase = 'flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left';

export function QuickResults({
  listId,
  query,
  status,
  works,
  users,
  footerIndex,
  activeIndex,
  optionId,
  onActivate,
  onRetry,
  busy,
}: Props) {
  const authorLine = useAuthorLine();
  const t = useTranslations('search');
  const tp = useTranslations('search.page');
  const groupId = `${listId}-users`;

  return (
    <div aria-busy={busy}>
      {status === 'loading' ? (
        <div role="status" aria-label={t('searching')} className="space-y-2 px-3 py-2">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="h-12 w-8 shrink-0" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {status === 'error' ? (
        <div role="alert" className="flex items-center justify-between gap-3 px-3 py-3 text-sm">
          <span className="text-muted">{t('quickError')}</span>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={onRetry}
            className="rounded-(--radius-chip) px-2 py-1 text-accent-text hover:underline"
          >
            {t('retry')}
          </button>
        </div>
      ) : null}

      {status === 'empty' ? (
        <p className="px-3 py-3 text-sm text-muted">{t('noMatch', { query })}</p>
      ) : null}

      <div id={listId} role="listbox" aria-label={t('results')}>
        {users.length > 0 && works.length > 0 ? (
          <div role="presentation" className={groupHeading}>
            {t('quickBooks')}
          </div>
        ) : null}
        {works.map((work, index) => {
          const authors = authorLine(work.authors.map((a) => a.name));
          return (
            <div
              key={work.ref}
              id={optionId(index)}
              role="option"
              aria-selected={index === activeIndex}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onActivate({ kind: 'work', work })}
              className={cn(rowBase, index === activeIndex ? 'bg-surface' : 'hover:bg-surface')}
            >
              <BookCover
                size="sm"
                title={work.title}
                author={authors || undefined}
                coverUrl={work.coverUrl}
                coverAlt={tp('coverAlt', { title: work.title })}
                tone={pickCoverTone(work.title)}
                className="w-8"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-serif text-base text-foreground">
                  {work.title}
                </span>
                {authors ? (
                  <span className="block truncate text-xs text-muted">{authors}</span>
                ) : null}
              </span>
            </div>
          );
        })}

        {users.length > 0 ? (
          <div role="group" aria-labelledby={groupId}>
            <div
              id={groupId}
              role="presentation"
              className={cn(groupHeading, works.length > 0 && 'border-t border-border')}
            >
              {t('quickUsers')}
            </div>
            {users.map((user, offset) => {
              const index = works.length + offset;
              return (
                <div
                  key={user.id}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === activeIndex}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onActivate({ kind: 'user', user })}
                  className={cn(rowBase, index === activeIndex ? 'bg-surface' : 'hover:bg-surface')}
                >
                  <UserResultContent user={user} />
                </div>
              );
            })}
          </div>
        ) : null}

        <div
          id={optionId(footerIndex)}
          role="option"
          aria-selected={footerIndex === activeIndex}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onActivate({ kind: 'all' })}
          className={cn(
            rowBase,
            'border-t border-border text-sm text-accent-text',
            footerIndex === activeIndex ? 'bg-surface' : 'hover:bg-surface',
          )}
        >
          {t('seeAll')}
        </div>
      </div>
    </div>
  );
}
