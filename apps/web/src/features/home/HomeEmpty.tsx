'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

/** The new-user state: add the book you are reading (SPEC 29). */
export function HomeEmpty() {
  const t = useTranslations('home.empty');
  const router = useRouter();
  const [query, setQuery] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const q = query.trim();
    if (q) router.push(`/search?q=${encodeURIComponent(q)}`);
  };

  return (
    <section aria-labelledby="home-empty" className="mt-8 max-w-xl">
      <h2 id="home-empty">{t('heading')}</h2>
      <form onSubmit={submit} role="search" className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label={t('searchLabel')}
          placeholder={t('searchPlaceholder')}
          autoComplete="off"
        />
        <Button type="submit">{t('searchAction')}</Button>
      </form>
    </section>
  );
}
