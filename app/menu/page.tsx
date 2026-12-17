import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { MenuCatalogClient } from '@/components/MenuCatalogClient';

export const metadata: Metadata = {
  title: 'Menu Lengkap — Chescoffe',
  description:
    'Jelajahi katalog kopi specialty, non-coffee, dan kopi literan Chescoffe. Kustomisasi suhu, gula, dan tambahan sesuai seleramu.',
};

export default function MenuPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F5F7F6] flex items-center justify-center text-sm text-[#4B5563]">
          Memuat katalog menu Chescoffe...
        </div>
      }
    >
      <MenuCatalogClient />
    </Suspense>
  );
}
