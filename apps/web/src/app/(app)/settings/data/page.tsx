import { DataSettings } from '@/features/archived/DataSettings';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('data');

export default function DataRoute() {
  return <DataSettings />;
}
