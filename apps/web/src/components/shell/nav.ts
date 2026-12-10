import type { ComponentType, SVGProps } from 'react';
import { HomeIcon, LibraryIcon, SearchIcon, StatsIcon, UserIcon } from '@/components/ui/icons';

export type NavItem = {
  key: 'home' | 'library' | 'search' | 'stats' | 'profile';
  href: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
};

// `outline-none` also unsets the outline style, so the focus state has to set it again.
export const focusRing =
  'outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid';

/** Active when the path equals the href or sits below it. */
export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export const topNavItems: NavItem[] = [
  { key: 'home', href: '/home', Icon: HomeIcon },
  { key: 'library', href: '/library', Icon: LibraryIcon },
  { key: 'stats', href: '/stats', Icon: StatsIcon },
];

export function tabItems(username: string): NavItem[] {
  return [
    { key: 'home', href: '/home', Icon: HomeIcon },
    { key: 'library', href: '/library', Icon: LibraryIcon },
    { key: 'search', href: '/search', Icon: SearchIcon },
    { key: 'stats', href: '/stats', Icon: StatsIcon },
    { key: 'profile', href: `/u/${username}`, Icon: UserIcon },
  ];
}

/** Screens that own a tab: they show the wordmark on mobile; every other screen shows a back arrow. */
export function isTabRoot(pathname: string, username: string): boolean {
  return (
    pathname === '/home' ||
    pathname === '/library' ||
    pathname === '/search' ||
    pathname === '/stats' ||
    pathname === `/u/${username}`
  );
}
