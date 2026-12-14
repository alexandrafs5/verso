import type { ReactNode } from 'react';
import { decodeRouteParam } from '@/features/catalog/hrefs';
import { ProfileFrame } from '@/features/profile/ProfileFrame';

// Public profile (SPEC 46): a visitor gets the slim bar, a signed-in reader the app shell.
export default async function ProfileLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  return <ProfileFrame username={decodeRouteParam(username)}>{children}</ProfileFrame>;
}
