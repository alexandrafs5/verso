import type { Metadata } from 'next';
import type { ServerProfile } from './server-profile';
import { profileHref } from './profile-params';

export const DESCRIPTION_MAX = 160;

/** The `profile` messages the metadata needs, as next-intl hands them over. */
export type MetaTranslator = (
  key: 'metaTitle' | 'metaDescription' | 'metaPrivate' | 'metaNotFound',
  values?: { name: string; username: string },
) => string;

const clip = (text: string): string => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length <= DESCRIPTION_MAX ? flat : `${flat.slice(0, DESCRIPTION_MAX - 1).trimEnd()}…`;
};

/**
 * Title, description, robots and canonical of `/u/{username}` (SPEC 46). Built from the visitor
 * view only, so a private profile never puts its bio or favorites in a page that a crawler reads.
 * The image tags come from `opengraph-image.tsx`.
 */
export function profileMetadata(
  profile: ServerProfile,
  username: string,
  t: MetaTranslator,
): Metadata {
  if (profile.status === 'not-found') {
    return { title: t('metaNotFound'), robots: { index: false, follow: false } };
  }
  if (profile.status === 'unavailable') {
    return { title: 'Verso', robots: { index: false, follow: false } };
  }

  const { header } = profile;
  const values = { name: header.name, username: header.username };
  const title = t('metaTitle', values);
  const isPublic = header.profileVisibility === 'PUBLIC';
  const description = isPublic
    ? clip(header.bio ?? t('metaDescription', values))
    : t('metaPrivate');
  const canonical = profileHref(username);

  return {
    title,
    description,
    alternates: { canonical },
    robots: isPublic ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: { type: 'profile', title, description, url: canonical, username: header.username },
    twitter: { card: 'summary_large_image', title, description },
  };
}
