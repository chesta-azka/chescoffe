import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { MenuCatalogClient } from '@/components/MenuCatalogClient';
import { MenuGridSkeleton } from '@/components/ProductSkeleton';

export const metadata: Metadata = {
  title: 'Menu Lengkap — Chescoffe',
  description:
    'Jelajahi katalog kopi specialty, non-coffee, dan kopi literan Chescoffe. Kustomisasi suhu, gula, dan tambahan sesuai seleramu.',
};

export default function MenuPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F5F7F6] px-4 sm:px-6 lg:px-8 py-8">
          <div className="max-w-7xl mx-auto">
            <MenuGridSkeleton count={6} />
          </div>
        </div>
      }
    >
      <MenuCatalogClient />
    </Suspense>
  );
}
