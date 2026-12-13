'use client';

import { useRedirectIfSignedIn } from '@/features/auth/use-redirect-if-signed-in';
import { useWakeUpPing } from '@/lib/use-wake-up-ping';

// The only client code of the landing page: wake the sleeping API and send a signed-in reader
// home. The page is already on screen and waits for neither.
export function LandingSession() {
  useWakeUpPing();
  useRedirectIfSignedIn();
  return null;
}
