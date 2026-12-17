'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Bike,
  Check,
  ChevronRight,
  Coffee,
  Plus,
  RotateCcw,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useStoreCatalog } from '@/hooks/useStoreCatalog';
import { getFeaturedProducts } from '@/lib/catalog-utils';
import { formatRupiah } from '@/lib/cart-utils';
import { saveFulfillmentPreference, type FulfillmentMode } from '@/lib/eta';
import { optimizeCloudinaryUrl } from '@/lib/imageToWebp';
import {
  isActiveOrderStatus,
  loadOrderHistoryFromStorage,
  type LocalOrderHistoryEntry,
} from '@/lib/order-history';
import {
  getDefaultVariantForProduct,
  getLowestAvailableVariantPrice,
} from '@/lib/product-variants';
import {
  BUTTON_TAP_SPRING,
  STAGGER_CONTAINER_VARIANTS,
  STAGGER_ITEM_VARIANTS,
} from '@/lib/motion';
import { PersonalHomeHeader } from '@/components/PersonalHomeHeader';
import { PromoBannerCarousel } from '@/components/PromoBannerCarousel';
import { ProductCard } from '@/components/ProductCard';
import { MenuGridSkeleton } from '@/components/ProductSkeleton';
import { ProductCustomizeSheet } from '@/components/ProductCustomizeSheet';
import { CartDrawer } from '@/components/CartDrawer';
import { TrackOrderModal } from '@/components/TrackOrderModal';
import { ReviewsShowcase } from '@/components/ReviewsShowcase';
import { LoyaltyCard } from '@/components/LoyaltyCard';
import { CatalogRatingBadge } from '@/components/CatalogRatingBadge';
import { Footer } from '@/components/Footer';
import type { Product } from '@/types';

function formatLiveOrderStatusLabel(status: string): string {
  switch (status.toUpperCase()) {
    case 'MENUNGGU':
    case 'MENUNGGU_PEMBAYARAN':
      return 'menunggu pembayaran';
    case 'DITERIMA':
    case 'PESANAN_MASUK':
      return 'diterima kedai';
    case 'DIBUAT':
    case 'SEDANG_DIRACIK':
    case 'LAGI_DIPACK':
      return 'diracik barista';
    case 'SIAP_DIAMBIL':
      return 'siap diambil di gerbang';
    case 'DITERIMA_KURIR':
      return 'siap diantar kurir';
    case 'KURIR_JALAN':
    case 'DIANTAR_KURIR':
      return 'diantar kurir ke lokasimu';
    default:
      return 'diproses';
  }
}

export function LandingClient() {
  const router = useRouter();
  const { products, storeSettings, isLoading } = useStoreCatalog();
  const { addItem } = useCart();

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [orderHistory, setOrderHistory] = useState<LocalOrderHistoryEntry[]>([]);
  const [reorderedId, setReorderedId] = useState<string | null>(null);

  useEffect(() => {
    const syncHistory = () => {
      setOrderHistory(loadOrderHistoryFromStorage());
    };
    const timer = window.setTimeout(syncHistory, 0);
    window.addEventListener('chescoffe:order-history-updated', syncHistory);
    window.addEventListener('storage', syncHistory);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('chescoffe:order-history-updated', syncHistory);
      window.removeEventListener('storage', syncHistory);
    };
  }, []);

  const activeLiveOrder = useMemo(
    () => orderHistory.find((entry) => isActiveOrderStatus(entry.status)) ?? null,
    [orderHistory]
  );

  // Match previously ordered favorite products from local order history
  const favoriteReorderProducts = useMemo(() => {
    if (orderHistory.length === 0 || products.length === 0) return [];
    const matched = new Map<string, Product>();
    for (const entry of orderHistory) {
      const summaryLower = entry.itemSummary.toLowerCase();
      for (const product of products) {
        if (matched.has(product.id)) continue;
        if (summaryLower.includes(product.name.toLowerCase())) {
          matched.set(product.id, product);
        }
      }
      if (matched.size >= 4) break;
    }
    return Array.from(matched.values());
  }, [orderHistory, products]);

  const bestSellerProducts = useMemo(
    () => getFeaturedProducts(products, 4),
    [products]
  );

  const handleChooseOrderMode = useCallback(
    (mode: FulfillmentMode) => {
      saveFulfillmentPreference(mode);
      router.push('/menu');
    },
    [router]
  );

  const handleInstantAddProduct = useCallback(
    (product: Product) => {
      if (!storeSettings.is_open || !product.is_available) return;
      const variant = getDefaultVariantForProduct(product);
      addItem({
        product,
        variant,
        variantId: variant?.id,
        temperature: product.allowed_temperatures?.[0] ?? 'Ice',
        sugarLevel: product.allowed_sugar_levels?.[0] ?? 'Normal',
        selectedAddons: [],
        note: '',
        quantity: 1,
      });
    },
    [addItem, storeSettings.is_open]
  );

  const handleQuickReorder = useCallback(
    (product: Product) => {
      handleInstantAddProduct(product);
      setReorderedId(product.id);
      window.setTimeout(() => {
        setReorderedId((curr) => (curr === product.id ? null : curr));
      }, 1200);
    },
    [handleInstantAddProduct]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7F6] text-[#0A1410] pb-32 md:pb-0">
      {/* 1. Compact Personal Header (Sticky Apple Glass) */}
      <PersonalHomeHeader
        isOpen={storeSettings.is_open}
        openHour={storeSettings.open_hour}
        closeHour={storeSettings.close_hour}
      />

      <main className="flex-1 w-full">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-8 space-y-6 sm:space-y-8">
          {/* 2. Hero Carousel "Luxury Hard-Selling" (4s auto-slide + Glass Bottom Bar) */}
          <section aria-label="Promo unggulan Chescoffe">
            <PromoBannerCarousel variant="hero" showTrustStrip />
          </section>

          {/* 3A. Conditional Live Order Tracking Pill */}
          {activeLiveOrder && (
            <section aria-label="Pesanan aktif">
              <Link
                href={`/track/${encodeURIComponent(activeLiveOrder.orderCode)}`}
                data-testid="live-order-pill"
                className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[#003D29] text-white shadow-[0_10px_26px_rgba(0,61,41,0.18)] hover:bg-[#002B1D] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400" />
                  </span>
                  <p className="text-xs sm:text-sm font-medium truncate">
                    Pesanan{' '}
                    <span className="font-mono tabular-nums font-bold text-[#E6F2EE]">
                      #{activeLiveOrder.orderCode}
                    </span>{' '}
                    sedang {formatLiveOrderStatusLabel(activeLiveOrder.status)}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#E6F2EE] shrink-0">
                  <span>Lacak</span>
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
                </span>
              </Link>
            </section>
          )}

          {/* 3B. Two Compact Order Mode Cards */}
          <section
            aria-label="Pilih cara pemesanan"
            className="grid grid-cols-2 gap-3 sm:gap-4"
            data-testid="quick-order-modes"
          >
            <motion.button
              type="button"
              whileTap={{ scale: 0.96, transition: BUTTON_TAP_SPRING }}
              onClick={() => handleChooseOrderMode('delivery')}
              className="group text-left bg-white border border-black/5 rounded-2xl p-4 sm:p-5 shadow-[0_4px_20px_rgba(0,61,41,0.05)] hover:border-[#003D29]/40 hover:shadow-[0_10px_28px_rgba(0,61,41,0.09)] transition-all flex items-start sm:items-center justify-between gap-3 cursor-pointer"
            >
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 min-w-0">
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#E6F2EE] text-[#003D29] group-hover:bg-[#003D29] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                  <Bike className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm sm:text-base font-semibold tracking-[-0.02em] text-[#0A1410] truncate">
                    Antar ke Alamat
                  </p>
                  <p className="mt-0.5 text-[11px] sm:text-xs text-[#4B5563] line-clamp-1">
                    Gratis ongkir 0–4 km
                  </p>
                </div>
              </div>
              <ChevronRight
                className="w-4 h-4 text-[#9CA3AF] group-hover:text-[#003D29] shrink-0 hidden sm:block transition-colors"
                strokeWidth={1.75}
              />
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.96, transition: BUTTON_TAP_SPRING }}
              onClick={() => handleChooseOrderMode('pickup')}
              className="group text-left bg-white border border-black/5 rounded-2xl p-4 sm:p-5 shadow-[0_4px_20px_rgba(0,61,41,0.05)] hover:border-[#003D29]/40 hover:shadow-[0_10px_28px_rgba(0,61,41,0.09)] transition-all flex items-start sm:items-center justify-between gap-3 cursor-pointer"
            >
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 min-w-0">
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#E6F2EE] text-[#003D29] group-hover:bg-[#003D29] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm sm:text-base font-semibold tracking-[-0.02em] text-[#0A1410] truncate">
                    Ambil di Gerbang
                  </p>
                  <p className="mt-0.5 text-[11px] sm:text-xs text-[#4B5563] line-clamp-1">
                    Gratis ongkir &amp; tanpa antre
                  </p>
                </div>
              </div>
              <ChevronRight
                className="w-4 h-4 text-[#9CA3AF] group-hover:text-[#003D29] shrink-0 hidden sm:block transition-colors"
                strokeWidth={1.75}
              />
            </motion.button>
          </section>

          {/* 4A. Conditional "Pesan Lagi Favoritmu" Shelf */}
          {favoriteReorderProducts.length > 0 && (
            <section
              aria-label="Pesan lagi favoritmu"
              className="space-y-3"
              data-testid="reorder-favorites-shelf"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <RotateCcw
                    className="w-4 h-4 text-[#003D29]"
                    strokeWidth={1.75}
                  />
                  <h2 className="text-base sm:text-lg font-semibold tracking-[-0.02em] text-[#0A1410]">
                    Pesan Lagi Favoritmu
                  </h2>
                </div>
                <Link
                  href="/orders"
                  className="text-xs font-semibold text-[#003D29] hover:text-[#002B1D] transition-colors"
                >
                  Riwayat →
                </Link>
              </div>

              <div className="flex gap-3 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0">
                {favoriteReorderProducts.map((product) => {
                  const price = getLowestAvailableVariantPrice(product);
                  const cover = optimizeCloudinaryUrl(
                    product.images?.[0] || product.image_url
                  );
                  const added = reorderedId === product.id;
                  return (
                    <div
                      key={product.id}
                      className="min-w-[230px] sm:min-w-[250px] bg-white border border-black/5 rounded-2xl p-3 shadow-[0_4px_20px_rgba(0,61,41,0.05)] flex items-center gap-3 shrink-0"
                    >
                      <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-[#E6F2EE] shrink-0">
                        {cover ? (
                          <Image
                            src={cover}
                            alt={product.name}
                            fill
                            loading="lazy"
                            sizes="56px"
                            referrerPolicy="no-referrer"
                            className="object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#003D29]">
                            <Coffee className="w-5 h-5" strokeWidth={1.5} />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-xs sm:text-sm font-semibold text-[#0A1410] truncate">
                          {product.name}
                        </p>
                        <p className="mt-0.5 font-mono tabular-nums text-xs font-semibold text-[#003D29]">
                          {formatRupiah(price)}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={!storeSettings.is_open || !product.is_available}
                        onClick={() => handleQuickReorder(product)}
                        aria-label={`Pesan lagi ${product.name}`}
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-40 ${
                          added
                            ? 'bg-[#003D29] text-white'
                            : 'bg-[#E6F2EE] text-[#003D29] hover:bg-[#003D29] hover:text-white'
                        }`}
                      >
                        {added ? (
                          <Check className="w-4 h-4" strokeWidth={2.25} />
                        ) : (
                          <Plus className="w-4 h-4" strokeWidth={2} />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 4B. "Paling Laris" Shelf (Instant Add +, Solid White Cards, Zero Backdrop Blur) */}
          <section
            aria-label="Menu paling laris"
            className="space-y-4"
            data-testid="best-sellers-shelf"
          >
            <div className="flex items-end justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#003D29] whitespace-nowrap">
                    Favorit Sukamulya
                  </p>
                  <CatalogRatingBadge />
                </div>
                <h2 className="mt-1 text-xl sm:text-2xl font-semibold tracking-[-0.025em] text-[#0A1410]">
                  Paling Laris
                </h2>
              </div>

              <Link
                href="/menu"
                className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#003D29] hover:text-[#002B1D] transition-colors whitespace-nowrap"
              >
                <span>Lihat Semua</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </Link>
            </div>

            {isLoading && bestSellerProducts.length === 0 ? (
              <MenuGridSkeleton count={4} />
            ) : (
              <motion.div
                variants={STAGGER_CONTAINER_VARIANTS}
                initial="hidden"
                animate="visible"
                className="flex gap-3.5 overflow-x-auto snap-x snap-mandatory pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:gap-5"
              >
                {bestSellerProducts.map((product) => (
                  <motion.div
                    key={product.id}
                    variants={STAGGER_ITEM_VARIANTS}
                    className="w-[185px] min-w-[185px] snap-start sm:w-auto sm:min-w-0"
                  >
                    <ProductCard
                      product={product}
                      onSelect={setSelectedProduct}
                      onQuickAdd={handleInstantAddProduct}
                      badgeText="Terlaris"
                      compact
                      isStoreClosed={!storeSettings.is_open}
                    />
                  </motion.div>
                ))}
              </motion.div>
            )}
          </section>

          {/* 5. Editorial "Upsell 1 Liter" Deep Forest Banner Card */}
          <section aria-label="Paket hemat 1 liter" data-testid="upsell-1liter-card">
            <div className="relative overflow-hidden rounded-3xl bg-[#003D29] text-white border border-black/10 shadow-[0_14px_34px_rgba(0,61,41,0.18)]">
              <div className="grid grid-cols-1 md:grid-cols-12 items-center">
                <div className="md:col-span-8 p-6 sm:p-8 lg:p-10 space-y-4 relative z-10">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/12 border border-white/20 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#E6F2EE]">
                    <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Best Value · Stok Kulkas</span>
                  </span>

                  <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em] leading-[1.15] text-white [text-wrap:balance]">
                    Ngapain beli satuan? Paket 1 Liter = 5 Gelas, Lebih Hemat!
                  </h2>

                  <p className="text-xs sm:text-sm text-white/80 leading-relaxed max-w-xl">
                    Botol segel higienis tahan hingga 3 hari di kulkas — cocok untuk kerja dari rumah, kumpul keluarga, atau stok ngopi harian dengan harga jauh lebih irit.
                  </p>

                  <div className="pt-1">
                    <Link
                      href="/menu?size=1liter"
                      className="h-11 px-5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/30 text-white text-xs sm:text-sm font-semibold transition-all inline-flex items-center gap-2 whitespace-nowrap shadow-xs"
                    >
                      <span>Lihat Paket 1 Liter</span>
                      <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                    </Link>
                  </div>
                </div>

                <div className="hidden md:block md:col-span-4 relative h-full min-h-[240px]">
                  <Image
                    src="/images/literan-signature-bottle.jpg"
                    alt="Botol kopi 1 Liter Chescoffe"
                    fill
                    loading="lazy"
                    sizes="360px"
                    referrerPolicy="no-referrer"
                    className="object-cover"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-r from-[#003D29] via-[#003D29]/30 to-transparent"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* 6. Digital 10-Stamp Loyalty Card */}
          <section id="loyalty-card" aria-label="Kartu Stempel Member">
            <LoyaltyCard />
          </section>
        </div>

        {/* 7. Social Proof: Customer Reviews Showcase */}
        <ReviewsShowcase />
      </main>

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
