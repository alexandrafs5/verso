import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { GRID_COLUMNS } from './library-layout';

/** The shape of the books while they load. */
export function BooksSkeleton() {
  return (
    <div aria-hidden="true" className={GRID_COLUMNS}>
      {Array.from({ length: 12 }, (_, i) => (
        <Skeleton
          key={i}
          className="aspect-[2/3] w-full rounded-l-(--radius-cover-spine) rounded-r-(--radius-cover-open)"
        />
      ))}
    </div>
  );
}

/** The first load: header, tabs and books. */
export function LibrarySkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn(className)}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Skeleton className="h-12 w-48" />
        <Skeleton className="h-11 w-32 md:h-10" />
      </div>
      <div className="mt-6 flex gap-6 overflow-hidden border-b border-border pb-3">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-5 w-20 shrink-0" />
        ))}
      </div>
      <div className="mt-6">
        <BooksSkeleton />
      </div>
    </div>
  );
}
