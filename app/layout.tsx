import type { Metadata, Viewport } from 'next';
import { Analytics } from '@vercel/analytics/react';
import { AppProviders } from '@/components/AppProviders';
import './globals.css';

function resolveMetadataBase(): URL {
  const candidates = [
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    'https://chescoffe.vercel.app',
  ];
  for (const raw of candidates) {
    if (!raw || typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    try {
      return new URL(trimmed);
    } catch {
      // Try next candidate
    }
  }
  return new URL('https://chescoffe.vercel.app');
}

const SITE_URL = resolveMetadataBase();
const SITE_TITLE = 'Chescoffe — Freshly Brewed Coffee & Matcha';
const SITE_DESCRIPTION =
  'Pesan kopi & matcha segar langsung dari dapur Chescoffe. Gratis ongkir hingga 4 km, pilihan Cup hingga Botol 1 Liter hemat, dan live tracking kurir.';

export const viewport: Viewport = {
  themeColor: '#003D29',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  metadataBase: SITE_URL,
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  applicationName: 'Chescoffe',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Chescoffe',
  },
  icons: {
    icon: [
      { url: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
  openGraph: {
    type: 'website',
    locale: 'id_ID',
    siteName: 'Chescoffe',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [
      {
        url: '/images/hero-editorial-coffee.jpg',
        width: 1200,
        height: 630,
        alt: 'Chescoffe — Freshly Brewed Coffee & Matcha',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ['/images/hero-editorial-coffee.jpg'],
  },
};

const JSON_LD_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'CafeOrCoffeeShop',
  name: 'Chescoffe',
  description: SITE_DESCRIPTION,
  url: SITE_URL.toString(),
  image: new URL('/images/hero-editorial-coffee.jpg', SITE_URL).toString(),
  servesCuisine: ['Coffee', 'Matcha', 'Specialty Beverages'],
  priceRange: 'Rp 15.000 - Rp 120.000',
  geo: {
    '@type': 'GeoCoordinates',
    latitude: -6.378635,
    longitude: 106.633501,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" suppressHydrationWarning className="overflow-x-hidden">
      <body
        suppressHydrationWarning
        className="font-sans bg-[#F5F7F6] text-[#0A1410] antialiased overflow-x-hidden selection:bg-[#003D29] selection:text-white"
      >
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(JSON_LD_SCHEMA).replace(/</g, '\\u003c'),
          }}
        />
        <AppProviders>{children}</AppProviders>
        <Analytics />
      </body>
    </html>
  );
}
