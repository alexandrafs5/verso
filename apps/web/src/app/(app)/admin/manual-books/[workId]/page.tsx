import { AdminBookPage } from '@/features/admin/AdminBookPage';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('adminBook');

export default async function AdminBookRoute({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  return <AdminBookPage workRef={workId} />;
}
