'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { LayoutGroup, motion } from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import {
  Bike,
  Clock,
  CloudRain,
  Coffee,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useUI } from '@/context/UIContext';
import { useStoreCatalog } from '@/hooks/useStoreCatalog';
import { useStoreStatus } from '@/hooks/useStoreStatus';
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
import {
  getDefaultVariantForProduct,
  VARIANT_META,
} from '@/lib/product-variants';
import {
  REDUCED_STAGGER_CONTAINER_VARIANTS,
  REDUCED_STAGGER_ITEM_VARIANTS,
  RESPONSIVE_SPRING,
  STAGGER_CONTAINER_VARIANTS,
  STAGGER_ITEM_VARIANTS,
} from '@/lib/motion';
import { BuyerAppShell } from '@/components/BuyerAppShell';
import { Footer } from '@/components/Footer';
import { ProductCard } from '@/components/ProductCard';
import { MenuGridSkeleton } from '@/components/ProductSkeleton';
import { ProductCustomizeSheet } from '@/components/ProductCustomizeSheet';
import { ReviewsShowcase } from '@/components/ReviewsShowcase';
import { CatalogRatingBadge } from '@/components/CatalogRatingBadge';
import { MotionButton } from '@/components/ui/MotionButton';
import type { Product, ProductVariantId } from '@/types';

type SizeFilterParam = '' | 'cup' | '250ml' | '1liter';

function normalizeSizeParam(raw: string | null): SizeFilterParam {
  const cleaned = (raw || '').trim().toLowerCase();
  if (cleaned === 'cup' || cleaned === '250ml' || cleaned === '1liter') {
    return cleaned;
  }
  return '';
}

function hasVariantOption(
  product: Product,
  size: Exclude<SizeFilterParam, ''>
): boolean {
  if (size === '1liter' && product.category === 'Literan') return true;
  if (!Array.isArray(product.variants) || product.variants.length === 0) {
    return size === 'cup';
  }
  return product.variants.some(
    (v) => v.id === size && v.isAvailable && v.stock > 0
  );
}

const SIZE_FILTER_OPTIONS: Array<{ id: SizeFilterParam; label: string }> = [
  { id: '', label: 'Semua Ukuran' },
  { id: 'cup', label: 'Cup' },
  { id: '250ml', label: '250ml' },
  { id: '1liter', label: '1 Liter' },
];

export function MenuCatalogClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const prefersReducedMotion = useSafeReducedMotion();
  const sizeParam = normalizeSizeParam(searchParams.get('size'));
  const queryParam = (searchParams.get('q') || '').trim();

  const { products, storeSettings, isLoading } = useStoreCatalog();
  const { storeMode } = useStoreStatus();
  const { addItem } = useCart();
  const { showToast } = useUI();
  const isPickupOnly = storeMode === 'PICKUP_ONLY';

  const [selectedCategory, setSelectedCategory] =
    useState<CatalogCategoryFilter>('Semua');
  const [searchQuery, setSearchQuery] = useState(queryParam);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [preferredMode, setPreferredMode] = useState<FulfillmentMode | null>(
    null
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchQuery(queryParam);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [queryParam]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPreferredMode(readFulfillmentPreference());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const handleToggleFulfillmentMode = (nextMode: FulfillmentMode) => {
    if (isPickupOnly && nextMode === 'delivery') {
      showToast(
        'Hujan deras / kurir penuh — khusus Ambil Sendiri dulu ya',
        'info'
      );
      return;
    }
    saveFulfillmentPreference(nextMode);
    setPreferredMode(nextMode);
    showToast(
      nextMode === 'pickup'
        ? 'Mode Pick-Up di Gerbang Cluster aktif'
        : 'Mode Antar ke Alamat aktif',
      'info'
    );
  };

  const handleSelectSizeFilter = (nextSize: SizeFilterParam) => {
    const params = new URLSearchParams();
    if (nextSize) params.set('size', nextSize);
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    const qs = params.toString();
    router.replace(qs ? `/menu?${qs}` : '/menu', { scroll: false });
  };

  const handleInstantAddProduct = useCallback(
    (product: Product) => {
      if (!product.is_available) {
        showToast('Stok menu ini sedang habis', 'info');
        return;
      }

      const preferredVariant = sizeParam
        ? (product.variants?.find(
            (v) =>
              v.id === (sizeParam as ProductVariantId) &&
              v.isAvailable &&
              v.stock > 0
          ) ?? getDefaultVariantForProduct(product))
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

      const variantLabel = preferredVariant?.id
        ? VARIANT_META[preferredVariant.id]?.shortLabel
        : '';
      showToast(
        storeSettings.is_open
          ? `${product.name}${variantLabel ? ` (${variantLabel})` : ''} masuk keranjang`
          : `${product.name}${variantLabel ? ` (${variantLabel})` : ''} disimpan ke keranjang (kedai sedang tutup)`,
        'success'
      );
    },
    [addItem, showToast, sizeParam, storeSettings.is_open]
  );

  const filteredProducts = useMemo(() => {
    const base = filterCatalogProducts(products, selectedCategory, searchQuery);
    if (!sizeParam) return base;
    return base.filter((p) => hasVariantOption(p, sizeParam));
  }, [products, selectedCategory, searchQuery, sizeParam]);

  const pageTitle =
    sizeParam === '1liter'
      ? 'Paket 1 Liter'
      : sizeParam === '250ml'
        ? 'Botol 250ml'
        : sizeParam === 'cup'
          ? 'Menu Cup'
          : 'Menu Chescoffe';

  return (
    <BuyerAppShell
      mode="subpage"
      title={pageTitle}
      subtitle="Katalog Lengkap"
      backHref="/"
      rightAction={<CatalogRatingBadge />}
    >
      {/* 1. Apple Liquid Glass Search Bar */}
      <div className="relative">
        <Search
          className="w-4 h-4 text-[#003D29]/70 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
          strokeWidth={2}
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label="Cari menu kopi"
          placeholder="Cari kopi susu, matcha, literan..."
          className="w-full h-12 pl-11 pr-10 rounded-full glass-light text-sm text-[#0A1410] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#003D29]/25 transition-all"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="Hapus pencarian"
            className="w-7 h-7 rounded-full text-[#4B5563] hover:text-[#0A1410] absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" strokeWidth={2} />
          </button>
        )}
      </div>

      {/* 2. Fulfillment Mode Quick Switcher */}
      {preferredMode && (
        <div className="glass-card-list rounded-full p-1 inline-flex items-center">
          <button
            type="button"
            disabled={isPickupOnly}
            onClick={() => handleToggleFulfillmentMode('delivery')}
            className={`h-8 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              isPickupOnly
                ? 'text-[#9CA3AF] cursor-not-allowed opacity-60'
                : preferredMode === 'delivery'
                  ? 'bg-[#003D29] text-white cursor-pointer'
                  : 'text-[#4B5563] hover:text-[#003D29] cursor-pointer'
            }`}
          >
            <Bike className="w-3.5 h-3.5" strokeWidth={1.85} />
            <span>Antar ke Alamat</span>
          </button>
          <button
            type="button"
            onClick={() => handleToggleFulfillmentMode('pickup')}
            className={`h-8 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              isPickupOnly || preferredMode === 'pickup'
                ? 'bg-[#003D29] text-white'
                : 'text-[#4B5563] hover:text-[#003D29]'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" strokeWidth={1.85} />
            <span>Pick-Up Gerbang</span>
          </button>
        </div>
      )}

      {storeMode === 'CLOSED' && (
        <div
          role="status"
          data-testid="menu-closed-banner"
          className="glass-light rounded-2xl px-4 py-2.5 border border-[#B91C1C]/20 flex items-center gap-2.5"
        >
          <Clock className="w-4 h-4 text-[#B91C1C] shrink-0" strokeWidth={1.85} />
          <p className="text-xs font-medium text-[#0A1410] leading-snug">
            Kedai sedang tutup sementara — kamu tetap bisa pilih menu &amp; simpan ke keranjang.
          </p>
        </div>
      )}
      {isPickupOnly && (
        <div
          role="status"
          data-testid="menu-pickup-only-banner"
          className="glass-light rounded-2xl px-4 py-2.5 border border-amber-500/30 bg-amber-50/70 flex items-center gap-2.5"
        >
          <CloudRain className="w-4 h-4 text-amber-700 shrink-0" strokeWidth={1.85} />
          <p className="text-xs font-medium text-amber-950 leading-snug">
            Hujan deras / kurir penuh — khusus Ambil Sendiri dulu ya
          </p>
        </div>
      )}

      {/* 3. Category Pills + Size Filter Pills */}
      <div className="space-y-3">
        <LayoutGroup id="menu-catalog-categories">
          <div
            role="tablist"
            aria-label="Filter kategori menu"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-5 px-5 py-0.5"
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
                  className={`relative h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                    isActive
                      ? 'text-white border-[#003D29]'
                      : 'bg-white text-[#4B5563] border-black/8 hover:text-[#003D29] hover:border-[#003D29]/40'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="activePill"
                      transition={
                        prefersReducedMotion
                          ? { duration: 0.12 }
                          : RESPONSIVE_SPRING
                      }
                      className="absolute inset-0 rounded-full bg-[#003D29]"
                    />
                  )}
                  <span className="relative z-10">{category}</span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>

        {/* Variant Size Filter Chips */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-5 px-5 py-0.5">
          {SIZE_FILTER_OPTIONS.map((opt) => {
            const isActive = sizeParam === opt.id;
            return (
              <button
                key={opt.id || 'all-sizes'}
                type="button"
                data-testid={
                  opt.id === '1liter' ? 'filter-1liter-chip' : undefined
                }
                onClick={() => handleSelectSizeFilter(opt.id)}
                className={`h-8 px-3.5 rounded-full text-[11px] font-semibold whitespace-nowrap border inline-flex items-center gap-1 transition-all active:scale-[0.97] cursor-pointer ${
                  isActive
                    ? 'bg-[#E6F2EE] text-[#003D29] border-[#003D29]/40'
                    : 'bg-white/80 text-[#4B5563] border-black/8 hover:text-[#003D29]'
                }`}
              >
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Result Count */}
      <div className="flex items-center justify-between gap-2 text-xs text-[#4B5563]">
        <p>
          Menampilkan{' '}
          <span className="font-mono tabular-nums font-bold text-[#0A1410]">
            {filteredProducts.length}
          </span>{' '}
          menu
          {selectedCategory !== 'Semua' ? ` · ${selectedCategory}` : ''}
          {sizeParam ? ` · ${VARIANT_META[sizeParam].shortLabel}` : ''}
        </p>

        {(sizeParam || selectedCategory !== 'Semua' || searchQuery) && (
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('Semua');
              setSearchQuery('');
              handleSelectSizeFilter('');
            }}
            className="text-xs font-semibold text-[#003D29] hover:underline cursor-pointer"
          >
            Reset Filter
          </button>
        )}
      </div>

      {/* 5. 60 FPS Crisp Solid Menu Grid (Zero backdrop-blur on scroll cards) */}
      {isLoading && filteredProducts.length === 0 ? (
        <MenuGridSkeleton count={6} />
      ) : filteredProducts.length === 0 ? (
        <div className="py-14 px-5 text-center glass-card-list rounded-[24px]">
          <div className="w-12 h-12 rounded-full bg-[#E6F2EE] mx-auto flex items-center justify-center text-[#003D29]">
            <Coffee className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <h2 className="mt-4 text-base font-bold text-[#0A1410]">
            Menu tidak ditemukan
          </h2>
          <p className="mt-1 text-xs text-[#4B5563] max-w-xs mx-auto leading-relaxed">
            {searchQuery
              ? `Tidak ada minuman yang cocok dengan kata kunci "${searchQuery}".`
              : 'Belum ada menu untuk filter yang dipilih.'}
          </p>
          <MotionButton
            type="button"
            onClick={() => {
              setSelectedCategory('Semua');
              setSearchQuery('');
              handleSelectSizeFilter('');
            }}
            className="mt-5 h-10 px-5 rounded-full bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors cursor-pointer"
          >
            Tampilkan Semua Menu
          </MotionButton>
        </div>
      ) : (
        <motion.div
          key={`${selectedCategory}:${sizeParam}:${searchQuery.trim()}`}
          variants={
            prefersReducedMotion
              ? REDUCED_STAGGER_CONTAINER_VARIANTS
              : STAGGER_CONTAINER_VARIANTS
          }
          initial="hidden"
          animate="visible"
          className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 sm:gap-4"
        >
          {filteredProducts.map((product) => (
            <motion.div
              key={product.id}
              layout
              variants={
                prefersReducedMotion
                  ? REDUCED_STAGGER_ITEM_VARIANTS
                  : STAGGER_ITEM_VARIANTS
              }
            >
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

      <div className="-mx-5 pt-2">
        <ReviewsShowcase compact />
      </div>

      <div className="-mx-5">
        <Footer storeSettings={storeSettings} />
      </div>

      <ProductCustomizeSheet
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={addItem}
      />
    </BuyerAppShell>
  );
}
