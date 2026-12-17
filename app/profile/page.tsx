import type { Metadata } from 'next';
import { ProfileClient } from '@/components/ProfileClient';

export const metadata: Metadata = {
  title: 'Profil Member',
  description:
    'Kelola profil member, foto avatar, nomor WhatsApp, dan alamat pengiriman tersimpan di Chescoffe.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function ProfilePage() {
  return <ProfileClient />;
}
