import { BookDetailPage } from '@/features/book-detail/BookDetailPage';

export default async function BookDetailRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BookDetailPage userBookId={id} />;
}
