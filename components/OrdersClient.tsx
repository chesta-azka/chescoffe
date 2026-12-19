'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  AnimatePresence,
  LayoutGroup,
  motion,
} from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import {
  ArrowRight,
  Clock,
  Coffee,
  PackageSearch,
  ReceiptText,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { useUI } from '@/context/UIContext';
import { useStoreCatalog } from '@/hooks/useStoreCatalog';
import { formatRupiah } from '@/lib/cart-utils';
import { formatOrderTimestamp } from '@/lib/admin-utils';
import {
  PAID_ADDONS_MAP,
  normalizeIceLevel,
  normalizeSugarLevel,
} from '@/lib/addons';
import {
  getDefaultVariantForProduct,
  normalizePublicVariants,
} from '@/lib/product-variants';
import { getTrackingStepIndex, TRACKING_STEPS } from '@/lib/tracking';
import {
  isActiveOrderStatus,
  isCompletedOrderStatus,
  loadLastReorderItems,
  loadOrderHistoryFromStorage,
  mergeOrderHistories,
  removeOrderHistoryEntry,
  updateOrderHistoryStatus,
  type LastReorderItemSnapshot,
  type LocalOrderHistoryEntry,
} from '@/lib/order-history';
import { isOrderQrisPaymentPending } from '@/lib/qris-payment-state';
import {
  POP_LAYOUT_EXIT,
  REDUCED_EXIT,
  REDUCED_STAGGER_CONTAINER_VARIANTS,
  REDUCED_STAGGER_ITEM_VARIANTS,
  RESPONSIVE_SPRING,
  STAGGER_CONTAINER_VARIANTS,
  STAGGER_ITEM_VARIANTS,
} from '@/lib/motion';
import { BuyerAppShell } from '@/components/BuyerAppShell';
import { MotionLink } from '@/components/ui/MotionButton';
import { SkeletonBlock } from '@/components/ui/SkeletonShimmer';
import type { Product } from '@/types';

function getOrderStatusBadge(order: {
  status: string;
  paymentMethod?: string;
  paymentStatus?: string;
}): {
  label: string;
  className: string;
} {
  const status = order.status;
  if (
    isOrderQrisPaymentPending({
      status,
      payment_method: order.paymentMethod,
      payment_status: order.paymentStatus,
    })
  ) {
    return {
      label: 'Belum Bayar',
      className: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
    };
  }
  if (status === 'PENDING_COD') {
    return {
      label: 'Konfirmasi WA COD',
      className: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
    };
  }
  if (status === 'CONFIRMED_COD') {
    return {
      label: 'COD Dikonfirmasi',
      className: 'bg-[#E6F2EE] text-[#003D29] border-[#003D29]/25',
    };
  }
  if (
    status === 'DIBATALKAN' ||
    status === 'CANCELLED' ||
    status === 'cancelled'
  ) {
    return {
      label: 'Dibatalkan',
      className: 'bg-[#FEF2F2] text-[#B91C1C] border-[#B91C1C]/20',
    };
  }
  if (status === 'EXPIRED') {
    return {
      label: 'Kedaluwarsa',
      className: 'bg-[#FEF2F2] text-[#B91C1C] border-[#B91C1C]/20',
    };
  }
  if (status === 'PERLU_CEK_ADMIN') {
    return {
      label: 'Perlu Verifikasi',
      className: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
    };
  }
  if (status === 'STOK_HABIS_REFUND') {
    return {
      label: 'Stok Habis · Refund',
      className: 'bg-[#FEF2F2] text-[#B91C1C] border-[#B91C1C]/20',
    };
  }
  if (status === 'SIAP_DIAMBIL') {
    return {
      label: 'Siap Diambil',
      className: 'bg-[#E6F2EE] text-[#003D29] border-[#003D29]/25',
    };
  }
  const idx = getTrackingStepIndex(status);
  const step = TRACKING_STEPS[idx] ?? TRACKING_STEPS[0];
  if (step.key === 'SELESAI') {
    return {
      label: 'Selesai',
      className: 'bg-[#E6F2EE] text-[#003D29] border-[#003D29]/25',
    };
  }
  if (step.key === 'KURIR_JALAN') {
    return {
      label: 'Kurir di Jalan',
      className: 'bg-[#003D29] text-white border-[#003D29]',
    };
  }
  return {
    label: step.title,
    className: 'bg-[#F5F7F6] text-[#0A1410] border-black/8',
  };
}

export function OrdersClient() {
  const router = useRouter();
  const prefersReducedMotion = useSafeReducedMotion();
  const { user, authReady, getIdToken } = useAuth();
  const { addItem } = useCart();
  const { products } = useStoreCatalog();
  const { showToast, openTrackModal } = useUI();
  const [orders, setOrders] = useState<LocalOrderHistoryEntry[]>([]);
  const [activeTab, setActiveTab] = useState<'active' | 'history'>('active');
  const [lastReorderItems, setLastReorderItems] = useState<
    LastReorderItemSnapshot[]
  >([]);
  const [hydrated, setHydrated] = useState(false);

  // 1. Hydrate localStorage order history + merge authenticated cloud orders
  useEffect(() => {
    let cancelled = false;

    const loadAll = async () => {
      const localOrders = loadOrderHistoryFromStorage();
      const savedReorder = loadLastReorderItems();
      if (!cancelled) {
        setOrders(localOrders);
        setLastReorderItems(savedReorder);
        setHydrated(true);
      }

      if (authReady && user) {
        try {
          const token = await getIdToken();
          if (!token || cancelled) return;
          const res = await fetch('/api/orders', {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
          });
          if (!res.ok || cancelled) return;
          const payload = (await res.json()) as {
            orders?: LocalOrderHistoryEntry[];
          };
          if (Array.isArray(payload.orders) && !cancelled) {
            setOrders((prev) => mergeOrderHistories(prev, payload.orders ?? []));
          }
        } catch {
          // Keep local orders gracefully if network fails
        }
      }
    };

    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, getIdToken]);

  // 2. Live-sync active orders from public_tracking/{orderCode}
  const activeOrderCodesKey = orders
    .filter((o) => isActiveOrderStatus(o.status))
    .map((o) => o.orderCode)
    .join(',');

  useEffect(() => {
    if (!db || !activeOrderCodesKey) return;
    const activeDb = db;
    const codes = activeOrderCodesKey.split(',').filter(Boolean);

    const unsubs = codes.map((orderCode) =>
      onSnapshot(
        doc(activeDb, 'public_tracking', orderCode),
        (snap) => {
          if (!snap.exists()) return;
          const nextStatus = snap.data().status;
          if (typeof nextStatus === 'string' && nextStatus.trim()) {
            setOrders((prev) =>
              prev.map((item) =>
                item.orderCode === orderCode && item.status !== nextStatus
                  ? { ...item, status: nextStatus }
                  : item
              )
            );
            updateOrderHistoryStatus(orderCode, nextStatus);
            window.dispatchEvent(new Event('chescoffe:order-history-updated'));
          }
        },
        () => {}
      )
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [activeOrderCodesKey]);

  const handleRemoveLocalOrder = (orderCode: string) => {
    const next = removeOrderHistoryEntry(orderCode);
    setOrders(next);
    window.dispatchEvent(new Event('chescoffe:order-history-updated'));
    showToast(`Pesanan ${orderCode} dihapus dari riwayat lokal`, 'info');
  };

  const handleOneTapReorder = useCallback(() => {
    if (lastReorderItems.length === 0) {
      router.push('/menu');
      return;
    }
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
      showToast('Stok menu pesanan terakhir sedang habis.', 'info');
      router.push('/menu');
      return;
    }
    showToast('Pesanan terakhirmu dimasukkan ke keranjang', 'success');
    router.push('/checkout');
  }, [addItem, lastReorderItems, products, router, showToast]);

  const activeOrders = useMemo(
    () => orders.filter((item) => isActiveOrderStatus(item.status)),
    [orders]
  );
  const historyOrders = useMemo(
    () => orders.filter((item) => !isActiveOrderStatus(item.status)),
    [orders]
  );
  const visibleOrders = activeTab === 'active' ? activeOrders : historyOrders;

  return (
    <BuyerAppShell
      mode="subpage"
      title="Pesanan Saya"
      subtitle="Riwayat & Pelacakan"
      backHref="/"
      rightAction={
        <button
          type="button"
          onClick={openTrackModal}
          className="h-9 px-3 rounded-full bg-white/85 border border-black/8 text-[11px] font-semibold text-[#003D29] hover:bg-[#E6F2EE] active:scale-[0.97] transition-all inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <PackageSearch className="w-3.5 h-3.5" strokeWidth={2} />
          <span>Cari Kode</span>
        </button>
      }
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium tracking-wide text-neutral-500 leading-relaxed">
          Ketuk pesanan untuk langsung melacak racikan barista &amp; posisi
          kurir secara live.
        </p>
        {lastReorderItems.length > 0 ? (
          <button
            type="button"
            onClick={handleOneTapReorder}
            data-testid="orders-one-tap-reorder"
            className="h-9 px-4 rounded-full bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={2} />
            <span>Pesan Lagi</span>
          </button>
        ) : (
          <MotionLink
            href="/menu"
            className="h-9 px-4 rounded-full bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Coffee className="w-3.5 h-3.5" strokeWidth={2} />
            <span>Pesan Lagi</span>
          </MotionLink>
        )}
      </div>

      {/* Segmented Tabs: Aktif / Riwayat with shared layoutId="activePill" */}
      <LayoutGroup id="orders-segmented-tabs">
        <div
          role="tablist"
          aria-label="Filter status pesanan"
          data-testid="orders-segmented-tabs"
          className="glass-light rounded-full p-1 grid grid-cols-2 gap-1"
        >
          {(
            [
              { id: 'active', label: 'Aktif', count: activeOrders.length },
              { id: 'history', label: 'Riwayat', count: historyOrders.length },
            ] as const
          ).map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                data-testid={`orders-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`relative h-10 rounded-full text-xs font-semibold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer ${
                  isSelected
                    ? 'text-white'
                    : 'text-[#4B5563] hover:text-[#003D29]'
                }`}
              >
                {isSelected && (
                  <motion.span
                    layoutId="activePill"
                    transition={
                      prefersReducedMotion
                        ? { duration: 0.12 }
                        : RESPONSIVE_SPRING
                    }
                    className="absolute inset-0 rounded-full bg-[#003D29] shadow-[0_6px_16px_rgba(0,61,41,0.24)]"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
                <span
                  className={`relative z-10 font-mono tabular-nums text-[11px] px-2 py-0.5 rounded-full ${
                    isSelected
                      ? 'bg-white/20 text-white'
                      : 'bg-black/5 text-neutral-600'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </LayoutGroup>

      {!hydrated ? (
        <div className="space-y-3">
          <SkeletonBlock className="h-28 rounded-[24px] border border-black/5" />
          <SkeletonBlock className="h-28 rounded-[24px] border border-black/5" />
        </div>
      ) : visibleOrders.length === 0 ? (
        <section className="glass-card-list rounded-[24px] p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-[#E6F2EE] text-[#003D29] flex items-center justify-center mx-auto">
            <ReceiptText className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <h2 className="text-lg tracking-tight font-bold leading-tight text-[#0A1410]">
            {activeTab === 'active'
              ? 'Tidak ada pesanan aktif saat ini'
              : 'Belum ada riwayat pesanan selesai'}
          </h2>
          <p className="text-[13px] text-[#4B5563] max-w-sm mx-auto leading-relaxed">
            {activeTab === 'active'
              ? 'Pesanan yang sedang diracik atau sedang diantar kurir akan tampil otomatis di sini.'
              : 'Pesanan yang sudah selesai atau dibatalkan akan tersimpan rapi di tab Riwayat.'}
          </p>
          <MotionLink
            href="/menu"
            className="inline-flex items-center justify-center gap-2 h-11 px-6 rounded-full bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors shadow-[0_10px_24px_rgba(0,61,41,0.22)]"
          >
            <span>Jelajahi Menu Chescoffe</span>
            <ArrowRight className="w-4 h-4" strokeWidth={2} />
          </MotionLink>
        </section>
      ) : (
        <motion.div
          key={activeTab}
          variants={
            prefersReducedMotion
              ? REDUCED_STAGGER_CONTAINER_VARIANTS
              : STAGGER_CONTAINER_VARIANTS
          }
          initial="hidden"
          animate="visible"
          className="space-y-3"
        >
          <AnimatePresence mode="popLayout">
            {visibleOrders.map((order) => {
              const isUnpaidQris = isOrderQrisPaymentPending({
                status: order.status,
                payment_method: order.paymentMethod,
                payment_status: order.paymentStatus,
              });
              const badge = getOrderStatusBadge(order);
              const isCompleted = isCompletedOrderStatus(order.status);
              const parsedDate = Date.parse(order.createdAt);

              return (
                <motion.article
                  key={order.orderCode}
                  layout={!prefersReducedMotion}
                  variants={
                    prefersReducedMotion
                      ? REDUCED_STAGGER_ITEM_VARIANTS
                      : STAGGER_ITEM_VARIANTS
                  }
                  exit={prefersReducedMotion ? REDUCED_EXIT : POP_LAYOUT_EXIT}
                  transition={RESPONSIVE_SPRING}
                  className="glass-card-list rounded-[24px] p-4 sm:p-5 hover:border-[#003D29]/35 transition-colors space-y-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono tabular-nums text-sm font-bold text-[#0A1410]">
                          {order.orderCode}
                        </span>
                        <span
                          className={`inline-flex items-center text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-[#F5F7F6] border border-black/8 text-[#4B5563]">
                          {order.paymentMethod === 'cod' ? 'COD' : 'QRIS'}
                        </span>
                      </div>

                      <p className="text-[13px] font-semibold text-[#0A1410] truncate">
                        {order.itemSummary}
                      </p>
                    </div>

                    <span className="font-mono tabular-nums text-sm font-bold text-[#003D29] shrink-0">
                      {formatRupiah(order.totalAmount)}
                    </span>
                  </div>

                  <div className="pt-3 border-t border-black/5 flex items-center justify-between gap-2.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium tracking-wide text-neutral-500">
                      <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span className="tabular-nums">
                        {Number.isFinite(parsedDate)
                          ? formatOrderTimestamp(parsedDate)
                          : 'Baru saja'}
                      </span>
                    </span>

                    <div className="flex items-center gap-2 shrink-0">
                      {isCompleted && (
                        <button
                          type="button"
                          onClick={() => handleRemoveLocalOrder(order.orderCode)}
                          aria-label={`Hapus ${order.orderCode} dari riwayat lokal`}
                          className="w-9 h-9 rounded-full bg-[#F5F7F6] border border-black/8 text-[#4B5563] hover:text-[#B91C1C] hover:border-[#B91C1C]/35 transition-colors inline-flex items-center justify-center cursor-pointer"
                          title="Hapus dari riwayat lokal"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
                        </button>
                      )}

                      <Link
                        href={`/track/${encodeURIComponent(order.orderCode)}`}
                        className={`h-9 px-4 rounded-full text-xs font-semibold active:scale-[0.97] transition-all inline-flex items-center gap-1.5 whitespace-nowrap ${
                          isUnpaidQris
                            ? 'bg-[#B45309] text-white hover:bg-[#92400E]'
                            : 'bg-[#003D29] text-white hover:bg-[#002B1D]'
                        }`}
                      >
                        {isUnpaidQris ? (
                          <>
                            <span>Lanjut Bayar QRIS</span>
                            <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
                          </>
                        ) : (
                          <>
                            <PackageSearch className="w-3.5 h-3.5" strokeWidth={2} />
                            <span>Lacak</span>
                          </>
                        )}
                      </Link>
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </AnimatePresence>
        </motion.div>
      )}
    </BuyerAppShell>
  );
}
