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

/** Icon-only segmented control, as in the design prototype; each button carries its name. */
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
            'inline-flex min-h-11 w-11 items-center justify-center rounded-(--radius-chip) text-muted md:pointer-fine:h-[34px] md:pointer-fine:min-h-0 md:pointer-fine:w-9',
            'hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground',
            focusRing,
          )}
        >
          <Icon aria-hidden="true" />
          <span className="sr-only">{t(view)}</span>
        </button>
      ))}
    </div>
  );
}
