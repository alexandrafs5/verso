import { useTranslations } from 'next-intl';
import { ActivityIcon, BookmarkIcon, LibraryIcon, StatsIcon } from '@/components/ui/icons';

const FEATURES = [
  { key: 'library', Icon: LibraryIcon },
  { key: 'progress', Icon: ActivityIcon },
  { key: 'notes', Icon: BookmarkIcon },
  { key: 'stats', Icon: StatsIcon },
] as const;

export function Features() {
  const t = useTranslations('landing');

  return (
    <section
      aria-label={t('featuresLabel')}
      className="mx-auto max-w-(--content-max) px-5 pt-10 pb-24 sm:px-10"
    >
      <ul className="m-0 grid list-none gap-10 p-0 sm:grid-cols-2 min-[56.25rem]:grid-cols-4 min-[56.25rem]:gap-12">
        {FEATURES.map(({ key, Icon }) => (
          <li key={key} className="border-t border-brass pt-6">
            <Icon width="28" height="28" className="text-accent-text" />
            <h2 className="mt-4 text-[26px] leading-[1.15]">{t(`features.${key}.title`)}</h2>
            <p className="mt-2.5 mb-0 text-[15px] leading-6 text-pretty text-muted">
              {t(`features.${key}.body`)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
