import { AdminQueuePage } from '@/features/admin/AdminQueuePage';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('admin');

export default function AdminRoute() {
  return <AdminQueuePage />;
}
