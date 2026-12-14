'use client';

import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { GRID_COLUMNS } from './library-layout';
import { useLibraryView } from './library-view';

const COVER = 'aspect-[2/3] rounded-l-(--radius-cover-spine) rounded-r-(--radius-cover-open)';

/** The shape of the books while they load, in the stored view. */
export function BooksSkeleton() {
  const view = useLibraryView();

  if (view === 'list') {
    return (
      <div aria-hidden="true" className="divide-y divide-border">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-start gap-4 px-2 py-3">
            <Skeleton className={cn(COVER, 'w-12 shrink-0 md:w-16')} />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-4 w-1/4" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div aria-hidden="true" className={GRID_COLUMNS}>
      {Array.from({ length: 12 }, (_, i) => (
        <Skeleton key={i} className={cn(COVER, 'w-full')} />
      ))}
    </div>
  );
}

/** The first load: header, tabs and books. */
export function LibrarySkeleton() {
  return (
    <div aria-hidden="true">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Skeleton className="h-10.5 w-48 md:h-12" />
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-11 w-40 md:pointer-fine:h-10" />
          <Skeleton className="h-11 w-56 md:pointer-fine:h-10" />
          <Skeleton className="h-11 w-32 md:pointer-fine:h-10" />
        </div>
      </div>
      {/* As tall as the tab row: 44px tabs and their rule. */}
      <div className="mt-6 flex gap-6 overflow-hidden border-b border-border">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex h-11 shrink-0 items-center">
            <Skeleton className="h-5 w-20" />
          </div>
        ))}
      </div>
      {/* The row of tag chips and "Manage tags", which every user has. */}
      <div className="mt-4 flex h-11 items-center justify-end md:pointer-fine:h-8">
        <Skeleton className="h-4 w-24" />
      </div>
      <div className="mt-6">
        <BooksSkeleton />
      </div>
    </div>
  );
}
