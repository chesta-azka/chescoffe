'use client';

import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, Coffee, Search, X } from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useStoreCatalog } from '@/hooks/useStoreCatalog';
import {
  CATALOG_CATEGORIES,
  filterCatalogProducts,
  type CatalogCategoryFilter,
} from '@/lib/catalog-utils';
import {
  POPOVER_TRANSITION,
  STAGGER_CONTAINER_VARIANTS,
  STAGGER_ITEM_VARIANTS,
} from '@/lib/motion';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { ProductCard } from '@/components/ProductCard';
import { MenuGridSkeleton } from '@/components/ProductSkeleton';
import { ProductCustomizeSheet } from '@/components/ProductCustomizeSheet';
import { CartDrawer } from '@/components/CartDrawer';
import { TrackOrderModal } from '@/components/TrackOrderModal';
import { FloatingCartBar } from '@/components/FloatingCartBar';
import { MotionButton } from '@/components/ui/MotionButton';
import type { Product } from '@/types';

export function MenuCatalogClient() {
  const { products, storeSettings, isLoading } = useStoreCatalog();
  const { addItem, itemCount, isHydrated } = useCart();

  const [selectedCategory, setSelectedCategory] =
    useState<CatalogCategoryFilter>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const filteredProducts = useMemo(
    () => filterCatalogProducts(products, selectedCategory, searchQuery),
    [products, selectedCategory, searchQuery]
  );

  return (
    <div
      className={`min-h-screen flex flex-col bg-[#F9FAF8] text-[#111827] ${
        isHydrated && itemCount > 0 ? 'pb-20 md:pb-0' : ''
      }`}
    >
      <Navbar
        isOpen={storeSettings.is_open}
        openHour={storeSettings.open_hour}
        closeHour={storeSettings.close_hour}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-12 pb-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#006041]">
            Katalog Lengkap
          </p>
          <h1 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-[-0.025em] text-[#111827]">
            Menu Chescoffe
          </h1>
          <p className="mt-2.5 text-sm sm:text-base text-[#4B5563] leading-relaxed">
            Setiap gelas diracik sesuai pesanan. Pilih minuman untuk mengatur suhu, tingkat gula, dan tambahan ekstra.
          </p>
        </div>

        {!storeSettings.is_open && (
          <div className="mt-6 p-4 rounded-2xl bg-white border border-[#B91C1C]/30 flex items-start gap-3">
            <AlertCircle
              className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5"
              strokeWidth={1.5}
            />
            <p className="text-xs sm:text-sm text-[#111827] leading-relaxed">
              Outlet sedang tutup sementara. Jam operasional{' '}
              <span className="font-mono tabular-nums font-semibold">
                {storeSettings.open_hour}–{storeSettings.close_hour} WIB
              </span>
              . Kamu tetap dapat melihat katalog menu kami.
            </p>
          </div>
        )}

        <div className="mt-8 pb-6 border-b border-[#E5E7EB] flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div
            role="tablist"
            aria-label="Filter kategori menu"
            className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0"
          >
            {CATALOG_CATEGORIES.map((category) => {
              const isActive = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setSelectedCategory(category)}
                  className={`relative h-10 px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                    isActive
                      ? 'text-white border-[#006041]'
                      : 'bg-white text-[#4B5563] border-[#E5E7EB] hover:text-[#006041] hover:border-[#006041]/40'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="activeCategoryPill"
                      transition={POPOVER_TRANSITION}
                      className="absolute inset-0 rounded-[11px] bg-[#006041]"
                    />
                  )}
                  <span className="relative z-10">{category}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72 lg:w-80">
            <Search
              className="w-4 h-4 text-[#4B5563] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.5}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Cari menu kopi"
              placeholder="Cari kopi, matcha, literan..."
              className="w-full h-10 pl-10 pr-9 rounded-xl bg-white border border-[#E5E7EB] text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#006041] focus:ring-2 focus:ring-[#006041]/15 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian"
                className="w-7 h-7 rounded-lg text-[#4B5563] hover:text-[#111827] absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            )}
          </div>
        </div>

        <div className="mt-6 mb-5 flex items-center justify-between text-xs text-[#4B5563]">
          <p>
            Menampilkan{' '}
            <span className="font-mono tabular-nums font-semibold text-[#111827]">
              {filteredProducts.length}
            </span>{' '}
            menu
            {selectedCategory !== 'Semua' ? ` · ${selectedCategory}` : ''}
          </p>
        </div>

        {isLoading && filteredProducts.length === 0 ? (
          <MenuGridSkeleton count={6} />
        ) : filteredProducts.length === 0 ? (
          <div className="py-16 px-4 text-center bg-white border border-[#E5E7EB] rounded-2xl">
            <div className="w-11 h-11 rounded-xl bg-[#E6F2EE] mx-auto flex items-center justify-center text-[#006041]">
              <Coffee className="w-5 h-5" strokeWidth={1.5} />
            </div>
            <h2 className="mt-4 text-base font-semibold text-[#111827]">
              Menu tidak ditemukan
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#4B5563] max-w-sm mx-auto">
              Tidak ada minuman yang cocok dengan kata kunci &ldquo;{searchQuery}&rdquo;.
            </p>
            <MotionButton
              type="button"
              onClick={() => {
                setSelectedCategory('Semua');
                setSearchQuery('');
              }}
              className="mt-5 h-10 px-4 rounded-xl bg-[#006041] text-white text-xs font-semibold hover:bg-[#004B32] transition-colors cursor-pointer"
            >
              Tampilkan Semua Menu
            </MotionButton>
          </div>
        ) : (
          <motion.div
            key={`${selectedCategory}:${searchQuery.trim()}`}
            variants={STAGGER_CONTAINER_VARIANTS}
            initial="hidden"
            animate="visible"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 lg:gap-6"
          >
            {filteredProducts.map((product) => (
              <motion.div key={product.id} variants={STAGGER_ITEM_VARIANTS}>
                <ProductCard
                  product={product}
                  onSelect={setSelectedProduct}
                  isStoreClosed={!storeSettings.is_open}
                />
              </motion.div>
            ))}
          </motion.div>
        )}
      </main>

      <Footer storeSettings={storeSettings} />

      <ProductCustomizeSheet
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={addItem}
      />
      <CartDrawer />
      <TrackOrderModal />
      <FloatingCartBar />
    </div>
  );
}
