'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SettingsIcon, SignOutIcon, UserIcon } from '@/components/ui/icons';
import type { ShellUser } from './types';

/** The first letter of the name, like the design prototype. */
function initialsOf(name: string): string {
  return (name.trim().charAt(0) || 'A').toUpperCase();
}

type AvatarMenuProps = {
  user: ShellUser;
  onSignOut(): void;
};

export function AvatarMenu({ user, onSignOut }: AvatarMenuProps) {
  const t = useTranslations('shell');
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('userMenu')}
        className="inline-flex size-[34px] items-center justify-center rounded-(--radius-round) pointer-coarse:size-11 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {user.avatarUrl ? (
          <img
            src={user.avatarUrl}
            alt=""
            className="size-[34px] rounded-(--radius-round) object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="inline-flex size-[34px] items-center justify-center rounded-(--radius-round) bg-(--tag-tobacco) font-serif text-lg leading-none text-[var(--cover-ink)]"
          >
            {initialsOf(user.name)}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link href={`/u/${user.username}`}>
            <UserIcon />
            {t('profile')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings">
            <SettingsIcon />
            {t('settings')}
          </Link>
        </DropdownMenuItem>
        {user.role === 'ADMIN' && (
          <DropdownMenuItem asChild>
            <Link href="/admin">
              <UserIcon />
              {t('admin')}
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onSignOut}>
          <SignOutIcon />
          {t('signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
