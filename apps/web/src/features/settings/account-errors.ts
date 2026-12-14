import { mapAuthError } from '@/features/auth/map-auth-error';

export type AccountErrorKey =
  'wrongPassword' | 'sameEmail' | 'notFresh' | 'rateLimited' | 'network' | 'generic';

/** A Better Auth error of the account actions, as a copy key under `accountSettings.errors`. */
export function accountErrorKey(error: unknown): AccountErrorKey {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  if (code === 'INVALID_PASSWORD') return 'wrongPassword';
  if (code === 'SESSION_NOT_FRESH') return 'notFresh';
  if (message === 'Email is the same') return 'sameEmail';
  const kind = mapAuthError(error);
  return kind === 'rateLimited' || kind === 'network' ? kind : 'generic';
}
