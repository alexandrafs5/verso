import { PrivacySettings } from '@/features/privacy/PrivacySettings';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('privacy');

export default function PrivacyRoute() {
  return <PrivacySettings />;
}
