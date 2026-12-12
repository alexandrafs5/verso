import { randomUUID } from 'node:crypto';
import type { APIRequestContext, Browser } from '@playwright/test';
import { createOnboardedUser, newUser, type TestUser } from './users';

export type Reader = { request: APIRequestContext; user: TestUser; close: () => Promise<void> };

/** Another signed-in reader, in a browser context of their own. */
export async function otherReader(browser: Browser, label: string): Promise<Reader> {
  const context = await browser.newContext();
  const request = (await context.newPage()).request;
  const user = newUser(label);
  await createOnboardedUser(request, user);
  return { request, user, close: () => context.close() };
}

/** A label no other test run uses, so a search for `${label}_` finds only these readers. */
export const uniqueLabel = (): string => `s${randomUUID().replace(/-/g, '').slice(0, 6)}`;
