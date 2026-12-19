import type { Metadata } from 'next';
import { CourierDashboardClient } from '@/components/CourierDashboardClient';

export const metadata: Metadata = {
  title: 'Mode Kurir Real-Time — Chescoffe',
  description:
    'Dasbor pengantaran kurir Chescoffe dengan live GPS broadcaster, navigasi cepat, dan konfirmasi gestur geser.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function CourierPage() {
  return <CourierDashboardClient />;
}
