import { Suspense } from 'react';
import { decodeRouteParam } from '@/features/catalog/hrefs';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { ProfileSkeleton } from '@/features/profile/ProfileSkeleton';

export default async function ProfileRoute({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <ProfilePage username={decodeRouteParam(username)} />
    </Suspense>
  );
}
