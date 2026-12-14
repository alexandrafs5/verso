'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeftIcon } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { focusRing } from './nav';

type BackButtonProps = {
  /** Where to go when there is no history to go back to (a page opened in a new tab). */
  fallbackHref?: string;
  /** Names the place we go back to ("Library"). Defaults to "Back". */
  label?: string;
  className?: string;
};

/**
 * Text link above the page content, desktop only (DESIGN: below 768px the top bar carries the
 * back arrow). Goes back in the browser history, or to `fallbackHref` on a first entry.
 */
export function BackButton({ fallbackHref = '/home', label, className }: BackButtonProps) {
  const t = useTranslations('common');
  const router = useRouter();

  return (
    <button
      type="button"
      className={cn(
        'mb-7 hidden items-center gap-1.5 rounded-(--radius-chip) text-[13px] text-muted transition-colors duration-150 hover:text-foreground pointer-coarse:min-h-11 md:flex',
        focusRing,
        className,
      )}
      onClick={() => {
        if (window.history.length > 1) router.back();
        else router.push(fallbackHref);
      }}
    >
      <ArrowLeftIcon width={14} height={14} />
      {label ?? t('back')}
    </button>
  );
}
