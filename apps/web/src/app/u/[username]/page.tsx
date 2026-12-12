import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { decodeRouteParam } from '@/features/catalog/hrefs';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { ProfileSkeleton } from '@/features/profile/ProfileSkeleton';
import { profileMetadata, type MetaTranslator } from '@/features/profile/profile-metadata';
import { getServerProfile } from '@/features/profile/server-profile';

type Props = { params: Promise<{ username: string }> };

/** The origin that turns the relative canonical and image URLs into absolute ones. */
async function siteOrigin(): Promise<URL> {
  const configured = process.env['NEXT_PUBLIC_WEB_URL'];
  if (configured) return new URL(configured);
  const host = (await headers()).get('host') ?? 'localhost:3000';
  return new URL(`${host.startsWith('localhost') ? 'http' : 'https'}://${host}`);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const username = decodeRouteParam((await params).username);
  const [server, t, metadataBase] = await Promise.all([
    getServerProfile(username),
    getTranslations('profile'),
    siteOrigin(),
  ]);
  return { metadataBase, ...profileMetadata(server, username, t as MetaTranslator) };
}

export default async function ProfileRoute({ params }: Props) {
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
