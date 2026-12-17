import type { Metadata } from 'next';
import { TrackOrderClient } from '@/components/TrackOrderClient';

export const metadata: Metadata = {
  title: 'Lacak Pesanan — Chescoffe',
  description:
    'Pantau status pembuatan kopi dan posisi kurir Chescoffe secara realtime tanpa perlu login.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default async function TrackOrderPage({
  params,
}: {
  params: Promise<{ orderCode: string }>;
}) {
  const { orderCode } = await params;
  return (
    <TrackOrderClient
      orderCode={decodeURIComponent(orderCode).trim().toUpperCase()}
    />
  );
}
