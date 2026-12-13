import { useTranslations } from 'next-intl';

const REPOSITORY_URL = 'https://github.com/alexandrafs5/verso';

export function LandingFooter() {
  const t = useTranslations();

  return (
    <footer className="bg-(--landing-night) text-sm text-(--landing-muted) [--focus-ring:var(--landing-brass)]">
      <div className="mx-auto flex max-w-(--content-max) flex-wrap items-center justify-between gap-6 px-5 py-10 sm:px-10">
        <span className="font-serif text-[26px] font-medium text-(--landing-ink) italic">
          {t('shell.wordmark')}
        </span>
        <a href={REPOSITORY_URL} className="inline-flex h-11 items-center text-(--landing-muted)">
          {t('landing.footer.github')}
        </a>
        {/* The year of this render: the page is rendered per request. */}
        <span>{t('landing.footer.rights', { year: String(new Date().getFullYear()) })}</span>
      </div>
    </footer>
  );
}
