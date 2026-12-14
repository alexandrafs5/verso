import { SignInForm } from '@/features/auth/SignInForm';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('signIn');

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; reset?: string; next?: string }>;
}) {
  const { error, reset, next } = await searchParams;
  return (
    <SignInForm
      oauthFailed={error === 'oauth'}
      resetSuccess={reset === 'success'}
      next={next ?? null}
    />
  );
}
