import { type BookStatus, bookStatusSchema } from '@verso/shared';

export const PROFILE_TABS = ['library', 'reviews', 'highlights'] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number];

/** What the URL of a profile holds (SPEC 42). `status` null is the "All" sub-tab. */
export type ProfileParams = { tab: ProfileTab; status: BookStatus | null };

export const profileHref = (username: string): string => `/u/${encodeURIComponent(username)}`;

/** An invalid value counts as the default. */
export function parseProfileParams(search: URLSearchParams): ProfileParams {
  const tab = search.get('tab');
  const status = bookStatusSchema.safeParse(search.get('status'));
  const activeTab = PROFILE_TABS.find((value) => value === tab) ?? 'library';
  return {
    tab: activeTab,
    // The status belongs to the library tab only.
    status: activeTab === 'library' && status.success ? status.data : null,
  };
}

/** A default value is left out of the URL. */
export function profileSearchHref(username: string, { tab, status }: ProfileParams): string {
  const search = new URLSearchParams();
  if (tab !== 'library') search.set('tab', tab);
  if (tab === 'library' && status) search.set('status', status);
  const query = search.toString();
  return query ? `${profileHref(username)}?${query}` : profileHref(username);
}
