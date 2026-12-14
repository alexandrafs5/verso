import { DeleteAccountSettings } from '@/features/settings/DeleteAccountSettings';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('delete');

export default function DeleteAccountRoute() {
  return <DeleteAccountSettings />;
}
