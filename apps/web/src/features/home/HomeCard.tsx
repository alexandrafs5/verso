import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { SectionLabel } from './SectionLabel';

/** A boxed panel of Home with its own label (SPEC 29, DESIGN S1). */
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
        'flex min-h-40 flex-col rounded-(--radius-card) border border-border bg-surface p-6',
        className,
      )}
    >
      <SectionLabel id={headingId}>{heading}</SectionLabel>
      {children}
    </section>
  );
}
