import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import bookEnDark from './screenshots/book-en-dark.png';
import bookEnLight from './screenshots/book-en-light.png';
import bookEsDark from './screenshots/book-es-dark.png';
import bookEsLight from './screenshots/book-es-light.png';
import libraryEnDark from './screenshots/library-en-dark.png';
import libraryEnLight from './screenshots/library-en-light.png';
import libraryEsDark from './screenshots/library-es-dark.png';
import libraryEsLight from './screenshots/library-es-light.png';

// Captured from the running app: `pnpm --filter @verso/e2e capture:landing`.
const SHOTS = {
  en: {
    library: { light: libraryEnLight, dark: libraryEnDark },
    book: { light: bookEnLight, dark: bookEnDark },
  },
  es: {
    library: { light: libraryEsLight, dark: libraryEsDark },
    book: { light: bookEsLight, dark: bookEsDark },
  },
};

type ShotProps = {
  images: (typeof SHOTS)['en']['library'];
  alt: string;
  width: number;
  height: number;
  sizes: string;
};

/** One picture per theme. CSS shows one; a lazy image that is hidden is never downloaded. */
function Shot({ images, alt, ...size }: ShotProps) {
  return (['light', 'dark'] as const).map((theme) => (
    <Image
      key={theme}
      src={images[theme]}
      alt={alt}
      {...size}
      className={cn('h-auto w-full', theme === 'light' ? 'dark:hidden' : 'hidden dark:block')}
    />
  ));
}

export function AppPreview() {
  const t = useTranslations('landing.preview');
  const shots = SHOTS[useLocale() === 'es' ? 'es' : 'en'];

  return (
    <section className="border-y border-border bg-surface">
      <div className="mx-auto max-w-(--content-max) px-5 py-24 sm:px-10">
        <h2 className="max-w-[640px] text-[34px] leading-[1.1] sm:text-[44px]">{t('title')}</h2>
        <p className="mt-3.5 mb-0 text-muted">{t('body')}</p>
        <div className="mt-12 flex items-end gap-8">
          <div className="min-w-0 flex-1 overflow-hidden rounded-(--radius-screen) border border-border bg-raised shadow-popover">
            <div aria-hidden="true" className="flex h-[30px] gap-1.5 border-b border-border px-3">
              {[0, 1, 2].map((dot) => (
                <span
                  key={dot}
                  className="size-[9px] self-center rounded-full border border-border"
                />
              ))}
            </div>
            <Shot
              images={shots.library}
              alt={t('libraryAlt')}
              width={1280}
              height={800}
              sizes="(min-width: 900px) 870px, 100vw"
            />
          </div>
          <div className="hidden w-[250px] flex-none overflow-hidden rounded-(--radius-device) border-7 border-(--landing-night) bg-(--landing-night) shadow-popover min-[56.25rem]:block">
            <Shot images={shots.book} alt={t('bookAlt')} width={750} height={1560} sizes="250px" />
          </div>
        </div>
      </div>
    </section>
  );
}
