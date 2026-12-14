'use client';

import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';

/** Greeting and every section while Home loads; sized like the real thing. */
export function HomeSkeleton() {
  const t = useTranslations('home');

  return (
    <div aria-busy="true" className="flex flex-col gap-10 md:gap-14">
      <p role="status" className="sr-only">
        {t('loading')}
      </p>
      <div>
        <Skeleton className="h-10 w-72 max-w-full" />
        <Skeleton className="mt-3 h-5 w-56 max-w-full" />
      </div>
      <div>
        <Skeleton className="mb-5 h-4 w-40" />
        <div className="flex gap-5 overflow-hidden">
          {[0, 1].map((key) => (
            <Skeleton
              key={key}
              className="h-[210px] w-[300px] shrink-0 md:h-[250px] md:w-[372px]"
            />
          ))}
        </div>
      </div>
      <div className="grid gap-5 md:grid-cols-3">
        {[0, 1, 2].map((key) => (
          <Skeleton key={key} className="h-40 w-full" />
        ))}
      </div>
      <div>
        <Skeleton className="mb-5 h-4 w-40" />
        <Skeleton className="h-24 w-full max-w-[820px]" />
      </div>
      <div>
        <Skeleton className="mb-5 h-4 w-32" />
        <div className="grid grid-cols-3 gap-3.5 md:grid-cols-6 md:gap-7">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="aspect-[2/3] w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
