import { redirect } from 'next/navigation';

// Privacy is the first section built so far (SPEC 44).
export default function SettingsRoute() {
  redirect('/settings/privacy');
}
