'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import {
  ArrowRight,
  Bike,
  Check,
  ChevronRight,
  Clock,
  CloudRain,
  Coffee,
  Minus,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
} from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useUI } from '@/context/UIContext';
import { useStoreCatalog } from '@/hooks/useStoreCatalog';
import { useStoreStatus } from '@/hooks/useStoreStatus';
import { getFeaturedProducts } from '@/lib/catalog-utils';
import { formatRupiah } from '@/lib/cart-utils';
import { saveFulfillmentPreference, type FulfillmentMode } from '@/lib/eta';
import { optimizeCloudinaryUrl } from '@/lib/imageToWebp';
import {
  PAID_ADDONS_MAP,
  normalizeIceLevel,
  normalizeSugarLevel,
} from '@/lib/addons';
import {
  isActiveOrderStatus,
  loadLastReorderItems,
  loadOrderHistoryFromStorage,
  type LastReorderItemSnapshot,
  type LocalOrderHistoryEntry,
} from '@/lib/order-history';
import {
  calculateDiscountPercent,
  getDefaultVariantForProduct,
  getLowestAvailableVariantPrice,
  normalizePublicVariants,
} from '@/lib/product-variants';
import {
  REDUCED_STAGGER_CONTAINER_VARIANTS,
  REDUCED_STAGGER_ITEM_VARIANTS,
  RESPONSIVE_SPRING,
  STAGGER_CONTAINER_VARIANTS,
  STAGGER_ITEM_VARIANTS,
} from '@/lib/motion';
import { BuyerAppShell } from '@/components/BuyerAppShell';
import { PromoBannerCarousel } from '@/components/PromoBannerCarousel';
import { ProductCustomizeSheet } from '@/components/ProductCustomizeSheet';
import { ReviewsShowcase } from '@/components/ReviewsShowcase';
import { LoyaltyCard } from '@/components/LoyaltyCard';
import { CatalogRatingBadge } from '@/components/CatalogRatingBadge';
import { Footer } from '@/components/Footer';
import type { Product } from '@/types';

function formatLiveOrderStatusLabel(status: string): string {
  switch (status.toUpperCase()) {
    case 'BELUM_BAYAR':
    case 'MENUNGGU':
    case 'MENUNGGU_PEMBAYARAN':
      return 'menunggu pembayaran';
    case 'PENDING_COD':
      return 'menunggu konfirmasi WA';
    case 'CONFIRMED_COD':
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

const SIZE_FILTER_PILLS = [
  { label: 'Semua', href: '/menu' },
  { label: 'Cup', href: '/menu?size=cup' },
  { label: '250ml', href: '/menu?size=250ml' },
  { label: '1 Liter', href: '/menu?size=1liter' },
] as const;

export function LandingClient() {
  const router = useRouter();
  const prefersReducedMotion = useSafeReducedMotion();
  const { products, storeSettings, isLoading } = useStoreCatalog();
  const { storeMode } = useStoreStatus();
  const { items: cartItems, isHydrated: cartHydrated, addItem, updateQuantity } =
    useCart();
  const { showToast } = useUI();

  const [homeSearch, setHomeSearch] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [orderHistory, setOrderHistory] = useState<LocalOrderHistoryEntry[]>(
    []
  );
  const [lastReorderItems, setLastReorderItems] = useState<
    LastReorderItemSnapshot[]
  >([]);
  const [addedFeedbackId, setAddedFeedbackId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const syncHistory = () => {
      setOrderHistory(loadOrderHistoryFromStorage());
      setLastReorderItems(loadLastReorderItems());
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
    () =>
      orderHistory.find((entry) => isActiveOrderStatus(entry.status)) ?? null,
    [orderHistory]
  );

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
    () => getFeaturedProducts(products, 5),
    [products]
  );

  const isPickupOnly = storeMode === 'PICKUP_ONLY';

  const handleChooseOrderMode = useCallback(
    (mode: FulfillmentMode) => {
      if (isPickupOnly && mode === 'delivery') {
        showToast(
          'Hujan deras / kurir penuh — khusus Ambil Sendiri dulu ya',
          'info'
        );
        saveFulfillmentPreference('pickup');
        router.push('/menu');
        return;
      }
      saveFulfillmentPreference(mode);
      router.push('/menu');
    },
    [isPickupOnly, router, showToast]
  );

  const handleHomeSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = homeSearch.trim();
    router.push(q ? `/menu?q=${encodeURIComponent(q)}` : '/menu');
  };

  const handleInstantAddProduct = useCallback(
    (product: Product) => {
      if (!product.is_available) {
        showToast('Stok menu ini sedang habis', 'info');
        return;
      }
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
      setAddedFeedbackId(product.id);
      showToast(
        storeSettings.is_open
          ? `${product.name} ditambahkan ke keranjang`
          : `${product.name} disimpan ke keranjang (kedai sedang tutup)`,
        'success'
      );
      window.setTimeout(() => {
        setAddedFeedbackId((curr) => (curr === product.id ? null : curr));
      }, 1100);
    },
    [addItem, showToast, storeSettings.is_open]
  );

  const handleOneTapReorder = useCallback(() => {
    if (lastReorderItems.length === 0) return;
    let addedCount = 0;

    for (const snap of lastReorderItems) {
      const liveProduct = products.find((p) => p.id === snap.product_id);
      if (liveProduct && !liveProduct.is_available) continue;

      const productForCart: Product = liveProduct ?? {
        id: snap.product_id,
        name: snap.product_name,
        slug: snap.product_id,
        description: '',
        category: snap.category,
        base_price: snap.base_price,
        image_url: snap.product_image,
        is_available: true,
        is_featured: false,
        sort_order: 0,
        allowed_temperatures: ['Ice', 'Hot'],
        allowed_sugar_levels: ['Normal Sugar', 'Less Sugar', 'No Sugar'],
        addons: [],
      };

      const variants = normalizePublicVariants(productForCart.variants, {
        category: productForCart.category,
        basePrice: productForCart.base_price,
        stock: productForCart.stock ?? 20,
        isAvailable: productForCart.is_available,
      });
      const matchedVariant =
        variants.find((v) => v.id === (snap.variant_id ?? 'cup')) ??
        getDefaultVariantForProduct(productForCart);

      const resolvedAddons = snap.selected_addon_ids
        .map((id) => PAID_ADDONS_MAP.get(id))
        .filter((a): a is NonNullable<typeof a> => Boolean(a));

      addItem({
        product: productForCart,
        variant: matchedVariant,
        variantId: matchedVariant.id,
        temperature: snap.temperature,
        sugarLevel: normalizeSugarLevel(snap.sugar_level),
        iceLevel: normalizeIceLevel(
          snap.ice_level,
          matchedVariant.id,
          snap.temperature
        ),
        selectedAddons: resolvedAddons,
        note: snap.note,
        quantity: snap.quantity,
      });
      addedCount += snap.quantity;
    }

    if (addedCount === 0) {
      showToast('Stok menu pada pesanan terakhirmu sedang habis.', 'info');
      return;
    }

    showToast('Pesanan terakhirmu ditambahkan ke keranjang', 'success');
    router.push('/checkout');
  }, [addItem, lastReorderItems, products, router, showToast]);

  return (
    <BuyerAppShell
      mode="home"
      isOpen={storeSettings.is_open}
      openHour={storeSettings.open_hour}
      closeHour={storeSettings.close_hour}
    >
      {/* 1. Apple Liquid Glass Search Bar Pill */}
      <form
        onSubmit={handleHomeSearchSubmit}
        role="search"
        aria-label="Cari menu Chescoffe"
        className="relative"
      >
        <Search
          className="w-4 h-4 text-[#003D29]/70 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
          strokeWidth={2}
        />
        <input
          type="search"
          value={homeSearch}
          onChange={(e) => setHomeSearch(e.target.value)}
          placeholder="Cari kopi susu, matcha, atau 1 liter..."
          aria-label="Cari minuman favoritmu"
          data-testid="home-glass-search"
          className="w-full h-12 pl-11 pr-20 rounded-full glass-light text-sm text-[#0A1410] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#003D29]/25 transition-all"
        />
        <button
          type="submit"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 px-4 rounded-full bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] active:scale-[0.97] transition-all cursor-pointer"
        >
          Cari
        </button>
      </form>

      {/* Slim Apple Glass Store Mode Banner (Add-to-cart stays active) */}
      {storeMode === 'CLOSED' && (
        <div
          role="status"
          data-testid="home-closed-banner"
          className="glass-light rounded-2xl px-4 py-2.5 border border-[#B91C1C]/20 flex items-center gap-2.5"
        >
          <Clock className="w-4 h-4 text-[#B91C1C] shrink-0" strokeWidth={1.85} />
          <p className="text-xs font-medium text-[#0A1410] leading-snug">
            Kedai sedang tutup sementara — kamu tetap bisa pilih menu &amp; simpan ke keranjang.
          </p>
        </div>
      )}
      {storeMode === 'PICKUP_ONLY' && (
        <div
          role="status"
          data-testid="home-pickup-only-banner"
          className="glass-light rounded-2xl px-4 py-2.5 border border-amber-500/30 bg-amber-50/70 flex items-center gap-2.5"
        >
          <CloudRain className="w-4 h-4 text-amber-700 shrink-0" strokeWidth={1.85} />
          <p className="text-xs font-medium text-amber-950 leading-snug">
            Hujan deras / kurir penuh — khusus Ambil Sendiri dulu ya
          </p>
        </div>
      )}

      {/* 2. Hero Carousel "Luxury Hard-Selling" */}
      <section aria-label="Promo unggulan Chescoffe">
        <PromoBannerCarousel variant="hero" showTrustStrip={false} />
      </section>

      {/* 3A. Conditional Live Order Tracking Pill */}
      {activeLiveOrder && (
        <section aria-label="Pesanan aktif">
          <Link
            href={`/track/${encodeURIComponent(activeLiveOrder.orderCode)}`}
            data-testid="live-order-pill"
            className="flex items-center justify-between gap-3 px-4 py-3 rounded-full glass-forest text-white active:scale-[0.98] transition-transform"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400" />
              </span>
              <p className="text-xs font-medium truncate">
                <span className="font-mono tabular-nums font-bold text-[#E6F2EE]">
                  #{activeLiveOrder.orderCode}
                </span>{' '}
                · {formatLiveOrderStatusLabel(activeLiveOrder.status)}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#E6F2EE] shrink-0">
              <span>Lacak</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
            </span>
          </Link>
        </section>
      )}

      {/* 3B. Two Quick Order Mode Cards */}
      <section
        aria-label="Pilih cara pemesanan"
        className="grid grid-cols-2 gap-3"
        data-testid="quick-order-modes"
      >
        <motion.button
          type="button"
          whileTap={
            isPickupOnly || prefersReducedMotion
              ? undefined
              : { scale: 0.97, transition: RESPONSIVE_SPRING }
          }
          disabled={isPickupOnly}
          onClick={() => handleChooseOrderMode('delivery')}
          data-testid="quick-mode-delivery"
          className={`group text-left glass-card-list rounded-[24px] p-4 transition-all flex items-center justify-between gap-3 ${
            isPickupOnly
              ? 'opacity-55 cursor-not-allowed bg-white/60'
              : 'hover:border-[#003D29]/35 cursor-pointer'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-[#E6F2EE] text-[#003D29] group-hover:bg-[#003D29] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
              {isPickupOnly ? (
                <CloudRain className="w-4 h-4 text-amber-700" strokeWidth={1.75} />
              ) : (
                <Bike className="w-4 h-4" strokeWidth={1.75} />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[13px] tracking-tight font-bold leading-tight text-[#0A1410] truncate">
                Antar
              </p>
              <p className="text-xs font-medium tracking-wide text-neutral-500 truncate">
                {isPickupOnly ? 'Khusus Pick-Up' : 'Gratis 0–4 km'}
              </p>
            </div>
          </div>
          <ChevronRight
            className="w-4 h-4 text-[#9CA3AF] group-hover:text-[#003D29] shrink-0"
            strokeWidth={2}
          />
        </motion.button>

        <motion.button
          type="button"
          whileTap={
            prefersReducedMotion
              ? undefined
              : { scale: 0.97, transition: RESPONSIVE_SPRING }
          }
          onClick={() => handleChooseOrderMode('pickup')}
          className="group text-left glass-card-list rounded-[24px] p-4 hover:border-[#003D29]/35 transition-all flex items-center justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-[#E6F2EE] text-[#003D29] group-hover:bg-[#003D29] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-bold tracking-[-0.015em] text-[#0A1410] truncate">
                Pick-Up
              </p>
              <p className="text-[11px] text-[#4B5563] truncate">
                Gerbang Cluster
              </p>
            </div>
          </div>
          <ChevronRight
            className="w-4 h-4 text-[#9CA3AF] group-hover:text-[#003D29] shrink-0"
            strokeWidth={1.85}
          />
        </motion.button>
      </section>

      {/* 4. Signature Ombe Coffee iOS Horizontal "Paling Laris" Shelf (Floating Cup + Glass Forest) */}
      <section
        aria-label="Menu paling laris"
        className="space-y-2"
        data-testid="best-sellers-shelf"
      >
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#003D29]">
                Favorit Sukamulya
              </p>
              <CatalogRatingBadge />
            </div>
            <h2 className="mt-0.5 text-[20px] font-bold tracking-[-0.025em] text-[#0A1410]">
              Paling Laris
            </h2>
          </div>

          <Link
            href="/menu"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#003D29] hover:text-[#002B1D] transition-colors whitespace-nowrap"
          >
            <span>Lihat Semua</span>
            <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
          </Link>
        </div>

        {isLoading && bestSellerProducts.length === 0 ? (
          <div className="flex gap-4 overflow-x-auto no-scrollbar pt-12 pb-2 -mx-5 px-5">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="w-[184px] h-[220px] shrink-0 rounded-[24px] chescoffe-shimmer"
              />
            ))}
          </div>
        ) : (
          <motion.div
            variants={
              prefersReducedMotion
                ? REDUCED_STAGGER_CONTAINER_VARIANTS
                : STAGGER_CONTAINER_VARIANTS
            }
            initial="hidden"
            animate="visible"
            className="flex gap-4 overflow-x-auto no-scrollbar snap-x snap-mandatory pt-12 pb-2 -mx-5 px-5"
          >
            {bestSellerProducts.map((product) => {
              const defaultVariant = getDefaultVariantForProduct(product);
              const lowestPrice = getLowestAvailableVariantPrice(product);
              const comparePrice = defaultVariant.compareAtPrice;
              const discountPct = calculateDiscountPercent(
                defaultVariant.price,
                comparePrice
              );
              const cover = optimizeCloudinaryUrl(
                product.images?.[0] || product.image_url
              );
              const isUnavailable = !product.is_available;
              const matchingCartItem = cartHydrated
                ? (cartItems.find(
                    (c) =>
                      c.product_id === product.id &&
                      c.variant_id === defaultVariant.id &&
                      c.selected_addons.length === 0 &&
                      !c.note
                  ) ??
                  cartItems.find((c) => c.product_id === product.id) ??
                  null)
                : null;
              const inCartQty = matchingCartItem?.quantity ?? 0;

              return (
                <motion.article
                  key={product.id}
                  variants={
                    prefersReducedMotion
                      ? REDUCED_STAGGER_ITEM_VARIANTS
                      : STAGGER_ITEM_VARIANTS
                  }
                  data-testid={`ombe-bestseller-card-${product.id}`}
                  className="relative w-[192px] shrink-0 snap-start rounded-[24px] glass-forest p-4 pt-16 text-white flex flex-col justify-between"
                >
                  {/* Floating WebP Drink Cup popping out above top edge */}
                  <button
                    type="button"
                    onClick={() => setSelectedProduct(product)}
                    aria-label={`Lihat detail ${product.name}`}
                    className="absolute -top-10 left-1/2 -translate-x-1/2 w-[96px] h-[96px] rounded-full overflow-hidden ring-4 ring-white/25 bg-[#002B1D] drop-shadow-[0_14px_18px_rgba(0,0,0,0.34)] active:scale-95 transition-transform cursor-pointer"
                  >
                    {cover && !failedImages[product.id] ? (
                      <Image
                        src={cover}
                        alt={product.name}
                        fill
                        sizes="96px"
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({
                            ...prev,
                            [product.id]: true,
                          }))
                        }
                        className="object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#E6F2EE]/70">
                        <Coffee className="w-8 h-8" strokeWidth={1.75} />
                      </div>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedProduct(product)}
                    className="text-left space-y-1 cursor-pointer"
                  >
                    <p className="text-[10px] font-medium uppercase tracking-wide text-[#E6F2EE]/75 truncate">
                      {product.category}
                    </p>
                    <h3 className="text-[15px] tracking-tight font-bold leading-tight text-white line-clamp-2 min-h-[2.4rem]">
                      {product.name}
                    </h3>
                  </button>

                  <div className="mt-4 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      {discountPct ? (
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span className="px-2 py-0.5 rounded-full bg-white/15 border border-white/20 font-mono tabular-nums text-[9px] font-semibold text-[#E6F2EE]">
                            Hemat {discountPct}%
                          </span>
                        </div>
                      ) : null}
                      {discountPct && comparePrice ? (
                        <p className="font-mono tabular-nums text-[11px] text-white/55 line-through leading-none mb-0.5">
                          {formatRupiah(comparePrice)}
                        </p>
                      ) : null}
                      <p className="font-mono tabular-nums text-[15px] font-bold text-white leading-tight">
                        {formatRupiah(lowestPrice)}
                      </p>
                    </div>

                    <motion.div
                      layout={!prefersReducedMotion}
                      transition={RESPONSIVE_SPRING}
                      className="shrink-0"
                    >
                      {inCartQty > 0 && matchingCartItem ? (
                        <motion.div
                          layout={!prefersReducedMotion}
                          transition={RESPONSIVE_SPRING}
                          data-testid={`quick-stepper-${product.id}`}
                          className="h-9 px-1 rounded-full bg-white text-[#003D29] inline-flex items-center gap-0.5 shadow-sm"
                        >
                          <motion.button
                            type="button"
                            whileTap={
                              prefersReducedMotion ? undefined : { scale: 0.9 }
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              updateQuantity(
                                matchingCartItem.cart_item_id,
                                matchingCartItem.quantity - 1
                              );
                            }}
                            aria-label={`Kurangi ${product.name}`}
                            className="w-7 h-7 rounded-full hover:bg-[#E6F2EE] flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" strokeWidth={2} />
                          </motion.button>
                          <span className="min-w-[16px] text-center font-mono tabular-nums text-xs font-bold">
                            {inCartQty}
                          </span>
                          <motion.button
                            type="button"
                            whileTap={
                              prefersReducedMotion ? undefined : { scale: 0.9 }
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              updateQuantity(
                                matchingCartItem.cart_item_id,
                                matchingCartItem.quantity + 1
                              );
                            }}
                            aria-label={`Tambah ${product.name}`}
                            className="w-7 h-7 rounded-full hover:bg-[#E6F2EE] flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                          </motion.button>
                        </motion.div>
                      ) : (
                        <motion.button
                          layout={!prefersReducedMotion}
                          type="button"
                          disabled={isUnavailable}
                          whileTap={
                            prefersReducedMotion ? undefined : { scale: 0.94 }
                          }
                          transition={RESPONSIVE_SPRING}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleInstantAddProduct(product);
                          }}
                          data-testid={`quick-add-${product.id}`}
                          aria-label={`Tambah cepat ${product.name}`}
                          className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-40 bg-white/20 hover:bg-white/30 border border-white/30 text-white"
                        >
                          <Plus className="w-4 h-4" strokeWidth={2} />
                        </motion.button>
                      )}
                    </motion.div>
                  </div>
                </motion.article>
              );
            })}
          </motion.div>
        )}
      </section>

      {/* 5. Quick Variant Filter Pills */}
      <section aria-label="Filter cepat ukuran" className="space-y-2.5">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-5 px-5 py-0.5">
          {SIZE_FILTER_PILLS.map((pill, idx) => (
            <Link
              key={pill.label}
              href={pill.href}
              className={`h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap inline-flex items-center justify-center active:scale-[0.97] transition-all ${
                idx === 0
                  ? 'bg-[#003D29] text-white shadow-[0_6px_16px_rgba(0,61,41,0.22)]'
                  : 'glass-light text-[#0A1410] hover:border-[#003D29]/35'
              }`}
            >
              {pill.label}
            </Link>
          ))}
        </div>
      </section>

      {/* 6. Conditional 1-Tap "Pesan Lagi" + Favorite Reorder Shelf */}
      {(lastReorderItems.length > 0 || favoriteReorderProducts.length > 0) && (
        <section
          aria-label="Pesan lagi favoritmu"
          className="space-y-3"
          data-testid="reorder-favorites-shelf"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <RotateCcw
                className="w-4 h-4 text-[#003D29]"
                strokeWidth={1.85}
              />
              <h2 className="text-[17px] font-bold tracking-[-0.02em] text-[#0A1410]">
                Pesan Lagi Favoritmu
              </h2>
            </div>
            <Link
              href="/orders"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#003D29] hover:text-[#002B1D]"
            >
              <span>Riwayat</span>
              <ChevronRight className="w-3.5 h-3.5" strokeWidth={2} />
            </Link>
          </div>

          {lastReorderItems.length > 0 && (
            <div
              data-testid="one-tap-reorder-banner"
              className="glass-card-list rounded-[22px] p-3.5 flex items-center justify-between gap-3 border border-[#003D29]/20"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#003D29]">
                  Pesan Lagi 1-Klik
                </p>
                <p className="text-xs font-semibold text-[#0A1410] truncate mt-0.5">
                  {lastReorderItems
                    .slice(0, 2)
                    .map((i) => `${i.quantity}x ${i.product_name}`)
                    .join(', ')}
                  {lastReorderItems.length > 2
                    ? ` +${lastReorderItems.length - 2} lainnya`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={handleOneTapReorder}
                data-testid="btn-one-tap-reorder"
                className="h-9 px-4 rounded-full bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] active:scale-[0.97] transition-all inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Pesan Lagi</span>
              </button>
            </div>
          )}

          {favoriteReorderProducts.length > 0 && (
            <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-5 px-5">
              {favoriteReorderProducts.map((product) => {
                const price = getLowestAvailableVariantPrice(product);
                const cover = optimizeCloudinaryUrl(
                  product.images?.[0] || product.image_url
                );
                const added = addedFeedbackId === product.id;
                return (
                  <div
                    key={product.id}
                    className="min-w-[228px] glass-card-list rounded-[22px] p-3 flex items-center gap-3 shrink-0"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedProduct(product)}
                      className="relative w-12 h-12 rounded-2xl overflow-hidden bg-[#E6F2EE] shrink-0 cursor-pointer"
                    >
                      {cover ? (
                        <Image
                          src={cover}
                          alt={product.name}
                          fill
                          loading="lazy"
                          sizes="48px"
                          referrerPolicy="no-referrer"
                          className="object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#003D29]">
                          <Coffee className="w-5 h-5" strokeWidth={1.5} />
                        </div>
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#0A1410] truncate">
                        {product.name}
                      </p>
                      <p className="mt-0.5 font-mono tabular-nums text-xs font-semibold text-[#003D29]">
                        {formatRupiah(price)}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={!product.is_available}
                      onClick={() => handleInstantAddProduct(product)}
                      aria-label={`Pesan lagi ${product.name}`}
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 active:scale-[0.95] transition-all cursor-pointer disabled:opacity-40 ${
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
          )}
        </section>
      )}

      {/* 7. Glass-Forest Upsell 1 Liter Card */}
      <section aria-label="Paket hemat 1 liter" data-testid="upsell-1liter-card">
        <div className="relative overflow-hidden rounded-[26px] glass-forest text-white p-6 space-y-3.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[10px] font-bold uppercase tracking-[0.08em] text-[#E6F2EE]">
            <span>Best Value · Stok Kulkas</span>
          </span>

          <h2 className="text-[20px] sm:text-2xl font-bold tracking-[-0.025em] leading-snug text-white [text-wrap:balance]">
            Paket 1 Liter = 5 Gelas, Lebih Hemat!
          </h2>

          <p className="text-[13px] text-white/80 leading-relaxed">
            Botol segel higienis tahan hingga 3 hari di kulkas — cocok untuk
            kerja dari rumah atau stok ngopi harian bareng keluarga.
          </p>

          <div className="pt-1">
            <Link
              href="/menu?size=1liter"
              className="h-11 px-5 rounded-full bg-white text-[#003D29] hover:bg-[#E6F2EE] active:scale-[0.97] text-xs font-bold transition-all inline-flex items-center gap-2 whitespace-nowrap shadow-xs"
            >
              <span>Lihat Paket 1 Liter</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
            </Link>
          </div>
        </div>
      </section>

      {/* 8. Digital 10-Stamp Loyalty Card */}
      <section id="loyalty-card" aria-label="Kartu Stempel Member">
        <LoyaltyCard compact />
      </section>

      {/* 9. Social Proof: Customer Reviews Showcase */}
      <div className="-mx-5">
        <ReviewsShowcase compact />
      </div>

      {/* Compact Footer */}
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
