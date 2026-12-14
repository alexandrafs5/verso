import { ManualBookPage } from '@/features/manual-book/ManualBookPage';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('newBook');

export default function NewBookRoute() {
  return <ManualBookPage />;
}
