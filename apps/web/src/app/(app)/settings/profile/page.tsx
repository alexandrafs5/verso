import { ProfileSettings } from '@/features/settings/ProfileSettings';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('profileSettings');

export default function ProfileSettingsRoute() {
  return <ProfileSettings />;
}
