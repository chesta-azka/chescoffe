import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import { AppProviders } from '@/components/AppProviders';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plus-jakarta-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Chescoffe — Specialty Coffee Ordering',
  description:
    'Pemesanan kopi lokal specialty minimalis dengan kustomisasi minuman, harga transparan, dan diskon member 10%.',
  openGraph: {
    title: 'Chescoffe — Specialty Coffee Ordering',
    description:
      'Pemesanan kopi lokal specialty minimalis dengan kustomisasi minuman, harga transparan, dan diskon member 10%.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Chescoffe — Specialty Coffee Ordering',
    description:
      'Pemesanan kopi lokal specialty minimalis dengan kustomisasi minuman, harga transparan, dan diskon member 10%.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="id"
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="font-sans bg-[#F9FAF8] text-[#111827] antialiased selection:bg-[#006041] selection:text-white"
      >
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
