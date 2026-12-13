import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const COVER = 'aspect-[2/3] rounded-l-(--radius-cover-spine) rounded-r-(--radius-cover-open)';

/** The shape of the header, the favorites and the first tab while they load. */
export function ProfileSkeleton({ label }: { label?: string }) {
  return (
    <div className="w-full">
      {label ? (
        <p role="status" className="sr-only">
          {label}
        </p>
      ) : null}
      <div aria-hidden="true" className="space-y-10">
        <div className="flex flex-col items-center gap-6 md:flex-row md:items-start">
          <Skeleton className="size-24 rounded-full md:size-28" />
          <div className="w-full flex-1 space-y-3">
            <Skeleton className="h-10 w-1/2" />
            <Skeleton className="h-5 w-1/4" />
            <Skeleton className="h-4 w-full max-w-md" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </div>
        <div className="grid max-w-[560px] grid-cols-4 gap-3 md:gap-5">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className={cn(COVER, 'w-full')} />
          ))}
        </div>
        <TabBodySkeleton />
      </div>
    </div>
  );
}

/** The covers of a library tab while they load. */
export function TabBodySkeleton() {
  return (
    <div
      aria-hidden="true"
      className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4 md:gap-x-7 desktop:grid-cols-6"
    >
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className={cn(COVER, 'w-full')} />
      ))}
    </div>
  );
}

/** Rows of a review or highlight list while they load. */
export function RowsSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-6">
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="flex items-start gap-4">
          <Skeleton className={cn(COVER, 'w-12 shrink-0 md:w-16')} />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        </div>
      ))}
    </div>
  );
}
