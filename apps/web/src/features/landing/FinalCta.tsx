import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export function FinalCta() {
  const t = useTranslations('landing');

  return (
    <section className="bg-(--tag-wine) px-5 py-28 text-center text-(--cover-ink) [--focus-ring:var(--cover-ink)] sm:px-10">
      <div className="mx-auto flex max-w-[800px] flex-col items-center">
        <span aria-hidden="true" className="h-px w-12 bg-(--landing-brass)" />
        <h2 className="mt-7 text-5xl leading-[1.05] sm:text-[72px]">{t('cta.title')}</h2>
        <p className="mt-4 mb-0 text-[17px] text-(--cover-ink)/85">{t('cta.body')}</p>
        <Button
          asChild
          size="lg"
          className="mt-9 bg-(--cover-ink) font-semibold text-(--tag-wine) hover:bg-(--landing-on-accent)"
        >
          <Link href="/sign-up">{t('createAccount')}</Link>
        </Button>
      </div>
    </section>
  );
}
