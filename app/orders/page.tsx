import type { Metadata } from 'next';
import { OrdersClient } from '@/components/OrdersClient';

export const metadata: Metadata = {
  title: 'Pesanan Saya',
  description:
    'Riwayat pesanan dan pantau status live pesanan kopi Chescoffe Anda secara langsung.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function OrdersPage() {
  return <OrdersClient />;
}
