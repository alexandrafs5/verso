'use client';

import { useTranslations } from 'next-intl';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { focusRing } from '@/components/shell/nav';
import { cn } from '@/lib/utils';

/** A note keeps its line breaks and shows six lines until "Read more" (DESIGN S8). */
export function CollapsibleText({ text }: { text: string }) {
  const t = useTranslations('annotations');
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const paragraph = useRef<HTMLParagraphElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    const element = paragraph.current;
    if (!element || expanded) return;
    const measure = () => setOverflows(element.scrollHeight > element.clientHeight + 1);
    measure();
    // The width changes the number of lines.
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, expanded]);

  return (
    <div className="min-w-0">
      <p
        ref={paragraph}
        id={id}
        className={cn('break-words whitespace-pre-wrap', !expanded && 'line-clamp-6')}
      >
        {text}
      </p>
      {overflows || expanded ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded((value) => !value)}
          className={cn(
            'mt-1 inline-flex min-h-11 items-center text-sm font-medium text-accent-text underline-offset-4 hover:underline pointer-coarse:min-w-11 md:pointer-fine:min-h-8',
            focusRing,
          )}
        >
          {expanded ? t('showLess') : t('readMore')}
        </button>
      ) : null}
    </div>
  );
}
