import { messages } from '@verso/i18n';
import type { ProfileHeader as Header } from '@verso/shared';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { ProfileHeader } from './ProfileHeader';

vi.mock('./FollowButton', () => ({ FollowButton: () => <button>follow-control</button> }));
vi.mock('./ProfileCounts', () => ({ ProfileCounts: () => null }));

const header: Header = {
  username: 'ana',
  name: 'Ana',
  image: null,
  bio: null,
  profileVisibility: 'PUBLIC',
  followerCount: 0,
  followingCount: 0,
  booksReadThisYear: 0,
  relationship: 'SELF',
  canViewContent: true,
  favorites: [],
};

const show = (relationship: Header['relationship']) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages.en}>
      <ProfileHeader header={{ ...header, relationship }} confirmed />
    </NextIntlClientProvider>,
  );

describe('ProfileHeader', () => {
  it('offers "Edit profile" on the own profile instead of the follow control', () => {
    show('SELF');
    expect(screen.getByRole('link', { name: messages.en.profile.editProfile })).toHaveAttribute(
      'href',
      '/settings/profile',
    );
    expect(screen.queryByText('follow-control')).not.toBeInTheDocument();
  });

  it('offers the follow control to another reader', () => {
    show('NONE');
    expect(screen.getByText('follow-control')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: messages.en.profile.editProfile })).toBeNull();
  });
});
