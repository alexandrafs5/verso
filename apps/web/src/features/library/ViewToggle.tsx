'use client';

import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { GridIcon, ListIcon } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { type LibraryView, saveLibraryView, useLibraryView } from './library-view';

const VIEWS: { view: LibraryView; Icon: typeof GridIcon }[] = [
  { view: 'grid', Icon: GridIcon },
  { view: 'list', Icon: ListIcon },
];

/** Icon plus text label, as the UI rules ask. */
export function ViewToggle() {
  const t = useTranslations('libraryPage');
  const current = useLibraryView();

  return (
    <div
      role="group"
      aria-label={t('viewLabel')}
      className="flex rounded-(--radius-button) border border-border bg-surface p-0.5"
    >
      {VIEWS.map(({ view, Icon }) => (
        <button
          key={view}
          type="button"
          aria-pressed={current === view}
          onClick={() => saveLibraryView(view)}
          className={cn(
            'inline-flex min-h-11 items-center gap-2 rounded-(--radius-chip) px-3 text-sm font-medium text-muted md:min-h-9',
            'hover:text-foreground aria-pressed:bg-raised aria-pressed:text-foreground',
            focusRing,
          )}
        >
          <Icon aria-hidden="true" />
          {t(view)}
        </button>
      ))}
    </div>
  );
}
