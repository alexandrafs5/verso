import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** The small uppercase label every Home section starts with (DESIGN S1 look). */
export function SectionLabel({
  id,
  children,
  className,
}: {
  id: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <h2
      id={id}
      className={cn(
        'font-sans text-[13px] font-semibold tracking-[0.08em] text-muted uppercase',
        className,
      )}
    >
      {children}
    </h2>
  );
}
