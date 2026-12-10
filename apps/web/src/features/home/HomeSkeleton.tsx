'use client';

import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';

/** Greeting and every section while Home loads; sized like the real thing. */
export function HomeSkeleton() {
  const t = useTranslations('home');

  return (
    <div aria-busy="true">
      <p role="status" className="sr-only">
        {t('loading')}
      </p>
      <Skeleton className="h-10 w-72 max-w-full" />
      <Skeleton className="mt-2 h-5 w-56 max-w-full" />
      <Skeleton className="mt-8 h-8 w-48" />
      <div className="mt-3 flex gap-4 overflow-hidden">
        {[0, 1, 2].map((key) => (
          <div key={key} className="flex w-44 shrink-0 flex-col gap-2 md:w-48">
            <Skeleton className="aspect-[2/3] w-full" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-11 w-full md:h-8" />
          </div>
        ))}
      </div>
      <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((key) => (
          <Skeleton
            key={key}
            className={`h-40 w-full ${key === 2 ? 'md:col-span-2 lg:col-span-1' : ''}`}
          />
        ))}
      </div>
      <Skeleton className="mt-8 h-8 w-40" />
      <div className="mt-3 flex gap-4 overflow-hidden">
        {[0, 1, 2, 3].map((key) => (
          <Skeleton key={key} className="aspect-[2/3] w-28 shrink-0" />
        ))}
      </div>
    </div>
  );
}
