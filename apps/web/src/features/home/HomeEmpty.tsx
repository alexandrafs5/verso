'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { SearchIcon } from '@/components/ui/icons';
import { Input } from '@/components/ui/input';

/** The new-user state: add the book you are reading (SPEC 29). */
export function HomeEmpty() {
  const t = useTranslations('home.empty');
  const tHome = useTranslations('home');
  const router = useRouter();
  const [query, setQuery] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const q = query.trim();
    if (q) router.push(`/search?q=${encodeURIComponent(q)}`);
  };

  return (
    <section aria-labelledby="home-empty" className="mt-6 max-w-[640px] md:mt-10">
      <h2 id="home-empty" className="text-[34px] leading-[1.08] text-balance md:text-[56px]">
        {t('heading')}
      </h2>
      <p className="mt-3.5 text-base leading-[26px] text-muted">{t('body')}</p>
      <form onSubmit={submit} role="search" className="mt-7 flex flex-col gap-3">
        <div className="relative">
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-muted"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label={t('searchLabel')}
            placeholder={t('searchPlaceholder')}
            autoComplete="off"
            className="h-12 pl-[42px] text-base md:pointer-fine:h-12 md:text-base"
          />
        </div>
        <Button type="submit" className="self-start px-5">
          {t('searchAction')}
        </Button>
      </form>
      <Button asChild variant="secondary" className="mt-6">
        <Link href="/import">{tHome('importGoodreads')}</Link>
      </Button>
    </section>
  );
}
