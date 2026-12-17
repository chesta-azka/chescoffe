import type { Metadata } from 'next';
import { CheckoutClient } from '@/components/CheckoutClient';

export const metadata: Metadata = {
  title: 'Checkout — Chescoffe',
  description:
    'Atur titik pengantaran, hitung ongkir otomatis dari outlet Chescoffe, dan selesaikan pembayaran QRIS via RBPay.',
};

export default function CheckoutPage() {
  return <CheckoutClient />;
}
