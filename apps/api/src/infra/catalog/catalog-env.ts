import { z } from 'zod';

const DEV_CONTACT = 'dev@verso.local';

const emptyToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const catalogEnvSchema = z.object({
  OPEN_LIBRARY_CONTACT: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  OPEN_LIBRARY_BASE_URL: z.preprocess(emptyToUndefined, z.string().trim().url().optional()),
  WIKIMEDIA_BASE_URL: z.preprocess(emptyToUndefined, z.string().trim().url().optional()),
  NODE_ENV: z.string().optional(),
});

export type CatalogEnv = {
  /** Contact shown in the Open Library User-Agent. */
  OPEN_LIBRARY_CONTACT: string;
  /** Overrides https://openlibrary.org. Only for the e2e fake server; refused in production. */
  OPEN_LIBRARY_BASE_URL?: string;
  /** Stands for Wikidata and Wikipedia. Only for tests; refused in production. */
  WIKIMEDIA_BASE_URL?: string;
};

/**
 * Validates the catalog env vars. Production requires OPEN_LIBRARY_CONTACT so the
 * User-Agent identifies us; other environments fall back to a placeholder.
 */
/** Wikimedia answers 403 to a contact on a reserved example domain, so it counts as unset. */
const EXAMPLE_CONTACT = /[@/.]example\.(com|net|org)\b/i;

export function loadCatalogEnv(source: NodeJS.ProcessEnv = process.env): CatalogEnv {
  const result = catalogEnvSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid catalog environment: ${details}`);
  }
  const { OPEN_LIBRARY_BASE_URL, WIKIMEDIA_BASE_URL, NODE_ENV } = result.data;
  const configured = result.data.OPEN_LIBRARY_CONTACT;
  const OPEN_LIBRARY_CONTACT =
    configured && !EXAMPLE_CONTACT.test(configured) ? configured : undefined;
  if (NODE_ENV === 'production') {
    if (!OPEN_LIBRARY_CONTACT) {
      throw new Error(
        'OPEN_LIBRARY_CONTACT is required when NODE_ENV=production, and not an example.com address',
      );
    }
    if (OPEN_LIBRARY_BASE_URL) {
      throw new Error('OPEN_LIBRARY_BASE_URL is not allowed when NODE_ENV=production');
    }
    if (WIKIMEDIA_BASE_URL) {
      throw new Error('WIKIMEDIA_BASE_URL is not allowed when NODE_ENV=production');
    }
    return { OPEN_LIBRARY_CONTACT };
  }
  return {
    OPEN_LIBRARY_CONTACT: OPEN_LIBRARY_CONTACT ?? DEV_CONTACT,
    ...(OPEN_LIBRARY_BASE_URL ? { OPEN_LIBRARY_BASE_URL } : {}),
    ...(WIKIMEDIA_BASE_URL ? { WIKIMEDIA_BASE_URL } : {}),
  };
}

export function buildUserAgent(contact: string): string {
  return `Verso/1.0 (${contact})`;
}
