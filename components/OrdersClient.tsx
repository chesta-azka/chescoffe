'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  ArrowRight,
  Clock,
  Coffee,
  PackageSearch,
  ReceiptText,
  Trash2,
} from 'lucide-react';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/context/AuthContext';
import { useUI } from '@/context/UIContext';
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
import { BuyerAppShell } from '@/components/BuyerAppShell';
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
  const { user, authReady, getIdToken } = useAuth();
  const { showToast, openTrackModal } = useUI();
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
    showToast(`Pesanan ${orderCode} dihapus dari riwayat lokal`, 'info');
  };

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
          <PackageSearch className="w-3.5 h-3.5" strokeWidth={1.85} />
          <span>Cari Kode</span>
        </button>
      }
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-[#4B5563] leading-relaxed">
          Ketuk pesanan untuk langsung melacak racikan barista &amp; posisi
          kurir secara live.
        </p>
        <MotionLink
          href="/menu"
          className="h-9 px-4 rounded-full bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Coffee className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Pesan Lagi</span>
        </MotionLink>
      </div>

      {!hydrated ? (
        <div className="space-y-3.5">
          <SkeletonBlock className="h-28 rounded-[22px] border border-black/5" />
          <SkeletonBlock className="h-28 rounded-[22px] border border-black/5" />
        </div>
      ) : orders.length === 0 ? (
        <section className="glass-card-list rounded-[24px] p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-[#E6F2EE] text-[#003D29] flex items-center justify-center mx-auto">
            <ReceiptText className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <h2 className="text-lg font-bold tracking-tight text-[#0A1410]">
            Belum ada riwayat pesanan
          </h2>
          <p className="text-[13px] text-[#4B5563] max-w-sm mx-auto leading-relaxed">
            Pesanan yang kamu buat dari perangkat ini atau akun membermu akan
            otomatis muncul di sini untuk pelacakan cepat.
          </p>
          <MotionLink
            href="/menu"
            className="inline-flex items-center justify-center gap-2 h-11 px-6 rounded-full bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors shadow-[0_10px_24px_rgba(0,61,41,0.22)]"
          >
            <span>Jelajahi Menu Chescoffe</span>
            <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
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
                className="glass-card-list rounded-[22px] p-4 sm:p-5 hover:border-[#003D29]/35 transition-colors space-y-3.5"
              >
                <div className="flex items-start justify-between gap-2.5">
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
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-[#4B5563]">
                    <Clock className="w-3.5 h-3.5" strokeWidth={1.6} />
                    <span>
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
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                    )}

                    <Link
                      href={`/track/${encodeURIComponent(order.orderCode)}`}
                      className="h-9 px-4 rounded-full bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] active:scale-[0.97] transition-all inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <PackageSearch className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Lacak</span>
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </BuyerAppShell>
  );
}
