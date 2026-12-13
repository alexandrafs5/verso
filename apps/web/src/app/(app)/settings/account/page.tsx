import { AccountSettings } from '@/features/settings/AccountSettings';

type AccountRouteProps = {
  searchParams: Promise<{ emailLink?: string; linkError?: string }>;
};

export default async function AccountRoute({ searchParams }: AccountRouteProps) {
  const { emailLink, linkError } = await searchParams;
  return <AccountSettings emailLink={Boolean(emailLink)} linkError={Boolean(linkError)} />;
}
