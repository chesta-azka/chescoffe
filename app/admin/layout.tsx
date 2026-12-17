import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Admin Dashboard',
  description:
    'Panel operasional internal Chescoffe untuk manajemen pesanan, menu, ulasan, dan pengaturan outlet.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="min-h-screen bg-[#F5F7F6]">{children}</div>;
}
