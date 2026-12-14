'use client';

import { type ReactNode } from 'react';
import { VisitorBar } from '@/components/shell/VisitorBar';
import { AppFrame } from '@/components/shell/AppFrame';
import { CONTENT_ID, SkipLink } from '@/components/shell/SkipLink';
import { RequireOnboarded } from '@/features/onboarding/RequireOnboarded';
import { useSession } from '@/lib/auth-client';
import { signInPath } from './profile-params';

/**
 * Frame of the public profile (SPEC 46). A visitor, or a session still loading (and the server
 * HTML), gets the slim bar; a signed-in reader gets the same shell and onboarding gate as the
 * rest of the app. A failed session check keeps the visitor frame, so a cold API never hides a
 * public page.
 */
export function ProfileFrame({ username, children }: { username: string; children: ReactNode }) {
  const { data } = useSession();

  if (data?.user) {
    return (
      <RequireOnboarded>
        <AppFrame>{children}</AppFrame>
      </RequireOnboarded>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <SkipLink />
      <VisitorBar signInHref={signInPath(username)} />
      <main
        id={CONTENT_ID}
        tabIndex={-1}
        className="outline-none mx-auto w-full max-w-[1280px] flex-1 px-5 pt-6 pb-12 md:px-10 md:pt-12 md:pb-[72px]"
      >
        {children}
      </main>
    </div>
  );
}
