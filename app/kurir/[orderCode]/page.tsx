import type { Metadata } from 'next';
import { CourierClient } from '@/components/CourierClient';

export const metadata: Metadata = {
  title: 'Mode Kurir — Chescoffe',
  description: 'Pengantaran pesanan dan siaran lokasi GPS kurir Chescoffe.',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function CourierOrderPage({
  params,
}: {
  params: Promise<{ orderCode: string }>;
}) {
  const { orderCode } = await params;
  return <CourierClient orderCode={decodeURIComponent(orderCode).toUpperCase()} />;
}
