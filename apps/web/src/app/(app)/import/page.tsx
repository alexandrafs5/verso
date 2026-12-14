import { ImportPage } from '@/features/import/ImportPage';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('import');

export default function ImportRoute() {
  return <ImportPage />;
}
