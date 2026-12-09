import { redirect } from 'next/navigation';

// Tags is the only section built so far (SPEC 23).
export default function SettingsRoute() {
  redirect('/settings/tags');
}
