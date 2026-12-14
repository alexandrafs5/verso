import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('notifications');

export default function NotificationsRoute() {
  return <NotificationsPage />;
}
