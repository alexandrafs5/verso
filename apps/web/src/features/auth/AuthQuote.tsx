'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import type { AuthQuote as Quote } from './quotes';

// The quote is chosen on the server (see the auth layout), so the server HTML and the client
// render the same one: no hydration mismatch and no visible swap after load.
export function AuthQuote({ quote, className }: { quote: Quote; className?: string }) {
  const t = useTranslations();

  return (
    <aside
      aria-label={t('auth.quoteLabel')}
      className={cn(
        'relative flex flex-col justify-between gap-5 overflow-hidden bg-(--tag-wine) px-5 pt-5 pb-6 text-(--cover-ink) md:px-16 md:py-12',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-[200px] -left-40 hidden size-[560px] rounded-full bg-[radial-gradient(circle,rgb(214_160_90/0.16),rgb(214_160_90/0)_65%)] md:block"
      />
      <Link
        href="/"
        className="relative w-fit rounded-(--radius-chip) font-serif text-[26px] leading-none font-medium text-(--cover-ink) italic outline-none pointer-coarse:py-2.5 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-4 focus-visible:outline-(--cover-ink) md:text-[32px]"
      >
        {t('shell.wordmark')}
      </Link>

      <figure className="relative m-0 max-w-[520px]">
        <span aria-hidden="true" className="mb-8 hidden h-px w-12 bg-brass md:block" />
        <blockquote className="m-0 font-serif text-[22px] leading-[1.2] font-medium text-balance italic md:text-[44px]">
          {quote.text}
        </blockquote>
        <figcaption className="mt-2.5 text-xs tracking-[0.14em] text-(--cover-ink)/85 uppercase md:mt-6">
          {quote.author}
        </figcaption>
      </figure>

      <p className="relative m-0 hidden text-xs text-(--cover-ink)/80 md:block">
        {t('auth.newPassage')}
      </p>
    </aside>
  );
}
