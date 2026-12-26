import type { NextConfig } from 'next'

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  typedRoutes: true,
  experimental: { serverActions: { bodySizeLimit: '4mb' } },
  // These packages use Node.js runtime APIs and bundled filesystem resources;
  // keep them external to avoid Turbopack resolving those resources at build time.
  // pdfjs-dist: the bundled chunk breaks at module evaluation on Vercel
  // (500 on /internal-docs/[id]); requiring it from node_modules works.
  serverExternalPackages: ['@doscientos/verifactu', '@react-pdf/renderer', 'pdfjs-dist'],
  // The XML validator ships a portable WASM runtime; retain it in serverless output.
  // `pdfjs-dist` (externalized above) lazily loads `pdf.worker.mjs` when parsing
  // PDFs; static tracing only follows `pdf.mjs`, so ship the whole legacy build.
  outputFileTracingIncludes: {
    '/*': ['./node_modules/libxml2-wasm/**/*', './node_modules/pdfjs-dist/legacy/build/**/*'],
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'hnzyllbksqvamqfubhri.supabase.co' },
      { protocol: 'https', hostname: 'avatars.githubusercontent.com' },
    ],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // Covers HTML and non-HTML responses such as public proposal and invoice PDFs.
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
        ],
      },
    ]
  },
}

export default config
