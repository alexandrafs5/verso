import { cn } from '@/lib/utils';
import type { TagColor } from './types';

const DOT_BG: Record<TagColor, string> = {
  WINE: 'bg-(--tag-wine)',
  TOBACCO: 'bg-(--tag-tobacco)',
  BRASS: 'bg-(--tag-brass)',
  FOREST: 'bg-(--tag-forest)',
  NAVY: 'bg-(--tag-navy)',
  OXBLOOD: 'bg-(--tag-oxblood)',
  SLATE: 'bg-(--tag-slate)',
  SAND: 'bg-(--tag-sand)',
};

/** The color of a tag. Decorative: the tag name or the control label says which one it is. */
export function TagDot({ color, className }: { color: TagColor; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        // The border keeps the dark colors visible on the dark theme.
        'size-2.5 shrink-0 rounded-(--radius-round) border border-muted/60',
        DOT_BG[color],
        className,
      )}
    />
  );
}
