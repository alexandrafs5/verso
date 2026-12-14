import type { ReactNode } from 'react';
import { AppFrame } from '@/components/shell/AppFrame';
import { RequireOnboarded } from '@/features/onboarding/RequireOnboarded';

// Everything under (app) needs a finished onboarding (SPEC 11) and shows the shell (DESIGN: top bar
// on every signed-in screen).
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <RequireOnboarded>
      <AppFrame>{children}</AppFrame>
    </RequireOnboarded>
  );
}
