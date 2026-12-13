import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { securityHeaders } from './src/lib/security-headers';

const apiUrl = process.env.API_URL ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  // The e2e stack builds into its own folder so it can run next to `pnpm dev`.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  agentRules: false,
  headers() {
    // /api/* is excluded: the API sets its own headers with helmet.
    const headers = securityHeaders(process.env.NODE_ENV === 'development');
    return Promise.resolve([{ source: '/((?!api/).*)', headers }]);
  },
  rewrites() {
    return [
      // The API serves /health outside the /api prefix (SPEC 01).
      { source: '/api/health', destination: `${apiUrl}/health` },
      { source: '/api/:path*', destination: `${apiUrl}/api/:path*` },
    ];
  },
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
