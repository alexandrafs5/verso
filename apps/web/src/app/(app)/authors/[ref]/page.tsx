import { AuthorPage } from '@/features/authors/AuthorPage';
import { decodeRouteParam } from '@/features/catalog/hrefs';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('author');

export default async function AuthorRoute({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  return <AuthorPage authorRef={decodeRouteParam(ref)} />;
}
