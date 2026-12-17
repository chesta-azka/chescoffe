'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  Bike,
  Coffee,
  Search,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useStoreCatalog } from '@/hooks/useStoreCatalog';
import {
  CATALOG_CATEGORIES,
  filterCatalogProducts,
  type CatalogCategoryFilter,
} from '@/lib/catalog-utils';
import {
  readFulfillmentPreference,
  saveFulfillmentPreference,
  type FulfillmentMode,
} from '@/lib/eta';
import { getDefaultVariantForProduct } from '@/lib/product-variants';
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
import { ReviewsShowcase } from '@/components/ReviewsShowcase';
import { PromoBannerCarousel } from '@/components/PromoBannerCarousel';
import { CatalogRatingBadge } from '@/components/CatalogRatingBadge';
import { MotionButton } from '@/components/ui/MotionButton';
import type { Product } from '@/types';

function hasOneLiterOption(product: Product): boolean {
  if (product.category === 'Literan') return true;
  if (!Array.isArray(product.variants)) return false;
  return product.variants.some(
    (v) => v.id === '1liter' && v.isAvailable && v.stock > 0
  );
}

export function MenuCatalogClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sizeParam = (searchParams.get('size') || '').trim().toLowerCase();
  const isOneLiterFilterActive = sizeParam === '1liter';

  const { products, storeSettings, isLoading } = useStoreCatalog();
  const { addItem } = useCart();

  const [selectedCategory, setSelectedCategory] =
    useState<CatalogCategoryFilter>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [preferredMode, setPreferredMode] = useState<FulfillmentMode | null>(
    null
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPreferredMode(readFulfillmentPreference());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const handleToggleFulfillmentMode = (nextMode: FulfillmentMode) => {
    saveFulfillmentPreference(nextMode);
    setPreferredMode(nextMode);
  };

  const handleClearSizeFilter = () => {
    router.replace('/menu', { scroll: false });
  };

  const handleToggleOneLiterFilter = () => {
    if (isOneLiterFilterActive) {
      router.replace('/menu', { scroll: false });
    } else {
      router.replace('/menu?size=1liter', { scroll: false });
    }
  };

  const handleInstantAddProduct = useCallback(
    (product: Product) => {
      if (!storeSettings.is_open || !product.is_available) return;
      const preferredVariant = isOneLiterFilterActive
        ? product.variants?.find(
            (v) => v.id === '1liter' && v.isAvailable && v.stock > 0
          ) ?? getDefaultVariantForProduct(product)
        : getDefaultVariantForProduct(product);

      addItem({
        product,
        variant: preferredVariant,
        variantId: preferredVariant?.id,
        temperature: product.allowed_temperatures?.[0] ?? 'Ice',
        sugarLevel: product.allowed_sugar_levels?.[0] ?? 'Normal',
        selectedAddons: [],
        note: '',
        quantity: 1,
      });
    },
    [addItem, isOneLiterFilterActive, storeSettings.is_open]
  );

  const filteredProducts = useMemo(() => {
    const base = filterCatalogProducts(products, selectedCategory, searchQuery);
    if (!isOneLiterFilterActive) return base;
    return base.filter(hasOneLiterOption);
  }, [products, selectedCategory, searchQuery, isOneLiterFilterActive]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7F6] text-[#0A1410] pb-32 md:pb-0">
      <Navbar
        isOpen={storeSettings.is_open}
        openHour={storeSettings.open_hour}
        closeHour={storeSettings.close_hour}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-8">
        <div className="mb-7">
          <PromoBannerCarousel variant="compact" showTrustStrip={false} />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#003D29]">
                Katalog Lengkap
              </p>
              <CatalogRatingBadge />
            </div>
            <h1 className="mt-1.5 text-2xl sm:text-4xl font-semibold tracking-[-0.025em] text-[#0A1410]">
              {isOneLiterFilterActive ? 'Paket Hemat 1 Liter' : 'Menu Chescoffe'}
            </h1>
            <p className="mt-2 text-xs sm:text-base text-[#4B5563] leading-relaxed">
              {isOneLiterFilterActive
                ? 'Menampilkan semua menu yang tersedia dalam kemasan botol segel 1 Liter (= 5 gelas, lebih hemat!).'
                : 'Setiap gelas diracik sesuai pesanan. Ketuk + untuk tambah instan atau klik kartu untuk atur ukuran & gula.'}
            </p>
          </div>

          {/* Order Mode Quick Indicator / Switcher */}
          {preferredMode && (
            <div className="inline-flex items-center p-1 rounded-xl bg-white border border-black/5 shadow-[0_2px_10px_rgba(0,61,41,0.04)] self-start sm:self-auto shrink-0">
              <button
                type="button"
                onClick={() => handleToggleFulfillmentMode('delivery')}
                className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  preferredMode === 'delivery'
                    ? 'bg-[#003D29] text-white'
                    : 'text-[#4B5563] hover:text-[#003D29]'
                }`}
              >
                <Bike className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Antar</span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleFulfillmentMode('pickup')}
                className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  preferredMode === 'pickup'
                    ? 'bg-[#003D29] text-white'
                    : 'text-[#4B5563] hover:text-[#003D29]'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Ambil di Gerbang</span>
              </button>
            </div>
          )}
        </div>

        {!storeSettings.is_open && (
          <div className="mt-5 p-4 rounded-2xl bg-white border border-[#B91C1C]/30 flex items-start gap-3">
            <AlertCircle
              className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5"
              strokeWidth={1.5}
            />
            <p className="text-xs sm:text-sm text-[#0A1410] leading-relaxed">
              Outlet sedang tutup sementara. Jam operasional{' '}
              <span className="font-mono tabular-nums font-semibold">
                {storeSettings.open_hour}–{storeSettings.close_hour} WIB
              </span>
              . Kamu tetap dapat melihat katalog menu kami.
            </p>
          </div>
        )}

        <div className="mt-7 pb-5 border-b border-[#E5E7EB] flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
            <div
              role="tablist"
              aria-label="Filter kategori menu"
              className="flex items-center gap-2"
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
                        ? 'text-white border-[#003D29]'
                        : 'bg-white text-[#4B5563] border-[#E5E7EB] hover:text-[#003D29] hover:border-[#003D29]/40'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="activeCategoryPill"
                        transition={POPOVER_TRANSITION}
                        className="absolute inset-0 rounded-[11px] bg-[#003D29]"
                      />
                    )}
                    <span className="relative z-10">{category}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleToggleOneLiterFilter}
              data-testid="filter-1liter-chip"
              className={`h-10 px-3.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                isOneLiterFilterActive
                  ? 'bg-[#E6F2EE] text-[#003D29] border-[#003D29]'
                  : 'bg-white text-[#4B5563] border-[#E5E7EB] hover:text-[#003D29] hover:border-[#003D29]/40'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>1 Liter</span>
              {isOneLiterFilterActive && <X className="w-3.5 h-3.5 ml-0.5" strokeWidth={2} />}
            </button>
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
              className="w-full h-10 pl-10 pr-9 rounded-xl bg-white border border-[#E5E7EB] text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian"
                className="w-7 h-7 rounded-lg text-[#4B5563] hover:text-[#0A1410] absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 mb-5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#4B5563]">
          <p>
            Menampilkan{' '}
            <span className="font-mono tabular-nums font-semibold text-[#0A1410]">
              {filteredProducts.length}
            </span>{' '}
            menu
            {selectedCategory !== 'Semua' ? ` · ${selectedCategory}` : ''}
            {isOneLiterFilterActive ? ' · Tersedia Ukuran 1 Liter' : ''}
          </p>

          {isOneLiterFilterActive && (
            <button
              type="button"
              onClick={handleClearSizeFilter}
              className="text-xs font-semibold text-[#003D29] hover:underline cursor-pointer"
            >
              Tampilkan semua ukuran
            </button>
          )}
        </div>

        {isLoading && filteredProducts.length === 0 ? (
          <MenuGridSkeleton count={6} />
        ) : filteredProducts.length === 0 ? (
          <div className="py-16 px-4 text-center bg-white border border-[#E5E7EB] rounded-2xl">
            <div className="w-11 h-11 rounded-xl bg-[#E6F2EE] mx-auto flex items-center justify-center text-[#003D29]">
              <Coffee className="w-5 h-5" strokeWidth={1.5} />
            </div>
            <h2 className="mt-4 text-base font-semibold text-[#0A1410]">
              Menu tidak ditemukan
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#4B5563] max-w-sm mx-auto">
              {searchQuery
                ? `Tidak ada minuman yang cocok dengan kata kunci "${searchQuery}".`
                : 'Belum ada menu untuk filter yang dipilih.'}
            </p>
            <MotionButton
              type="button"
              onClick={() => {
                setSelectedCategory('Semua');
                setSearchQuery('');
                if (isOneLiterFilterActive) handleClearSizeFilter();
              }}
              className="mt-5 h-10 px-4 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors cursor-pointer"
            >
              Tampilkan Semua Menu
            </MotionButton>
          </div>
        ) : (
          <motion.div
            key={`${selectedCategory}:${sizeParam}:${searchQuery.trim()}`}
            variants={STAGGER_CONTAINER_VARIANTS}
            initial="hidden"
            animate="visible"
            className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-5 lg:gap-6"
          >
            {filteredProducts.map((product) => (
              <motion.div key={product.id} variants={STAGGER_ITEM_VARIANTS}>
                <ProductCard
                  product={product}
                  onSelect={setSelectedProduct}
                  onQuickAdd={handleInstantAddProduct}
                  isStoreClosed={!storeSettings.is_open}
                />
              </motion.div>
            ))}
          </motion.div>
        )}
      </main>

      <ReviewsShowcase compact />

      <Footer storeSettings={storeSettings} />

      <ProductCustomizeSheet
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={addItem}
      />
      <CartDrawer />
      <TrackOrderModal />
    </div>
  );
}
