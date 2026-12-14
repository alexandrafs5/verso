import { PreferencesSettings } from '@/features/settings/PreferencesSettings';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('preferences');

export default function PreferencesRoute() {
  return <PreferencesSettings />;
}
