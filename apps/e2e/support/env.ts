/** Ports and URLs of the isolated e2e stack. Distinct from `pnpm dev` (3000/4000) so both can run. */
export const WEB_PORT = 3100;
export const API_PORT = 4101;
export const OL_PORT = 4199;

export const WEB_URL = `http://localhost:${WEB_PORT}`;
export const API_URL = `http://localhost:${API_PORT}`;
export const OL_URL = `http://localhost:${OL_PORT}`;

export const MAILPIT_URL = process.env['MAILPIT_URL'] ?? 'http://localhost:8025';
export const SMTP_URL = process.env['E2E_SMTP_URL'] ?? 'smtp://localhost:1025';

export const E2E_DATABASE_URL =
  process.env['E2E_DATABASE_URL'] ?? 'postgresql://verso:verso@localhost:5432/verso_e2e';

/** Shared secret of POST /internal/cron/tick on the e2e API. */
export const CRON_SECRET = 'e2e-cron-secret-not-used-anywhere-else';

export const PASSWORD = 'Verso-e2e-pass-1';
