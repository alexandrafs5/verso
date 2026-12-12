import { AdminBookPage } from '@/features/admin/AdminBookPage';

export default async function AdminBookRoute({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  return <AdminBookPage workRef={workId} />;
}
