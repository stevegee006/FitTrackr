import type { NextConfig } from 'next';
import path from 'path';
import withSerwistInit from '@serwist/next';

const withSerwist = withSerwistInit({
  swSrc: 'src/sw.ts',
  swDest: 'public/sw.js',
  disable: process.env.NODE_ENV === 'development',
});

const nextConfig: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: path.join(import.meta.dirname, '../../'),
  transpilePackages: ['@fittrackr/shared'],
  // The five-tab structure (Today · Plan · Start · Progress · Me) replaced
  // these routes. Kept as permanent redirects so bookmarks, the home-screen
  // PWA's history and any link not yet updated still land somewhere real.
  async redirects() {
    return [
      { source: '/programs', destination: '/plan/program', permanent: true },
      { source: '/workouts', destination: '/plan', permanent: true },
      { source: '/training-goals', destination: '/plan/goals', permanent: true },
      { source: '/trends', destination: '/progress', permanent: true },
      { source: '/recap', destination: '/progress/recap', permanent: true },
      { source: '/coach', destination: '/progress/coach', permanent: true },
      // Round 4 (L.1): Plan opens on Schedule, the calendar. The old calendar
      // URL lands there; a "Next block" link (/plan?next=<id>) written before
      // the split still opens the program generator. Not permanent: a cached
      // 308 cannot be taken back if these routes move again.
      { source: '/plan/calendar', destination: '/plan', permanent: false },
      { source: '/plan', has: [{ type: 'query', key: 'next' }], destination: '/plan/program', permanent: false },
    ];
  },
};

export default withSerwist(nextConfig);
