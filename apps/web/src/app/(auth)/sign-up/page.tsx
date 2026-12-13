import { SignUpForm } from '@/features/auth/SignUpForm';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('signUp');

export default function SignUpPage() {
  return <SignUpForm />;
}
