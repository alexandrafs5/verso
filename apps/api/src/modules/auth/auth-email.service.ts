import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  EMAIL_PROVIDER,
  type EmailLocale,
  type EmailMessage,
  type EmailProvider,
} from '../../infra/email/email.provider.js';
import {
  changeEmailApprovalEmail,
  newEmailVerificationEmail,
} from '../../infra/email/templates/change-email.js';
import { accountExistsEmail } from '../../infra/email/templates/account-exists.js';
import { passwordResetEmail } from '../../infra/email/templates/password-reset.js';
import { verificationEmail } from '../../infra/email/templates/verification.js';

/** Waits before each of the three retries of a failed send. */
export const EMAIL_RETRY_DELAYS_MS = [1_000, 4_000, 16_000] as const;

const SUPPORTED: readonly EmailLocale[] = ['en', 'es'];

export type AuthEmailRecipient = { email: string; name: string; locale?: string | null };

function isSupported(value: string | null | undefined): value is EmailLocale {
  return SUPPORTED.includes(value as EmailLocale);
}

/** First supported language in an Accept-Language header, honoring q-values. */
function fromAcceptLanguage(header: string | null | undefined): EmailLocale | undefined {
  if (!header) return undefined;
  const candidates = header
    .split(',')
    .map((part, index) => {
      const [tag = '', ...params] = part.trim().split(';');
      const qParam = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
      const q = qParam ? Number(qParam.slice(2)) : 1;
      return { lang: tag.trim().toLowerCase().split('-')[0] ?? '', q, index };
    })
    .filter((c) => c.lang !== '' && Number.isFinite(c.q) && c.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  return candidates.map((c) => c.lang).find(isSupported);
}

/** Accept-Language first, then the user's stored locale, then English. */
export function resolveEmailLocale(
  acceptLanguage: string | null | undefined,
  userLocale: string | null | undefined,
): EmailLocale {
  return fromAcceptLanguage(acceptLanguage) ?? (isSupported(userLocale) ? userLocale : 'en');
}

@Injectable()
export class AuthEmailService {
  private readonly logger = new Logger(AuthEmailService.name);

  /** A field so tests of the whole app can fail at once. */
  retryDelaysMs: readonly number[] = EMAIL_RETRY_DELAYS_MS;

  constructor(@Inject(EMAIL_PROVIDER) private readonly provider: EmailProvider) {}

  /** Fire and forget: never awaited by the Better Auth hooks (no slowdown, no timing leak). */
  sendVerification(user: AuthEmailRecipient, url: string, request?: Request): void {
    const locale = resolveEmailLocale(request?.headers.get('accept-language'), user.locale);
    this.dispatch('verification', user.email, url, {
      ...verificationEmail(locale, { name: user.name, url }),
    });
  }

  sendPasswordReset(user: AuthEmailRecipient, url: string, request?: Request): void {
    const locale = resolveEmailLocale(request?.headers.get('accept-language'), user.locale);
    this.dispatch('password reset', user.email, url, {
      ...passwordResetEmail(locale, { name: user.name, url }),
    });
  }

  /** To the current address: the first of the two links of an email change. */
  sendEmailChangeApproval(user: AuthEmailRecipient, url: string, request?: Request): void {
    const locale = resolveEmailLocale(request?.headers.get('accept-language'), user.locale);
    this.dispatch('email change approval', user.email, url, {
      ...changeEmailApprovalEmail(locale, { name: user.name, url }),
    });
  }

  /** To the new address (`user.email`): the second link of an email change. */
  sendNewEmailVerification(user: AuthEmailRecipient, url: string, request?: Request): void {
    const locale = resolveEmailLocale(request?.headers.get('accept-language'), user.locale);
    this.dispatch('new email verification', user.email, url, {
      ...newEmailVerificationEmail(locale, { name: user.name, url }),
    });
  }

  /** `signInUrl` is the web sign-in page, not a Better Auth link: it holds no token. */
  sendAccountExists(user: AuthEmailRecipient, signInUrl: string, request?: Request): void {
    const locale = resolveEmailLocale(request?.headers.get('accept-language'), user.locale);
    this.dispatch('account exists', user.email, signInUrl, {
      ...accountExistsEmail(locale, { name: user.name, url: signInUrl }),
    });
  }

  private dispatch(
    kind: string,
    to: string,
    url: string,
    content: { subject: string; html: string; text: string },
  ): void {
    this.sendWithRetry({ to, ...content }).catch((error: unknown) => {
      this.logger.error(`Failed to send ${kind} email: ${describeError(error, [to, url])}`);
    });
  }

  /** In memory on purpose: a queued job would delay the link and store its token. */
  private async sendWithRetry(message: EmailMessage): Promise<void> {
    for (const delay of this.retryDelaysMs) {
      try {
        return await this.provider.send(message);
      } catch {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
    await this.provider.send(message);
  }
}

/** Error text with the recipient address and URL removed. */
function describeError(error: unknown, secrets: string[]): string {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : 'unknown error';
  return secrets.reduce(
    (text, secret) => (secret ? text.split(secret).join('[redacted]') : text),
    raw,
  );
}
