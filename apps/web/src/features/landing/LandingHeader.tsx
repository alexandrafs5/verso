import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export function LandingHeader() {
  const t = useTranslations();

  return (
    <header className="relative mx-auto flex max-w-(--content-max) flex-wrap items-center justify-between gap-3 px-5 py-6 sm:px-10">
      <span className="font-serif text-[32px] leading-none font-medium italic">
        {t('shell.wordmark')}
      </span>
      <div className="flex gap-2">
        <Button
          asChild
          variant="ghost"
          className="text-(--landing-ink) hover:bg-(--landing-ink)/10"
        >
          <Link href="/sign-in">{t('landing.signIn')}</Link>
        </Button>
        <Button
          asChild
          className="bg-(--landing-accent) text-(--landing-on-accent) hover:bg-(--landing-accent-hover)"
        >
          <Link href="/sign-up">{t('landing.createAccount')}</Link>
        </Button>
      </div>
    </header>
  );
}
