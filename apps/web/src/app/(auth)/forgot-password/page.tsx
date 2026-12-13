import { ForgotPasswordForm } from '@/features/auth/ForgotPasswordForm';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('forgotPassword');

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
