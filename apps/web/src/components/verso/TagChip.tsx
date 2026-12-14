import { CheckIcon } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { TagDot } from './TagDot';
import type { TagColor } from './types';

type TagChipProps = {
  name: string;
  color: TagColor;
  selected?: boolean;
  /** When set the chip is a toggle button; otherwise it is static. */
  onToggle?: () => void;
  className?: string;
};

// Colored dot + name. Text stays foreground so contrast holds in light and dark.
export function TagChip({ name, color, selected = false, onToggle, className }: TagChipProps) {
  const content = (
    <>
      <TagDot color={color} />
      <span className="truncate">{name}</span>
      {/* A shape, so the selection does not depend on a faint color. */}
      {selected ? <CheckIcon aria-hidden="true" className="shrink-0" /> : null}
    </>
  );

  const base = cn(
    'inline-flex max-w-full items-center gap-1.5 rounded-(--radius-chip) border px-2.5 text-[13px] text-foreground',
    selected ? 'border-accent bg-raised' : 'border-border bg-surface',
    className,
  );

  if (!onToggle) {
    return <span className={cn(base, 'min-h-7')}>{content}</span>;
  }

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className={cn(
        base,
        'min-h-11 transition-colors duration-(--duration-fast) hover:bg-raised md:pointer-fine:min-h-[30px]',
      )}
    >
      {content}
    </button>
  );
}
