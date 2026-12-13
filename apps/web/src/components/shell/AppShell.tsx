import { BottomTabBar } from './BottomTabBar';
import { CONTENT_ID, SkipLink } from './SkipLink';
import { TopBar } from './TopBar';
import type { AppShellProps } from './types';
import { WakingBanner } from './WakingBanner';

export function AppShell({ user, onSignOut, children }: AppShellProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <SkipLink />
      <TopBar user={user} onSignOut={onSignOut} />
      {/* Zero-height sticky anchor: the banner overlays content, so it never shifts the layout. */}
      <div className="sticky top-14 z-30 h-0 md:top-16">
        <div className="absolute inset-x-0 top-0">
          <WakingBanner />
        </div>
      </div>
      {/* Mobile bottom padding clears the fixed tab bar (3.5rem) plus the safe area. */}
      <main
        id={CONTENT_ID}
        tabIndex={-1}
        className="outline-none mx-auto w-full max-w-[1280px] flex-1 px-5 pt-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:px-10 md:pt-12 md:pb-[72px]"
      >
        {children}
      </main>
      <BottomTabBar username={user.username} />
    </div>
  );
}
