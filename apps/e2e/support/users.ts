import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import { PASSWORD } from './env';
import { mutate } from './http';
import { linkFromEmail } from './mailpit';

export type TestUser = { name: string; email: string; username: string; password: string };

export function newUser(label = 'reader'): TestUser {
  const id = randomUUID().replace(/-/g, '').slice(0, 10);
  return {
    name: `E2E ${label} ${id}`,
    email: `${label}-${id}@e2e.verso.local`,
    username: `${label}_${id}`.slice(0, 20),
    password: PASSWORD,
  };
}

/** Creates the account over the API and opens the verification link, like a real user. */
export async function registerVerified(request: APIRequestContext, user: TestUser): Promise<void> {
  await mutate(request, 'POST', '/api/auth/sign-up/email', {
    name: user.name,
    email: user.email,
    password: user.password,
    callbackURL: '/verify-email?status=success',
  });
  await request.get(await linkFromEmail(user.email, 'verify-email'));
}

export async function signInApi(request: APIRequestContext, user: TestUser): Promise<void> {
  await mutate(request, 'POST', '/api/auth/sign-in/email', {
    email: user.email,
    password: user.password,
  });
}

/** Registers, signs in, sets the username and finishes onboarding. Cookies stay on `request`. */
export async function createOnboardedUser(
  request: APIRequestContext,
  user: TestUser,
): Promise<void> {
  await registerVerified(request, user);
  await signInApi(request, user);
  await mutate(request, 'PATCH', '/api/v1/me', { username: user.username });
  await mutate(request, 'POST', '/api/v1/me/onboarding/complete');
}
