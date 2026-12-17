import type { Metadata } from 'next';
import { AdminDashboardClient } from '@/components/admin/AdminDashboardClient';

export const metadata: Metadata = {
  title: 'Dashboard Admin — Chescoffe',
  description:
    'Panel operasional realtime Chescoffe untuk manajemen pesanan masuk, stok menu, dan pengaturan toko.',
};

export default function AdminPage() {
  return <AdminDashboardClient />;
}
