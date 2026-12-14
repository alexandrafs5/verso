/**
 * Response headers of the web app (ARCHITECTURE §10). Imported by next.config.ts, so no path
 * aliases here. The CSP has no nonces: they would force every page to render dynamically.
 */
export function securityHeaders(isDev: boolean): { key: string; value: string }[] {
  const csp = [
    "default-src 'self'",
    // Next.js and next-themes use inline scripts. React needs eval in development only.
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    // Open Library covers redirect to archive.org. Google sends the account photo.
    "img-src 'self' data: blob: https://covers.openlibrary.org https://archive.org https://*.archive.org https://*.supabase.co https://*.googleusercontent.com https://commons.wikimedia.org https://upload.wikimedia.org",
    "font-src 'self'",
    // Avatars and manual covers upload straight to Supabase Storage.
    "connect-src 'self' https://*.supabase.co",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

  return [
    { key: 'Content-Security-Policy', value: csp },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    // The camera stays available to this origin for the F1.5 barcode scanner.
    { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
  ];
}
