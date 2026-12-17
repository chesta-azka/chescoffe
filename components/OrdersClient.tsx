'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Coffee,
  PackageSearch,
  ReceiptText,
  Trash2,
} from 'lucide-react';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/context/AuthContext';
import { useStoreCatalog } from '@/hooks/useStoreCatalog';
import { formatRupiah } from '@/lib/cart-utils';
import { formatOrderTimestamp } from '@/lib/admin-utils';
import { getTrackingStepIndex, TRACKING_STEPS } from '@/lib/tracking';
import {
  isActiveOrderStatus,
  isCompletedOrderStatus,
  loadOrderHistoryFromStorage,
  mergeOrderHistories,
  removeOrderHistoryEntry,
  updateOrderHistoryStatus,
  type LocalOrderHistoryEntry,
} from '@/lib/order-history';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { CartDrawer } from '@/components/CartDrawer';
import { TrackOrderModal } from '@/components/TrackOrderModal';
import { MotionLink } from '@/components/ui/MotionButton';
import { SkeletonBlock } from '@/components/ui/SkeletonShimmer';

function getOrderStatusBadge(status: string): {
  label: string;
  className: string;
} {
  if (status === 'DIBATALKAN' || status === 'cancelled') {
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
      label: 'Perlu Verifikasi Admin',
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
    className: 'bg-[#F5F7F6] text-[#0A1410] border-[#E5E7EB]',
  };
}

export function OrdersClient() {
  const { storeSettings } = useStoreCatalog();
  const { user, authReady, getIdToken } = useAuth();
  const [orders, setOrders] = useState<LocalOrderHistoryEntry[]>([]);
  const [hydrated, setHydrated] = useState(false);

  // 1. Hydrate localStorage order history + merge authenticated cloud orders
  useEffect(() => {
    let cancelled = false;

    const loadAll = async () => {
      const localOrders = loadOrderHistoryFromStorage();
      if (!cancelled) {
        setOrders(localOrders);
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
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7F6] text-[#0A1410] pb-32 md:pb-0">
      <Navbar
        isOpen={storeSettings.is_open}
        openHour={storeSettings.open_hour}
        closeHour={storeSettings.close_hour}
      />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B5563] hover:text-[#003D29] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Kembali ke Beranda</span>
            </Link>
            <h1 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#0A1410]">
              Pesanan Saya
            </h1>
            <p className="mt-1 text-sm text-[#4B5563]">
              Klik pesanan untuk langsung melacak proses racikan &amp; posisi kurir tanpa mengetik kode.
            </p>
          </div>

          <MotionLink
            href="/menu"
            className="h-10 px-4 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
          >
            <Coffee className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Pesan Kopi Lagi</span>
          </MotionLink>
        </div>

        {!hydrated ? (
          <div className="space-y-3.5">
            <SkeletonBlock className="h-28 rounded-2xl border border-[#E5E7EB]" />
            <SkeletonBlock className="h-28 rounded-2xl border border-[#E5E7EB]" />
          </div>
        ) : orders.length === 0 ? (
          <section className="bg-white border border-black/5 rounded-2xl p-8 sm:p-10 text-center space-y-4 shadow-[0_4px_20px_rgba(0,61,41,0.05)]">
            <div className="w-12 h-12 rounded-2xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center mx-auto">
              <ReceiptText className="w-5 h-5" strokeWidth={1.5} />
            </div>
            <h2 className="text-lg font-semibold text-[#0A1410]">
              Belum ada riwayat pesanan
            </h2>
            <p className="text-sm text-[#4B5563] max-w-md mx-auto leading-relaxed">
              Pesanan yang kamu buat dari perangkat ini atau akun membermu akan
              otomatis muncul di sini untuk pemantauan cepat.
            </p>
            <MotionLink
              href="/menu"
              className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors"
            >
              <span>Jelajahi Menu Chescoffe</span>
              <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
            </MotionLink>
          </section>
        ) : (
          <div className="space-y-3.5">
            {orders.map((order) => {
              const badge = getOrderStatusBadge(order.status);
              const isCompleted = isCompletedOrderStatus(order.status);
              const parsedDate = Date.parse(order.createdAt);

              return (
                <article
                  key={order.orderCode}
                  className="bg-white border border-black/5 rounded-2xl p-4 sm:p-5 shadow-[0_4px_20px_rgba(0,61,41,0.05)] hover:border-[#003D29]/40 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono tabular-nums text-sm font-semibold text-[#0A1410]">
                          {order.orderCode}
                        </span>
                        <span
                          className={`inline-flex items-center text-[11px] font-semibold px-2.5 py-0.5 rounded-lg border ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <span className="text-[11px] font-medium uppercase px-2 py-0.5 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-[#4B5563]">
                          {order.paymentMethod === 'cod' ? 'COD' : 'QRIS'}
                        </span>
                      </div>

                      <p className="text-sm font-medium text-[#0A1410] truncate">
                        {order.itemSummary}
                      </p>

                      <div className="flex items-center gap-3 text-xs text-[#4B5563]">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" strokeWidth={1.5} />
                          <span>
                            {Number.isFinite(parsedDate)
                              ? formatOrderTimestamp(parsedDate)
                              : 'Baru saja'}
                          </span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums font-semibold text-[#0A1410]">
                          {formatRupiah(order.totalAmount)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#E5E7EB]">
                      {isCompleted && (
                        <button
                          type="button"
                          onClick={() => handleRemoveLocalOrder(order.orderCode)}
                          className="h-10 px-3 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#4B5563] hover:text-[#B91C1C] hover:border-[#B91C1C]/35 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                          title="Hapus dari riwayat lokal"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                          <span>Hapus dari riwayat lokal</span>
                        </button>
                      )}

                      <Link
                        href={`/track/${encodeURIComponent(order.orderCode)}`}
                        className="h-10 px-4 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <PackageSearch className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>Lacak Status</span>
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <Footer storeSettings={storeSettings} />
      <CartDrawer />
      <TrackOrderModal />
    </div>
  );
}
