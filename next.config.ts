import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

export default function nextConfig(phase: string): NextConfig {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;

  return {
    distDir: isDev ? '.next-dev' : '.next',
    reactStrictMode: true,
    onDemandEntries: {
      maxInactiveAge: 25 * 1000,
      pagesBufferLength: 2,
    },
    experimental: {
      optimizePackageImports: ['lucide-react', 'framer-motion'],
      ...(!isDev
        ? {
            webpackMemoryOptimizations: true,
            webpackBuildWorker: true,
            cpus: 1,
          }
        : {}),
    },
    productionBrowserSourceMaps: false,
    serverExternalPackages: ['firebase-admin'],
    eslint: {
      ignoreDuringBuilds: true,
    },
    typescript: {
      ignoreBuildErrors: false,
    },
    images: {
      remotePatterns: [
        {
          protocol: 'https',
          hostname: 'picsum.photos',
          port: '',
          pathname: '/**',
        },
        {
          protocol: 'https',
          hostname: 'lh3.googleusercontent.com',
          port: '',
          pathname: '/**',
        },
        {
          protocol: 'https',
          hostname: 'firebasestorage.googleapis.com',
          port: '',
          pathname: '/**',
        },
        {
          protocol: 'https',
          hostname: 'rbpay.web.id',
          port: '',
          pathname: '/**',
        },
        {
          protocol: 'https',
          hostname: 'api.rbpay.web.id',
          port: '',
          pathname: '/**',
        },
        {
          protocol: 'https',
          hostname: 'res.cloudinary.com',
          port: '',
          pathname: '/**',
        },
        {
          protocol: 'https',
          hostname: 'api.dicebear.com',
          port: '',
          pathname: '/**',
        },
        {
          protocol: 'https',
          hostname: 'api.mapbox.com',
          port: '',
          pathname: '/**',
        },
      ],
    },
    output: 'standalone',
    ...(!process.env.TURBOPACK
      ? {
          webpack: (config, { dev }) => {
            if (dev && process.env.DISABLE_HMR === 'true') {
              config.watchOptions = {
                ignored: /.*/,
              };
            }
            return config;
          },
        }
      : {}),
    async headers() {
      const securityHeaders = [
        {
          key: 'Cross-Origin-Opener-Policy',
          value: 'same-origin-allow-popups',
        },
        {
          key: 'X-Content-Type-Options',
          value: 'nosniff',
        },
        ...(!isDev
          ? [
              {
                key: 'X-Frame-Options',
                value: 'DENY',
              },
            ]
          : []),
        {
          key: 'Referrer-Policy',
          value: 'strict-origin-when-cross-origin',
        },
        {
          key: 'Permissions-Policy',
          value: 'camera=(self), geolocation=(self), microphone=()',
        },
        {
          key: 'Strict-Transport-Security',
          value: 'max-age=63072000; includeSubDomains; preload',
        },
      ];

      return [
        {
          source: '/(.*)',
          headers: securityHeaders,
        },
      ];
    },
  };
}
