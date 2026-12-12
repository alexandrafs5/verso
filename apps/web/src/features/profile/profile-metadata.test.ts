import type { ProfileHeader } from '@verso/shared';
import { describe, expect, it } from 'vitest';
import { DESCRIPTION_MAX, type MetaTranslator, profileMetadata } from './profile-metadata';

const t: MetaTranslator = (key, values) => {
  if (key === 'metaTitle') return `${values?.name} (@${values?.username}) · Verso`;
  if (key === 'metaDescription') return `${values?.name} shares what they read on Verso.`;
  if (key === 'metaPrivate') return 'This account is private.';
  return 'Profile not found · Verso';
};

const header: ProfileHeader = {
  username: 'ana',
  name: 'Ana',
  image: null,
  bio: 'Reads at night.',
  profileVisibility: 'PUBLIC',
  followerCount: 0,
  followingCount: 0,
  booksReadThisYear: 3,
  relationship: 'NONE',
  canViewContent: true,
  favorites: [],
};

describe('profileMetadata', () => {
  it('describes a public profile with its bio, indexable', () => {
    const meta = profileMetadata({ status: 'ok', header }, 'ana', t);
    expect(meta).toMatchObject({
      title: 'Ana (@ana) · Verso',
      description: 'Reads at night.',
      alternates: { canonical: '/u/ana' },
      robots: { index: true, follow: true },
      openGraph: { type: 'profile', url: '/u/ana' },
      twitter: { card: 'summary_large_image' },
    });
  });

  it('falls back to a sentence when there is no bio', () => {
    const meta = profileMetadata({ status: 'ok', header: { ...header, bio: null } }, 'ana', t);
    expect(meta.description).toBe('Ana shares what they read on Verso.');
  });

  it('cuts a long bio', () => {
    const bio = 'word '.repeat(100);
    const meta = profileMetadata({ status: 'ok', header: { ...header, bio } }, 'ana', t);
    expect((meta.description ?? '').length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(meta.description).toMatch(/…$/);
  });

  it('never puts the bio of a private profile in the page, and blocks crawlers', () => {
    const priv = { ...header, profileVisibility: 'PRIVATE' as const, canViewContent: false };
    const meta = profileMetadata({ status: 'ok', header: priv }, 'ana', t);
    expect(meta.description).toBe('This account is private.');
    expect(meta.robots).toEqual({ index: false, follow: false });
    expect(JSON.stringify(meta)).not.toContain('Reads at night');
  });

  it('is noindex for an unknown or unavailable profile', () => {
    expect(profileMetadata({ status: 'not-found' }, 'x', t)).toMatchObject({
      title: 'Profile not found · Verso',
      robots: { index: false },
    });
    expect(profileMetadata({ status: 'unavailable' }, 'x', t)).toMatchObject({
      title: 'Verso',
      robots: { index: false },
    });
  });
});
