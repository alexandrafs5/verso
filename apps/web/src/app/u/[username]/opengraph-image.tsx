import { ImageResponse } from 'next/og';
import { getTranslations } from 'next-intl/server';
import { decodeRouteParam } from '@/features/catalog/hrefs';
import { OG_SIZE, OgCard, type OgCardProps } from '@/features/profile/og-card';
import { inlineCover } from '@/features/profile/og-cover';
import { getServerProfile } from '@/features/profile/server-profile';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'Verso';

/**
 * The card of a shared profile link (SPEC 46). Public: name, @username, books this year and the
 * favorite covers. Private: name and @username only. Unknown or unavailable: the wordmark. The
 * route always answers an image, never an error.
 */
export default async function ProfileOgImage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const username = decodeRouteParam((await params).username);
  const [server, t, tShell] = await Promise.all([
    getServerProfile(username),
    getTranslations('profile'),
    getTranslations('shell'),
  ]);
  const wordmark = tShell('wordmark');

  let card: OgCardProps = { wordmark, name: '', handle: '', booksLine: null, covers: [] };
  if (server.status === 'ok') {
    const { header } = server;
    const isPublic = header.profileVisibility === 'PUBLIC';
    const favorites = isPublic ? header.favorites : [];
    const sources = await Promise.all(favorites.map((book) => inlineCover(book.coverUrl)));
    card = {
      wordmark,
      name: header.name,
      handle: t('handle', { username: header.username }),
      booksLine: isPublic ? t('booksThisYear', { count: header.booksReadThisYear }) : null,
      covers: favorites.map((book, index) => ({ title: book.title, src: sources[index] ?? null })),
    };
  }

  return new ImageResponse(<OgCard {...card} />, { ...OG_SIZE });
}
