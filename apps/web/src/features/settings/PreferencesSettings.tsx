'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { Me, RatingStyle, Settings, UpdateSettingsInput } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { isStarStyle } from '@/components/verso/RatingDisplay';
import { useRestoreFocus } from '@/features/auth/use-restore-focus';
import { useUpdateSettings } from '@/features/me/use-me';
import { ChoiceGroup } from '@/features/onboarding/ChoiceGroup';
import { ApiError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { SettingsSection } from './SettingsSection';

type Family = 'STARS' | 'DECIMAL_10' | 'HUNDRED';

/** "UTC" is the column default but engines leave it out of the list. */
const timeZones = (current: string): string[] =>
  [...new Set(['UTC', current, ...Intl.supportedValuesOf('timeZone')])].sort();

function PreferencesForm({ me }: { me: Me }) {
  const t = useTranslations('preferences');
  const tLocale = useTranslations('locale');
  const tOnboarding = useTranslations('onboarding');
  const tCommon = useTranslations('common');
  const update = useUpdateSettings();
  const queryClient = useQueryClient();
  const settings = me.settings;
  const disabled = update.isPending;
  useRestoreFocus(disabled);

  function save(change: UpdateSettingsInput) {
    if (update.isPending) return;
    update.mutate(change, {
      onSuccess: () => {
        toast.success(t('saved'));
        // "Today" moved: what was computed from it is stale.
        if (change.timeZone) {
          void queryClient.invalidateQueries({ queryKey: queryKeys.home });
          void queryClient.invalidateQueries({ queryKey: ['stats'] });
        }
      },
      onError: (error) => {
        const limited = error instanceof ApiError && error.code === 'RATE_LIMITED';
        toast.error(limited ? tCommon('rateLimited') : t('saveError'));
      },
    });
  }

  const family: Family = isStarStyle(settings.ratingStyle)
    ? 'STARS'
    : (settings.ratingStyle as Family);

  return (
    <div className="flex flex-col gap-8">
      <Group title={tOnboarding('rating.groupLabel')}>
        <ChoiceGroup<Family>
          label={tOnboarding('rating.groupLabel')}
          value={family}
          disabled={disabled}
          onChange={(value) => save({ ratingStyle: value === 'STARS' ? 'STARS_HALF' : value })}
          choices={[
            {
              value: 'STARS',
              title: tOnboarding('rating.stars.title'),
              description: tOnboarding('rating.stars.description'),
            },
            {
              value: 'DECIMAL_10',
              title: tOnboarding('rating.decimal.title'),
              description: tOnboarding('rating.decimal.description'),
            },
            {
              value: 'HUNDRED',
              title: tOnboarding('rating.hundred.title'),
              description: tOnboarding('rating.hundred.description'),
            },
          ]}
        />
      </Group>
      {family === 'STARS' ? (
        <Group title={tOnboarding('rating.precisionLabel')}>
          <ChoiceGroup<RatingStyle>
            label={tOnboarding('rating.precisionLabel')}
            value={settings.ratingStyle}
            disabled={disabled}
            onChange={(ratingStyle) => save({ ratingStyle })}
            choices={[
              { value: 'STARS_WHOLE', title: tOnboarding('rating.whole') },
              { value: 'STARS_HALF', title: tOnboarding('rating.half') },
              { value: 'STARS_QUARTER', title: tOnboarding('rating.quarter') },
            ]}
          />
        </Group>
      ) : null}
      <Group title={tOnboarding('progress.groupLabel')}>
        <ChoiceGroup<Settings['progressStyle']>
          label={tOnboarding('progress.groupLabel')}
          value={settings.progressStyle}
          disabled={disabled}
          onChange={(progressStyle) => save({ progressStyle })}
          choices={[
            {
              value: 'PAGES',
              title: tOnboarding('progress.pages.title'),
              description: tOnboarding('progress.pages.description'),
            },
            {
              value: 'PERCENT',
              title: tOnboarding('progress.percent.title'),
              description: tOnboarding('progress.percent.description'),
            },
          ]}
        />
      </Group>
      <Group title={t('languageLabel')}>
        <ChoiceGroup<Settings['locale']>
          label={t('languageLabel')}
          value={settings.locale}
          disabled={disabled}
          onChange={(locale) => save({ locale })}
          // Each language is named in itself, so it can be found from the other one.
          choices={[
            { value: 'en', title: tLocale('en') },
            { value: 'es', title: tLocale('es') },
          ]}
        />
      </Group>
      <Group title={t('themeLabel')}>
        <ChoiceGroup<Settings['theme']>
          label={t('themeLabel')}
          value={settings.theme}
          disabled={disabled}
          onChange={(theme) => save({ theme })}
          choices={[
            { value: 'SYSTEM', title: t('themeSystem'), description: t('themeSystemDescription') },
            { value: 'LIGHT', title: t('themeLight') },
            { value: 'DARK', title: t('themeDark') },
          ]}
        />
      </Group>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="time-zone" className="text-sm font-medium">
          {t('timeZoneLabel')}
        </label>
        {/* A native list: hundreds of options, with type-ahead and the phone's own picker. */}
        <select
          id="time-zone"
          value={settings.timeZone}
          disabled={disabled}
          aria-describedby="time-zone-hint"
          onChange={(event) => save({ timeZone: event.target.value })}
          className="h-11 w-full rounded-(--radius-input) border border-border bg-surface px-3 text-base text-foreground hover:border-muted focus-visible:border-ring disabled:opacity-50 md:pointer-fine:h-10 md:text-sm"
        >
          {timeZones(settings.timeZone).map((zone) => (
            <option key={zone} value={zone}>
              {zone.replaceAll('_', ' ')}
            </option>
          ))}
        </select>
        <p id="time-zone-hint" className="m-0 text-[13px] text-muted">
          {t('timeZoneHint')}
        </p>
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      {/* The radio group carries the same name for screen readers. */}
      <h3 aria-hidden="true" className="text-sm font-medium">
        {title}
      </h3>
      {children}
    </div>
  );
}

/** S13 Settings, Preferences section (SPEC 59): every choice saves at once. */
export function PreferencesSettings() {
  const t = useTranslations('preferences');
  return (
    <SettingsSection title={t('title')} intro={t('intro')}>
      {(me) => <PreferencesForm me={me} />}
    </SettingsSection>
  );
}
