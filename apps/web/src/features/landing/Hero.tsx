import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { CONTENT_ID } from '@/components/shell/SkipLink';
import { Button } from '@/components/ui/button';
import { Bookshelf } from './Bookshelf';
import { LandingHeader } from './LandingHeader';

// "The library at night" (DESIGN P1): dark in both themes, then it fades into the page.
export function Hero() {
  const t = useTranslations('landing');

  return (
    <div className="relative overflow-hidden bg-(--landing-night) text-(--landing-ink) [--focus-ring:var(--landing-brass)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-[180px] -right-[120px] size-[760px] animate-[landing-glow_6s_ease-in-out_infinite] rounded-full bg-[radial-gradient(circle,var(--landing-lamp),transparent_70%)]"
      />
      <LandingHeader />
      {/* The header sits inside <main> here, so the skip target is the content under it. */}
      <div
        id={CONTENT_ID}
        tabIndex={-1}
        className="outline-none relative mx-auto grid max-w-(--content-max) items-center gap-12 px-5 pt-8 sm:px-10 min-[56.25rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] min-[56.25rem]:gap-16 min-[56.25rem]:pt-12"
      >
        <div>
          <div aria-hidden="true" className="mb-7 h-px w-12 bg-(--landing-brass)" />
          <h1 className="text-5xl leading-[1.02] tracking-tight text-balance sm:text-[56px] min-[56.25rem]:text-[72px]">
            {t('headline')}
          </h1>
          <p className="mt-6 mb-0 max-w-[440px] text-lg leading-7 text-pretty text-(--landing-muted)">
            {t('subheadline')}
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-6">
            <Button
              asChild
              size="lg"
              className="bg-(--landing-accent) text-(--landing-on-accent) hover:bg-(--landing-accent-hover)"
            >
              <Link href="/sign-up">{t('createAccount')}</Link>
            </Button>
            <Link
              href="/sign-in"
              className="inline-flex h-11 items-center text-[15px] font-medium text-(--landing-ink) no-underline"
            >
              <span className="border-b border-(--landing-brass) pb-0.5">{t('signIn')}</span>
            </Link>
          </div>
        </div>
        <Bookshelf />
      </div>
      <div
        aria-hidden="true"
        className="h-40 bg-linear-to-b from-(--landing-night) via-(--landing-dusk) to-(--background) sm:h-[220px]"
      />
    </div>
  );
}
