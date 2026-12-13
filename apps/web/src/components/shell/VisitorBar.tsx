'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { focusRing } from './nav';

/** The slim top bar of a visitor with no session: wordmark, Sign in, Sign up (SPEC 46). */
export function VisitorBar({ signInHref }: { signInHref: string }) {
  const t = useTranslations('shell');
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background md:bg-surface">
      <div className="flex h-14 items-center justify-between gap-4 px-4 md:h-16 md:px-10">
        <Link
          href="/"
          className={cn(
            'rounded-(--radius-chip) font-serif text-[28px] leading-none font-medium text-foreground italic pointer-coarse:py-2 md:text-[30px]',
            focusRing,
          )}
        >
          {t('wordmark')}
        </Link>
        <nav aria-label={t('visitorNav')} className="flex items-center gap-2">
          <Link href={signInHref} className={cn(buttonVariants({ variant: 'ghost' }), focusRing)}>
            {t('signIn')}
          </Link>
          <Link href="/sign-up" className={cn(buttonVariants(), focusRing)}>
            {t('signUp')}
          </Link>
        </nav>
      </div>
    </header>
  );
}
