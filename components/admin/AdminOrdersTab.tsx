'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Banknote,
  Bike,
  CheckCircle2,
  Clock,
  Coffee,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  QrCode,
  UserCheck,
  UserRound,
} from 'lucide-react';
import type { OrderStatus } from '@/types';
import { formatRupiah } from '@/lib/cart-utils';
import { formatDistanceKm } from '@/lib/shipping';
import {
  buildGoogleMapsLink,
  buildWhatsAppOrderLink,
  formatOrderTimestamp,
  getNextOrderStatusAction,
  getOrderStatusMeta,
  normalizeToStandardStatus,
  sortOrdersForAdmin,
  type AdminOrderRecord,
  type StandardOrderStatus,
} from '@/lib/admin-utils';
import { MotionButton, MotionLink } from '@/components/ui/MotionButton';
import { SkeletonBlock } from '@/components/ui/SkeletonShimmer';

interface AdminOrdersTabProps {
  orders: AdminOrderRecord[];
  isLoading: boolean;
  updatingOrderId: string | null;
  onUpdateStatus: (
    orderCode: string,
    nextStatus: OrderStatus,
    redirectToCourier?: boolean
  ) => Promise<void>;
}

type OrderFilter = 'ALL' | StandardOrderStatus;

const FILTER_OPTIONS: Array<{ id: OrderFilter; label: string }> = [
  { id: 'ALL', label: 'Semua' },
  { id: 'MENUNGGU', label: 'Menunggu' },
  { id: 'DITERIMA', label: 'Diterima' },
  { id: 'DIBUAT', label: 'Dibuat' },
  { id: 'DITERIMA_KURIR', label: 'Di Kurir' },
  { id: 'KURIR_JALAN', label: 'OTW' },
  { id: 'SELESAI', label: 'Selesai' },
];

export function AdminOrdersTab({
  orders,
  isLoading,
  updatingOrderId,
  onUpdateStatus,
}: AdminOrdersTabProps) {
  const [activeFilter, setActiveFilter] = useState<OrderFilter>('ALL');

  const sortedOrders = useMemo(() => sortOrdersForAdmin(orders), [orders]);

  const counts = useMemo(() => {
    const map: Record<OrderFilter, number> = {
      ALL: orders.length,
      MENUNGGU: 0,
      DITERIMA: 0,
      DIBUAT: 0,
      DITERIMA_KURIR: 0,
      KURIR_JALAN: 0,
      SELESAI: 0,
    };

    for (const order of orders) {
      const normalized = normalizeToStandardStatus(order.status);
      if (normalized !== 'DIBATALKAN') {
        map[normalized] += 1;
      }
    }

    return map;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    if (activeFilter === 'ALL') return sortedOrders;
    return sortedOrders.filter(
      (o) => normalizeToStandardStatus(o.status) === activeFilter
    );
  }, [activeFilter, sortedOrders]);

  if (isLoading) {
    return (
      <div className="space-y-3" aria-label="Memuat pesanan">
        {[1, 2, 3].map((i) => (
          <SkeletonBlock
            key={i}
            className="h-44 rounded-2xl border border-[#E5E7EB]"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 6-Status Filter Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {FILTER_OPTIONS.map((opt) => {
          const isActive = activeFilter === opt.id;
          const count = counts[opt.id];
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setActiveFilter(opt.id)}
              className={`h-9 px-3 rounded-xl border text-xs font-medium whitespace-nowrap transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                isActive
                  ? 'bg-[#006041] text-white border-[#006041]'
                  : 'bg-white text-[#4B5563] border-[#E5E7EB] hover:text-[#111827]'
              }`}
            >
              <span>{opt.label}</span>
              <span
                className={`font-mono tabular-nums text-[11px] ${
                  isActive ? 'text-white/80' : 'text-[#4B5563]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {filteredOrders.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center">
          <div className="w-11 h-11 rounded-2xl bg-[#E6F2EE] text-[#006041] flex items-center justify-center mx-auto">
            <Coffee className="w-5 h-5" strokeWidth={1.5} />
          </div>
          <h3 className="mt-3 text-sm font-semibold tracking-[-0.02em] text-[#111827]">
            Belum ada pesanan di status ini
          </h3>
          <p className="mt-1 text-xs text-[#4B5563] max-w-xs mx-auto leading-relaxed">
            Pesanan baru akan muncul secara realtime di posisi teratas dan bisa
            diproses berurutan dengan 1 klik.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
          {filteredOrders.map((order) => {
            const normalizedStatus = normalizeToStandardStatus(order.status);
            const statusMeta = getOrderStatusMeta(order.status);
            const nextAction = getNextOrderStatusAction(order.status);
            const mapsUrl = buildGoogleMapsLink(
              order.delivery_lat,
              order.delivery_lng
            );
            const waUrl = buildWhatsAppOrderLink(
              order.customer_phone,
              order.order_code,
              order.customer_name,
              order.status
            );
            const isUpdating = updatingOrderId === order.order_code;
            const isCod = order.payment_method === 'cod';
            const showCourierLink =
              normalizedStatus !== 'SELESAI' && normalizedStatus !== 'DIBATALKAN';

            return (
              <article
                key={order.id}
                className={`bg-white rounded-2xl border p-4 sm:p-5 space-y-4 transition-colors shadow-xs ${
                  normalizedStatus === 'DITERIMA' || normalizedStatus === 'MENUNGGU'
                    ? 'border-[#006041]/45'
                    : 'border-[#E5E7EB]'
                }`}
              >
                {/* Top Row: Code, Timestamp, Member/Payment Badges, Status */}
                <div className="flex flex-wrap items-start justify-between gap-2.5 pb-3 border-b border-[#E5E7EB]">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono tabular-nums text-base font-semibold tracking-[-0.02em] text-[#111827]">
                        {order.order_code}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-semibold tracking-wider uppercase ${
                          order.is_member
                            ? 'border-[#006041]/25 text-[#006041] bg-[#E6F2EE]'
                            : 'border-[#E5E7EB] text-[#4B5563] bg-[#F9FAF8]'
                        }`}
                      >
                        {order.is_member ? (
                          <UserCheck className="w-3 h-3" strokeWidth={1.5} />
                        ) : (
                          <UserRound className="w-3 h-3" strokeWidth={1.5} />
                        )}
                        {order.is_member ? 'MEMBER' : 'GUEST'}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-semibold tracking-wider uppercase ${
                          isCod
                            ? 'border-[#B45309]/35 text-[#B45309] bg-amber-50'
                            : 'border-[#E5E7EB] text-[#4B5563] bg-[#F9FAF8]'
                        }`}
                      >
                        {isCod ? (
                          <Banknote className="w-3 h-3" strokeWidth={1.5} />
                        ) : (
                          <QrCode className="w-3 h-3" strokeWidth={1.5} />
                        )}
                        {isCod ? 'COD' : 'QRIS'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#4B5563]">
                      <Clock className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>{formatOrderTimestamp(order.created_at_ms)}</span>
                      {typeof order.distance_km === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{formatDistanceKm(order.distance_km)}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-semibold ${statusMeta.borderClass} ${statusMeta.textClass} ${statusMeta.bgClass}`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`}
                    />
                    {statusMeta.label}
                  </span>
                </div>

                {/* Customer, Address & Landmark */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-semibold text-[#111827]">
                      {order.customer_name}
                    </p>
                    <p className="text-xs text-[#4B5563] leading-relaxed">
                      {order.delivery_address || 'Ambil di Outlet'}
                    </p>
                    {order.delivery_landmark && (
                      <p className="text-xs text-[#006041] font-medium">
                        Patokan: {order.delivery_landmark}
                      </p>
                    )}
                    <p className="text-xs font-mono tabular-nums text-[#4B5563]">
                      +{order.customer_phone}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {mapsUrl && (
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-9 px-3 rounded-xl bg-[#F9FAF8] border border-[#E5E7EB] text-xs font-medium text-[#111827] hover:border-[#006041]/40 transition-colors inline-flex items-center gap-1.5"
                      >
                        <MapPin className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>Maps</span>
                        <ExternalLink
                          className="w-3 h-3 text-[#4B5563]"
                          strokeWidth={1.5}
                        />
                      </a>
                    )}
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 px-3 rounded-xl bg-[#E6F2EE] border border-[#006041]/25 text-xs font-medium text-[#006041] hover:bg-[#006041] hover:text-white transition-colors inline-flex items-center gap-1.5"
                    >
                      <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Chat WA</span>
                    </a>
                  </div>
                </div>

                {/* Order Items + Custom Options + Pricing */}
                <div className="bg-[#F9FAF8] border border-[#E5E7EB] rounded-xl p-3.5 space-y-2.5">
                  {order.items_summary.map((item, idx) => {
                    const optionParts = [
                      item.temperature,
                      item.sugar_level,
                      ...(item.selected_addons ?? []).map((a) => a.label),
                    ].filter(Boolean);

                    return (
                      <div
                        key={`${order.id}-item-${idx}`}
                        className="flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-medium text-[#111827]">
                            <span className="font-mono tabular-nums mr-1.5">
                              {item.quantity}x
                            </span>
                            {item.product_name}
                          </p>
                          {optionParts.length > 0 && (
                            <p className="text-[11px] text-[#4B5563]">
                              {optionParts.join(' · ')}
                            </p>
                          )}
                          {item.note && item.note.trim().length > 0 && (
                            <p className="text-[11px] text-[#006041] font-medium">
                              Catatan: {item.note}
                            </p>
                          )}
                        </div>
                        <span className="font-mono tabular-nums text-[#111827] whitespace-nowrap shrink-0">
                          {formatRupiah(item.line_total)}
                        </span>
                      </div>
                    );
                  })}

                  <div className="pt-2.5 border-t border-[#E5E7EB] space-y-1 text-xs">
                    {order.member_discount_amount > 0 && (
                      <div className="flex justify-between text-[#006041]">
                        <span>Diskon Member 10%</span>
                        <span className="font-mono tabular-nums">
                          -{formatRupiah(order.member_discount_amount)}
                        </span>
                      </div>
                    )}
                    {(order.free_drink_discount_amount ?? 0) > 0 && (
                      <div className="flex justify-between text-[#006041]">
                        <span>Voucher Kopi Gratis</span>
                        <span className="font-mono tabular-nums">
                          -{formatRupiah(order.free_drink_discount_amount ?? 0)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-[#4B5563]">
                      <span>Ongkir</span>
                      <span className="font-mono tabular-nums">
                        {formatRupiah(order.delivery_fee)}
                      </span>
                    </div>
                    <div className="flex justify-between items-baseline pt-1 text-sm font-semibold text-[#111827]">
                      <span>{isCod ? 'Tagih Tunai (COD)' : 'Total Bayar'}</span>
                      <span className="font-mono tabular-nums">
                        {formatRupiah(order.grand_total)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 1-Click Sequential 6-Status Progression Bar + Quick "Buka Mode Kurir" */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {nextAction && (
                    <MotionButton
                      type="button"
                      disabled={isUpdating}
                      onClick={() =>
                        onUpdateStatus(
                          order.order_code,
                          nextAction.nextStatus,
                          nextAction.nextStatus === 'KURIR_JALAN'
                        )
                      }
                      className="flex-1 min-w-[180px] h-11 px-4 rounded-xl bg-[#006041] text-white text-xs font-semibold hover:bg-[#004B32] transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {isUpdating ? (
                        <Loader2
                          className="w-4 h-4 animate-spin"
                          strokeWidth={1.5}
                        />
                      ) : (
                        <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                      )}
                      <span>{nextAction.label}</span>
                    </MotionButton>
                  )}

                  {showCourierLink && (
                    <MotionLink
                      href={`/kurir/${encodeURIComponent(order.order_code)}`}
                      className="h-11 px-4 rounded-xl bg-[#E6F2EE] border border-[#006041]/25 text-xs font-semibold text-[#006041] hover:bg-[#006041] hover:text-white transition-colors inline-flex items-center justify-center gap-1.5"
                    >
                      <Bike className="w-4 h-4" strokeWidth={1.5} />
                      <span>Buka Mode Kurir</span>
                    </MotionLink>
                  )}

                  {normalizedStatus === 'SELESAI' && (
                    <div className="w-full flex items-center justify-between text-xs text-[#006041] bg-[#E6F2EE] border border-[#006041]/25 rounded-xl px-3.5 py-2.5">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="w-4 h-4" strokeWidth={1.5} />
                        Pesanan selesai diantar
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-[#004B32]">
                        {order.order_code}
                      </span>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
