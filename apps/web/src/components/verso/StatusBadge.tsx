import { cn } from '@/lib/utils';

type StatusBadgeProps = {
  /** Translated status name. */
  label: string;
  /** Times read, shown after the status. Both texts are supplied by the caller. */
  count?: { short: string; accessible: string };
  className?: string;
};

/**
 * The status of a book in the library, on a corner of its cover (DESIGN S5). A dark chip with
 * light text, as in the design prototype, so it stays legible on any cover.
 */
export function StatusBadge({ label, count, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full flex-wrap items-center gap-x-1 rounded-(--radius-chip) bg-[rgb(30_26_23/0.85)] px-[7px] py-[3px] text-[11px] font-medium text-(--cover-ink)',
        className,
      )}
    >
      <span className="break-words">{label}</span>
      {count ? (
        <>
          <span aria-hidden="true">{count.short}</span>
          <span className="sr-only">{count.accessible}</span>
        </>
      ) : null}
    </span>
  );
}
