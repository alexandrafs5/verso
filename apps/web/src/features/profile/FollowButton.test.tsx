import type { ProfileHeader } from '@verso/shared';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { messages } from '@verso/i18n';
import { FollowButton } from './FollowButton';

const session = vi.hoisted(() => ({
  value: { data: null, isPending: false } as {
    data: { user: { id: string } } | null;
    isPending: boolean;
  },
}));
vi.mock('@/lib/auth-client', () => ({ useSession: () => session.value }));
vi.mock('./use-profile', () => ({
  useFollowChange: () => ({ isPending: false, mutate: vi.fn() }),
}));

const header: ProfileHeader = {
  username: 'ana',
  name: 'Ana',
  image: null,
  bio: null,
  profileVisibility: 'PUBLIC',
  followerCount: 0,
  followingCount: 0,
  booksReadThisYear: 0,
  relationship: 'NONE',
  canViewContent: true,
  favorites: [],
};

function show(props: Partial<ProfileHeader> = {}, confirmed = true) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages.en}>
      <FollowButton header={{ ...header, ...props }} confirmed={confirmed} />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  session.value = { data: null, isPending: false };
});

describe('FollowButton for a visitor', () => {
  it('links to sign-in with the profile as next', () => {
    show();
    expect(screen.getByRole('link', { name: 'Follow' }).getAttribute('href')).toBe(
      '/sign-in?next=%2Fu%2Fana',
    );
  });

  it('says "Request to follow" for a private profile', () => {
    show({ profileVisibility: 'PRIVATE' });
    expect(screen.getByRole('link', { name: 'Request to follow' })).toBeTruthy();
  });

  it('renders nothing while the session is loading', () => {
    session.value = { data: null, isPending: true };
    const { container } = show();
    expect(container.innerHTML).toBe('');
  });
});

describe('FollowButton for a signed-in reader', () => {
  beforeEach(() => {
    session.value = { data: { user: { id: 'u1' } }, isPending: false };
  });

  it('shows the button once the header is the real one', () => {
    show();
    expect(screen.getByRole('button', { name: 'Follow' })).toBeTruthy();
  });

  it('waits while the header is still the server visitor view', () => {
    const { container } = show({}, false);
    expect(container.innerHTML).toBe('');
  });

  it('renders nothing on the own profile', () => {
    const { container } = show({ relationship: 'SELF' });
    expect(container.innerHTML).toBe('');
  });
});
