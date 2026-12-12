import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { decodeRouteParam } from '@/features/catalog/hrefs';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { ProfileSkeleton } from '@/features/profile/ProfileSkeleton';
import { getServerProfile } from '@/features/profile/server-profile';

export default async function ProfileRoute({ params }: { params: Promise<{ username: string }> }) {
  const { username: raw } = await params;
  const username = decodeRouteParam(raw);
  const server = await getServerProfile(username);
  if (server.status === 'not-found') notFound();
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <ProfilePage
        username={username}
        initialHeader={server.status === 'ok' ? server.header : undefined}
      />
    </Suspense>
  );
}
