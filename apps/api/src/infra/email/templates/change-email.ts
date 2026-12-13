import type { EmailLocale } from '../email.provider.js';
import { renderEmail, type EmailCopy, type RenderedEmail, type TemplateInput } from './layout.js';

// SPEC 59: two links. The first goes to the current address, the second to the new one.
const APPROVE: Record<EmailLocale, EmailCopy> = {
  en: {
    subject: 'Approve your email change',
    greeting: (name) => `Hi ${name},`,
    intro:
      'Someone asked to change the email of your Verso account. Approve it, then we send a second link to the new address.',
    action: 'Approve the change',
    fallback: 'If the button does not work, copy and paste this link into your browser:',
    outro: 'If you did not ask for this, ignore this email and change your password.',
  },
  es: {
    subject: 'Aprueba el cambio de correo',
    greeting: (name) => `Hola ${name},`,
    intro:
      'Alguien pidió cambiar el correo de tu cuenta de Verso. Apruébalo y enviaremos un segundo enlace a la dirección nueva.',
    action: 'Aprobar el cambio',
    fallback: 'Si el botón no funciona, copia y pega este enlace en tu navegador:',
    outro: 'Si no lo pediste, ignora este correo y cambia tu contraseña.',
  },
};

const VERIFY: Record<EmailLocale, EmailCopy> = {
  en: {
    subject: 'Confirm your new email address',
    greeting: (name) => `Hi ${name},`,
    intro: 'Confirm this address to finish changing the email of your Verso account.',
    action: 'Confirm new email',
    fallback: 'If the button does not work, copy and paste this link into your browser:',
    outro: 'If you did not ask for this, you can ignore this email.',
  },
  es: {
    subject: 'Confirma tu nueva dirección de correo',
    greeting: (name) => `Hola ${name},`,
    intro: 'Confirma esta dirección para terminar de cambiar el correo de tu cuenta de Verso.',
    action: 'Confirmar correo nuevo',
    fallback: 'Si el botón no funciona, copia y pega este enlace en tu navegador:',
    outro: 'Si no lo pediste, puedes ignorar este correo.',
  },
};

export function changeEmailApprovalEmail(locale: EmailLocale, input: TemplateInput): RenderedEmail {
  return renderEmail(locale, APPROVE[locale], input);
}

export function newEmailVerificationEmail(
  locale: EmailLocale,
  input: TemplateInput,
): RenderedEmail {
  return renderEmail(locale, VERIFY[locale], input);
}
