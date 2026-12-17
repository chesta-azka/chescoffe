import type { Metadata } from 'next';
import { MenuCatalogClient } from '@/components/MenuCatalogClient';

export const metadata: Metadata = {
  title: 'Menu Lengkap — Chescoffe',
  description:
    'Jelajahi katalog kopi specialty, non-coffee, dan kopi literan Chescoffe. Kustomisasi suhu, gula, dan tambahan sesuai seleramu.',
};

export default function MenuPage() {
  return <MenuCatalogClient />;
}
