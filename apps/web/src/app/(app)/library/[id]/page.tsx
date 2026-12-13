import { BookDetailPage } from '@/features/book-detail/BookDetailPage';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('book');

export default async function BookDetailRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BookDetailPage userBookId={id} />;
}
