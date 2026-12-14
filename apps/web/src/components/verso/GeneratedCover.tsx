import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import type { CoverTone } from './types';

const TONE_BG: Record<CoverTone, string> = {
  wine: 'bg-(--tag-wine)',
  tobacco: 'bg-(--tag-tobacco)',
  forest: 'bg-(--tag-forest)',
  navy: 'bg-(--tag-navy)',
  oxblood: 'bg-(--tag-oxblood)',
  slate: 'bg-(--tag-slate)',
};

type GeneratedCoverProps = Omit<ComponentProps<'div'>, 'children'> & {
  title: string;
  author?: string;
  tone: CoverTone;
  /** The large cover of a book page: a deeper shadow. */
  hero?: boolean;
};

// Fills its parent at 2:3. Type scales with the cover width through container query units.
// Spine strip, inset frame and shadow follow the design prototype.
export function GeneratedCover({
  title,
  author,
  tone,
  hero,
  className,
  ...props
}: GeneratedCoverProps) {
  return (
    <div
      className={cn(
        '@container relative aspect-[2/3] w-full overflow-hidden',
        hero ? 'shadow-(--shadow-cover-hero)' : 'shadow-(--shadow-cover)',
        'rounded-l-(--radius-cover-spine) rounded-r-(--radius-cover-open)',
        TONE_BG[tone],
        className,
      )}
      {...props}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-[6%] bg-(--cover-spine)"
      />
      <div className="absolute inset-[7%] box-border flex flex-col items-center justify-between border border-(--cover-frame) px-[8%] pt-[16%] pb-[9%] text-center">
        <span className="line-clamp-5 font-serif text-[length:13cqw] leading-[1.08] font-medium text-(--cover-ink) italic text-balance">
          {title}
        </span>
        {author ? (
          <span className="line-clamp-2 text-[length:max(5px,4.6cqw)] leading-tight tracking-[0.14em] text-(--cover-ink)/80 uppercase">
            {author}
          </span>
        ) : null}
      </div>
    </div>
  );
}
