import { useTranslations } from 'next-intl';

const REASONS = [
  { key: 'editions', numeral: 'i.' },
  { key: 'privacy', numeral: 'ii.' },
  { key: 'readers', numeral: 'iii.' },
] as const;

export function WhyVerso() {
  const t = useTranslations('landing.why');

  return (
    <section className="mx-auto grid max-w-(--content-max) gap-10 px-5 py-28 sm:px-10 min-[56.25rem]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] min-[56.25rem]:gap-12">
      <h2 className="text-[34px] leading-[1.1] sm:text-[44px]">{t('title')}</h2>
      <ol className="m-0 list-none p-0">
        {REASONS.map(({ key, numeral }) => (
          <li
            key={key}
            className="grid grid-cols-[48px_minmax(0,1fr)] gap-4 border-t border-border py-7"
          >
            <span aria-hidden="true" className="font-serif text-2xl text-tobacco italic">
              {numeral}
            </span>
            <div>
              <h3 className="text-[28px] leading-[1.15]">{t(`${key}.title`)}</h3>
              <p className="mt-2 mb-0 max-w-[560px] text-muted">{t(`${key}.body`)}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
