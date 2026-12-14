import { MAILPIT_URL } from './env';

/** Fails fast with a clear message when Mailpit (verification emails) is not running. */
export default async function globalSetup(): Promise<void> {
  const mail = await fetch(`${MAILPIT_URL}/api/v1/info`).catch(() => null);
  if (!mail?.ok) {
    throw new Error(`Mailpit is not reachable at ${MAILPIT_URL}. Run: docker compose up -d`);
  }
}
