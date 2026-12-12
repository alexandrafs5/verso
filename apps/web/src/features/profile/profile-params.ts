import { type BookStatus, bookStatusSchema } from '@verso/shared';

export const PROFILE_TABS = ['library', 'reviews', 'highlights'] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number];

export const FOLLOW_LISTS = ['followers', 'following'] as const;
export type FollowListKind = (typeof FOLLOW_LISTS)[number];

/**
 * What the URL of a profile holds (SPEC 42, SPEC 43). `status` null is the "All" sub-tab and
 * `list` null means no followers or following modal.
 */
export type ProfileParams = {
  tab: ProfileTab;
  status: BookStatus | null;
  list: FollowListKind | null;
};

export const profileHref = (username: string): string => `/u/${encodeURIComponent(username)}`;

/** The sign-in page that returns to this profile afterwards (SPEC 46). */
export const signInPath = (username: string): string =>
  `/sign-in?next=${encodeURIComponent(profileHref(username))}`;

/** An invalid value counts as the default. */
export function parseProfileParams(search: URLSearchParams): ProfileParams {
  const tab = search.get('tab');
  const status = bookStatusSchema.safeParse(search.get('status'));
  const activeTab = PROFILE_TABS.find((value) => value === tab) ?? 'library';
  return {
    tab: activeTab,
    // The status belongs to the library tab only.
    status: activeTab === 'library' && status.success ? status.data : null,
    list: FOLLOW_LISTS.find((value) => value === search.get('list')) ?? null,
  };
}

/** A default value is left out of the URL. */
export function profileSearchHref(username: string, { tab, status, list }: ProfileParams): string {
  const search = new URLSearchParams();
  if (tab !== 'library') search.set('tab', tab);
  if (tab === 'library' && status) search.set('status', status);
  if (list) search.set('list', list);
  const query = search.toString();
  return query ? `${profileHref(username)}?${query}` : profileHref(username);
}
