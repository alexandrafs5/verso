import { AccountSettings } from '@/features/settings/AccountSettings';

type AccountRouteProps = {
  searchParams: Promise<{ emailLink?: string; linkError?: string; error?: string }>;
};

export default async function AccountRoute({ searchParams }: AccountRouteProps) {
  const { emailLink, linkError, error } = await searchParams;
  // Better Auth sends a bad link back to the same address with `error` added.
  const link = !emailLink ? undefined : error ? 'failed' : 'confirmed';
  return <AccountSettings emailLink={link} linkError={Boolean(linkError)} />;
}
