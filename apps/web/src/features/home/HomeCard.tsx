import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** A boxed section of Home with its own heading (SPEC 29). */
export function HomeCard({
  headingId,
  heading,
  children,
  className,
}: {
  headingId: string;
  heading: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        'flex min-h-40 flex-col gap-3 rounded-(--radius-card) border border-border bg-surface p-5',
        className,
      )}
    >
      <h2 id={headingId} className="text-h3 font-serif">
        {heading}
      </h2>
      {children}
    </section>
  );
}
