'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  BellRing,
  Bike,
  CheckCircle2,
  ChefHat,
  Clock,
  CloudRain,
  Coffee,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  PlusCircle,
  QrCode,
  Radio,
  RefreshCw,
  ReceiptText,
  ShieldBan,
  Snowflake,
  Store,
  UserCheck,
  UserRound,
} from 'lucide-react';
import type { OrderStatus } from '@/types';
import { formatRupiah } from '@/lib/cart-utils';
import { formatDistanceKm } from '@/lib/shipping';
import { AdminOrderMiniMap } from '@/components/admin/AdminOrderMiniMap';
import {
  buildGoogleMapsLink,
  buildWhatsAppOrderLink,
  formatOrderTimestamp,
  getNextOrderStatusAction,
  getOrderStatusMeta,
  isActiveAdminOrderStatus,
  normalizeToStandardStatus,
  sortOrdersForAdmin,
  type AdminOrderRecord,
  type ExtendedStandardStatus,
  type StandardOrderStatus,
} from '@/lib/admin-utils';
import {
  buildKitchenSummary,
  buildReplaceRefundWhatsAppUrl,
} from '@/lib/kitchen-summary';
import { MotionButton, MotionLink } from '@/components/ui/MotionButton';
import { SkeletonBlock } from '@/components/ui/SkeletonShimmer';

interface AdminOrdersTabProps {
  orders: AdminOrderRecord[];
  isLoading: boolean;
  isRefreshing?: boolean;
  updatingOrderId: string | null;
  sendingSignalOrderCode?: string | null;
  blacklistingOrderId?: string | null;
  activeGpsOrderCode?: string | null;
  wakeLockActive?: boolean;
  onUpdateStatus: (
    orderCode: string,
    nextStatus: OrderStatus,
    startLiveGps?: boolean
  ) => Promise<void>;
  onCourierSignal?: (
    orderCode: string,
    action: 'DELAY_5M' | 'ARRIVED_GATE'
  ) => Promise<void>;
  onBlacklistCod?: (order: AdminOrderRecord) => Promise<void>;
  onRefreshOrders?: () => Promise<void>;
  onOpenManualOrder?: () => void;
}

type OrderFilter =
  | 'ACTIVE'
  | 'ALL'
  | StandardOrderStatus
  | 'PENDING_COD'
  | 'CONFIRMED_COD'
  | 'PERLU_CEK_ADMIN'
  | 'REFUND_OR_EXPIRED';

const FILTER_OPTIONS: Array<{ id: OrderFilter; label: string }> = [
  { id: 'ACTIVE', label: 'Order Aktif' },
  { id: 'ALL', label: 'Semua' },
  { id: 'PERLU_CEK_ADMIN', label: 'Perlu Cek' },
  { id: 'PENDING_COD', label: 'Konfirmasi WA COD' },
  { id: 'CONFIRMED_COD', label: 'COD Terkonfirmasi' },
  { id: 'MENUNGGU', label: 'Menunggu' },
  { id: 'DITERIMA', label: 'Diterima' },
  { id: 'DIBUAT', label: 'Dibuat' },
  { id: 'SIAP_ANTAR', label: 'Siap Antar' },
  { id: 'SIAP_DIAMBIL', label: 'Siap Diambil' },
  { id: 'KURIR_JALAN', label: 'OTW' },
  { id: 'SELESAI', label: 'Selesai' },
  { id: 'REFUND_OR_EXPIRED', label: 'Expired / Refund' },
];

const NON_COURIER_STATUSES: ReadonlySet<ExtendedStandardStatus> = new Set([
  'SIAP_DIAMBIL',
  'SELESAI',
  'DIBATALKAN',
  'EXPIRED',
  'STOK_HABIS_REFUND',
]);

export function AdminOrdersTab({
  orders,
  isLoading,
  isRefreshing = false,
  updatingOrderId,
  sendingSignalOrderCode = null,
  blacklistingOrderId = null,
  activeGpsOrderCode = null,
  wakeLockActive = false,
  onUpdateStatus,
  onCourierSignal,
  onBlacklistCod,
  onRefreshOrders,
  onOpenManualOrder,
}: AdminOrdersTabProps) {
  const [activeFilter, setActiveFilter] = useState<OrderFilter>('ACTIVE');
  const [confirmBlacklistCode, setConfirmBlacklistCode] = useState<string | null>(
    null
  );

  const sortedOrders = useMemo(() => sortOrdersForAdmin(orders), [orders]);
  const kitchenSummary = useMemo(() => buildKitchenSummary(orders), [orders]);

  const counts = useMemo(() => {
    const map: Record<OrderFilter, number> = {
      ACTIVE: 0,
      ALL: orders.length,
      PERLU_CEK_ADMIN: 0,
      PENDING_COD: 0,
      CONFIRMED_COD: 0,
      MENUNGGU: 0,
      DITERIMA: 0,
      DIBUAT: 0,
      SIAP_ANTAR: 0,
      SIAP_DIAMBIL: 0,
      DITERIMA_KURIR: 0,
      KURIR_JALAN: 0,
      SELESAI: 0,
      REFUND_OR_EXPIRED: 0,
    };

    for (const order of orders) {
      if (isActiveAdminOrderStatus(order.status)) {
        map.ACTIVE += 1;
      }
      const normalized = normalizeToStandardStatus(order.status);
      if (normalized === 'BELUM_BAYAR') {
        continue;
      }
      if (
        normalized === 'EXPIRED' ||
        normalized === 'STOK_HABIS_REFUND' ||
        normalized === 'DIBATALKAN'
      ) {
        map.REFUND_OR_EXPIRED += 1;
      } else {
        map[normalized] += 1;
      }
    }

    return map;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    if (activeFilter === 'ACTIVE') {
      return sortedOrders.filter((o) => isActiveAdminOrderStatus(o.status));
    }
    if (activeFilter === 'ALL') return sortedOrders;
    if (activeFilter === 'REFUND_OR_EXPIRED') {
      return sortedOrders.filter((o) => {
        const normalized = normalizeToStandardStatus(o.status);
        return (
          normalized === 'EXPIRED' ||
          normalized === 'STOK_HABIS_REFUND' ||
          normalized === 'DIBATALKAN'
        );
      });
    }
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
      {/* Kitchen Summary Bar (MENUNGGU, DITERIMA, DIBUAT) */}
      {kitchenSummary.entries.length > 0 && (
        <div
          data-testid="admin-kitchen-summary-bar"
          className="rounded-2xl bg-[#E6F2EE] border border-[#003D29]/20 px-4 py-3 flex items-start sm:items-center gap-3"
        >
          <div className="w-8 h-8 rounded-xl bg-[#003D29] text-white flex items-center justify-center shrink-0">
            <ChefHat className="w-4 h-4" strokeWidth={1.85} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#003D29]">
              Ringkasan Dapur · {kitchenSummary.activeOrderCount} Pesanan ({kitchenSummary.totalCupCount} Item)
            </p>
            <p className="mt-0.5 text-xs text-[#0A1410] leading-relaxed">
              Perlu diracik:{' '}
              {kitchenSummary.entries.map((entry, idx) => (
                <React.Fragment key={entry.key}>
                  {idx > 0 && <span aria-hidden="true"> · </span>}
                  <strong className="font-semibold text-[#002B1D]">
                    {entry.quantity}x {entry.label}
                  </strong>
                </React.Fragment>
              ))}
            </p>
          </div>
        </div>
      )}

      {/* Status Filter Strip + Refresh Action */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 flex-1 min-w-0">
          {FILTER_OPTIONS.filter((opt) => {
            if (
              (opt.id === 'PERLU_CEK_ADMIN' || opt.id === 'REFUND_OR_EXPIRED') &&
              counts[opt.id] === 0
            ) {
              return false;
            }
            return true;
          }).map((opt) => {
            const isActive = activeFilter === opt.id;
            const count = counts[opt.id];
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setActiveFilter(opt.id)}
                className={`h-9 px-3 rounded-xl border text-xs font-medium whitespace-nowrap transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                  isActive
                    ? 'bg-[#003D29] text-white border-[#003D29]'
                    : opt.id === 'PERLU_CEK_ADMIN'
                      ? 'bg-amber-50 text-[#B45309] border-amber-600/30 hover:bg-amber-100/70'
                      : 'bg-white text-[#4B5563] border-[#E5E7EB] hover:text-[#0A1410]'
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

        <div className="flex items-center gap-2 shrink-0">
          {onOpenManualOrder && (
            <button
              type="button"
              onClick={onOpenManualOrder}
              data-testid="btn-open-kasir-mini"
              className="h-9 px-3 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Kasir Mini</span>
            </button>
          )}

          {onRefreshOrders && (
            <button
              type="button"
              onClick={() => void onRefreshOrders()}
              disabled={isRefreshing}
              aria-label="Muat ulang daftar pesanan"
              className="h-9 px-3 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                strokeWidth={1.5}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          )}
        </div>
      </div>

      {filteredOrders.length === 0 ? (
        <div className="bg-white border border-black/5 rounded-2xl p-10 text-center shadow-[0_4px_20px_rgba(0,61,41,0.05)]">
          <div className="w-11 h-11 rounded-2xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center mx-auto">
            <Coffee className="w-5 h-5" strokeWidth={1.5} />
          </div>
          <h3 className="mt-3 text-sm font-semibold tracking-[-0.02em] text-[#0A1410]">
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
            const nextAction = getNextOrderStatusAction(
              order.status,
              order.fulfillment_type
            );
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
            const replaceRefundWaUrl = buildReplaceRefundWhatsAppUrl(
              order.customer_phone,
              order.order_code,
              order.customer_name,
              order.items_summary.map((item) => item.product_name)
            );
            const isUpdating = updatingOrderId === order.order_code;
            const isCod = order.payment_method === 'cod';
            const isPickup = order.fulfillment_type === 'pickup';
            const isBroadcastingGps = activeGpsOrderCode === order.order_code;
            const showCourierLink =
              !isPickup && !NON_COURIER_STATUSES.has(normalizedStatus);

            return (
              <article
                key={order.id}
                className={`bg-white rounded-2xl border p-4 sm:p-5 space-y-4 transition-colors shadow-[0_4px_20px_rgba(0,61,41,0.05)] ${
                  normalizedStatus === 'PERLU_CEK_ADMIN'
                    ? 'border-[#B45309]/50'
                    : normalizedStatus === 'DITERIMA' ||
                        normalizedStatus === 'MENUNGGU'
                      ? 'border-[#003D29]/45'
                      : 'border-black/5'
                }`}
              >
                {/* Top Row: Code, Timestamp, Member/Payment Badges, Status */}
                <div className="flex flex-wrap items-start justify-between gap-2.5 pb-3 border-b border-[#E5E7EB]">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono tabular-nums text-base font-semibold tracking-[-0.02em] text-[#0A1410]">
                        {order.order_code}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-semibold tracking-wider uppercase ${
                          order.is_member
                            ? 'border-[#003D29]/25 text-[#003D29] bg-[#E6F2EE]'
                            : 'border-[#E5E7EB] text-[#4B5563] bg-[#F5F7F6]'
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
                            : 'border-[#E5E7EB] text-[#4B5563] bg-[#F5F7F6]'
                        }`}
                      >
                        {isCod ? (
                          <Banknote className="w-3 h-3" strokeWidth={1.5} />
                        ) : (
                          <QrCode className="w-3 h-3" strokeWidth={1.5} />
                        )}
                        {isCod ? 'COD' : 'QRIS'}
                      </span>

                      {isPickup && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[#003D29]/30 text-[10px] font-semibold tracking-wider uppercase bg-[#E6F2EE] text-[#003D29]">
                          <Store className="w-3 h-3" strokeWidth={1.5} />
                          PICK-UP GERBANG
                        </span>
                      )}

                      {order.separate_ice && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-sky-300 text-[10px] font-semibold tracking-wider uppercase bg-sky-50 text-sky-800">
                          <Snowflake className="w-3 h-3" strokeWidth={1.5} />
                          PISAH ES
                        </span>
                      )}

                      {order.isManualOrder && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[#003D29]/25 text-[10px] font-semibold tracking-wider uppercase bg-[#F5F7F6] text-[#003D29]">
                          <ReceiptText className="w-3 h-3" strokeWidth={1.5} />
                          KASIR MINI
                        </span>
                      )}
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

                {/* Alert for Late / Refund / Pending COD edge statuses */}
                {normalizedStatus === 'PENDING_COD' && (
                  <div className="rounded-xl bg-amber-50 border border-amber-600/30 px-3.5 py-2.5 text-xs text-[#B45309] flex items-start gap-2">
                    <Clock
                      className="w-4 h-4 shrink-0 mt-0.5"
                      strokeWidth={1.5}
                    />
                    <span>
                      Menunggu pembeli membalas <strong>YA</strong> di WhatsApp dalam 15 menit sebelum kopi diracik.
                    </span>
                  </div>
                )}

                {normalizedStatus === 'PERLU_CEK_ADMIN' && (
                  <div className="rounded-xl bg-amber-50 border border-amber-600/30 px-3.5 py-2.5 text-xs text-[#B45309] flex items-start gap-2">
                    <AlertTriangle
                      className="w-4 h-4 shrink-0 mt-0.5"
                      strokeWidth={1.5}
                    />
                    <span>
                      Pembayaran QRIS masuk melewati batas waktu. Periksa ketersediaan stok lalu klik <strong>Terima Pesanan</strong> atau tandai <strong>Stok Habis (Refund)</strong>.
                    </span>
                  </div>
                )}

                {normalizedStatus === 'STOK_HABIS_REFUND' && (
                  <div className="rounded-xl bg-red-50 border border-[#B91C1C]/25 px-3.5 py-2.5 text-xs text-[#B91C1C] flex items-start gap-2">
                    <AlertTriangle
                      className="w-4 h-4 shrink-0 mt-0.5"
                      strokeWidth={1.5}
                    />
                    <span>
                      Pembayaran telat masuk dan stok sudah habis. Hubungi pembeli via WhatsApp untuk pengembalian dana.
                    </span>
                  </div>
                )}

                {/* Customer, Address & Landmark */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-semibold text-[#0A1410]">
                      {order.customer_name}
                    </p>
                    <p className="text-xs text-[#4B5563] leading-relaxed">
                      {isPickup
                        ? order.delivery_address || 'Ambil di Gerbang Cluster'
                        : order.delivery_address || 'Ambil di Outlet'}
                    </p>
                    {!isPickup && order.address_detail && (
                      <p className="text-[11px] text-[#4B5563] leading-relaxed">
                        {[
                          order.address_detail.houseNumber
                            ? `No/Blok ${order.address_detail.houseNumber}`
                            : null,
                          order.address_detail.rt || order.address_detail.rw
                            ? `RT ${order.address_detail.rt || '-'} / RW ${order.address_detail.rw || '-'}`
                            : null,
                          order.address_detail.kelurahan
                            ? `Kel. ${order.address_detail.kelurahan}`
                            : null,
                          order.address_detail.kecamatan
                            ? `Kec. ${order.address_detail.kecamatan}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                    {order.delivery_landmark && (
                      <p className="text-xs text-[#003D29] font-medium">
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
                        className="h-9 px-3 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors inline-flex items-center gap-1.5"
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
                      className="h-9 px-3 rounded-xl bg-[#E6F2EE] border border-[#003D29]/25 text-xs font-medium text-[#003D29] hover:bg-[#003D29] hover:text-white transition-colors inline-flex items-center gap-1.5"
                    >
                      <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Chat WA</span>
                    </a>
                  </div>
                </div>

                {/* Anti-Fake GPS Mini Map Pin Preview (Delivery orders) */}
                {!isPickup && (
                  <AdminOrderMiniMap
                    lat={order.delivery_lat}
                    lng={order.delivery_lng}
                    distanceKm={order.distance_km}
                    address={order.delivery_address}
                    landmark={order.delivery_landmark}
                  />
                )}

                {/* Order Items + Bold Barista Recipe Pills (Sugar, Ice, Paid Add-Ons) + Pricing */}
                <div className="bg-[#F5F7F6] border border-[#E5E7EB] rounded-xl p-3.5 space-y-3">
                  {order.items_summary.map((item, idx) => {
                    const addons = item.selected_addons ?? [];

                    return (
                      <div
                        key={`${order.id}-item-${idx}`}
                        className="flex items-start justify-between gap-3 text-xs pb-2.5 last:pb-0 border-b last:border-b-0 border-black/5"
                      >
                        <div className="min-w-0 space-y-1.5">
                          <p className="font-bold text-[#0A1410] text-[13px] leading-snug">
                            <span className="font-mono tabular-nums mr-1.5 px-1.5 py-0.5 rounded bg-[#003D29] text-white text-[11px]">
                              {item.quantity}x
                            </span>
                            {item.product_name}
                          </p>

                          {/* Bold Barista Recipe Chips */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {item.variant_label && (
                              <span className="px-2 py-0.5 rounded-md bg-white border border-black/10 text-[11px] font-bold text-[#0A1410]">
                                {item.variant_label}
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded-md bg-white border border-black/10 text-[11px] font-bold text-[#0A1410]">
                              {item.temperature}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-[#E6F2EE] border border-[#003D29]/25 text-[11px] font-bold text-[#003D29]">
                              Gula: {item.sugar_level}
                            </span>
                            {item.ice_level && (
                              <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-300 text-[11px] font-bold text-sky-900">
                                Es: {item.ice_level}
                              </span>
                            )}
                            {addons.map((addon, aIdx) => (
                              <span
                                key={`${addon.id || addon.label}-${aIdx}`}
                                className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-400/50 text-[11px] font-bold text-amber-900"
                              >
                                + {addon.label}
                              </span>
                            ))}
                          </div>

                          {item.note && item.note.trim().length > 0 && (
                            <p className="text-[11px] text-[#003D29] font-semibold">
                              Catatan: {item.note}
                            </p>
                          )}
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-[#0A1410] whitespace-nowrap shrink-0">
                          {formatRupiah(item.line_total)}
                        </span>
                      </div>
                    );
                  })}

                  <div className="pt-2.5 border-t border-[#E5E7EB] space-y-1 text-xs">
                    {order.member_discount_amount > 0 && (
                      <div className="flex justify-between text-[#003D29]">
                        <span>Diskon Member 10%</span>
                        <span className="font-mono tabular-nums">
                          -{formatRupiah(order.member_discount_amount)}
                        </span>
                      </div>
                    )}
                    {(order.free_drink_discount_amount ?? 0) > 0 && (
                      <div className="flex justify-between text-[#003D29]">
                        <span>Voucher Kopi Gratis</span>
                        <span className="font-mono tabular-nums">
                          -{formatRupiah(order.free_drink_discount_amount ?? 0)}
                        </span>
                      </div>
                    )}
                    {(order.voucher_discount_amount ?? 0) > 0 && (
                      <div className="flex justify-between text-[#003D29]">
                        <span>
                          Voucher {order.voucher_code ? `(${order.voucher_code})` : ''}
                        </span>
                        <span className="font-mono tabular-nums">
                          -{formatRupiah(order.voucher_discount_amount ?? 0)}
                        </span>
                      </div>
                    )}
                    {(order.first_buyer_promo_amount ?? 0) > 0 && (
                      <div className="flex justify-between text-[#003D29]">
                        <span>Promo Order Pertama</span>
                        <span className="font-mono tabular-nums">
                          -{formatRupiah(order.first_buyer_promo_amount ?? 0)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-[#4B5563]">
                      <span>{isPickup ? 'Biaya Pick-Up' : 'Ongkir'}</span>
                      <span className="font-mono tabular-nums">
                        {formatRupiah(order.delivery_fee)}
                      </span>
                    </div>
                    <div className="flex justify-between items-baseline pt-1 text-sm font-semibold text-[#0A1410]">
                      <span>{isCod ? 'Tagih Tunai (COD)' : 'Total Bayar'}</span>
                      <span className="font-mono tabular-nums">
                        {formatRupiah(order.grand_total)}
                      </span>
                    </div>

                    {(typeof order.totalHpp === 'number' ||
                      typeof order.estimatedProfit === 'number') && (
                      <div className="mt-2 pt-2 border-t border-dashed border-[#D1D5DB] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="text-[#4B5563]">
                          Modal HPP:{' '}
                          <strong className="font-mono tabular-nums text-[#0A1410]">
                            {formatRupiah(order.totalHpp ?? 0)}
                          </strong>
                          {(order.totalSubsidy ?? 0) > 0 && (
                            <>
                              {' · '}Subsidi:{' '}
                              <strong className="font-mono tabular-nums text-[#B45309]">
                                {formatRupiah(order.totalSubsidy ?? 0)}
                              </strong>
                            </>
                          )}
                        </span>
                        <span
                          className={`font-mono tabular-nums font-semibold px-2 py-0.5 rounded-md ${
                            (order.estimatedProfit ?? 0) >= 0
                              ? 'bg-[#E6F2EE] text-[#003D29]'
                              : 'bg-red-50 text-[#B91C1C]'
                          }`}
                        >
                          Est. Laba: {formatRupiah(order.estimatedProfit ?? 0)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Live GPS Active Indicator inside Order Card */}
                {isBroadcastingGps && (
                  <div className="rounded-xl bg-[#003D29] text-white px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 font-semibold">
                      <Radio className="w-4 h-4 text-emerald-300 animate-pulse shrink-0" strokeWidth={2} />
                      <span>
                        GPS Live Aktif
                        {wakeLockActive ? ' · Layar Terkunci Menyala' : ''}
                      </span>
                    </div>
                    {mapsUrl && (
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-7 px-2.5 rounded-lg bg-white text-[#003D29] text-[11px] font-bold inline-flex items-center gap-1 hover:bg-[#E6F2EE]"
                      >
                        <MapPin className="w-3 h-3" strokeWidth={2} />
                        <span>Buka Rute di Google Maps</span>
                      </a>
                    )}
                  </div>
                )}

                {/* 4-Step Fast Atomic Progression Bar + Quick "Buka Mode Kurir" */}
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
                      className="flex-1 min-w-[180px] h-11 px-4 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {isUpdating ? (
                        <Loader2
                          className="w-4 h-4 animate-spin"
                          strokeWidth={1.5}
                        />
                      ) : nextAction.nextStatus === 'KURIR_JALAN' ? (
                        <Navigation className="w-4 h-4 text-emerald-300" strokeWidth={2} />
                      ) : (
                        <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                      )}
                      <span>{nextAction.label}</span>
                    </MotionButton>
                  )}

                  {normalizedStatus === 'KURIR_JALAN' && !isPickup && onCourierSignal && (
                    <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        disabled={sendingSignalOrderCode === order.order_code}
                        onClick={() => onCourierSignal(order.order_code, 'DELAY_5M')}
                        className="h-10 px-3 rounded-xl bg-amber-50 border border-[#B45309]/30 text-xs font-semibold text-[#B45309] hover:bg-amber-100/80 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-55"
                      >
                        <CloudRain className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                        <span>Hujan / Macet (+5 mnt)</span>
                      </button>
                      <button
                        type="button"
                        disabled={sendingSignalOrderCode === order.order_code}
                        onClick={() => onCourierSignal(order.order_code, 'ARRIVED_GATE')}
                        className="h-10 px-3 rounded-xl bg-[#E6F2EE] border border-[#003D29]/30 text-xs font-semibold text-[#003D29] hover:bg-[#003D29] hover:text-white transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-55"
                      >
                        <BellRing className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                        <span>Kurir di Depan</span>
                      </button>
                    </div>
                  )}

                  {normalizedStatus === 'PERLU_CEK_ADMIN' && (
                    <MotionButton
                      type="button"
                      disabled={isUpdating}
                      onClick={() =>
                        onUpdateStatus(order.order_code, 'STOK_HABIS_REFUND')
                      }
                      className="h-11 px-3.5 rounded-xl bg-red-50 border border-[#B91C1C]/30 text-xs font-semibold text-[#B91C1C] hover:bg-[#B91C1C] hover:text-white transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <span>Tandai Refund</span>
                    </MotionButton>
                  )}

                  {showCourierLink && (
                    <MotionLink
                      href={`/kurir/${encodeURIComponent(order.order_code)}`}
                      className="h-11 px-4 rounded-xl bg-[#E6F2EE] border border-[#003D29]/25 text-xs font-semibold text-[#003D29] hover:bg-[#003D29] hover:text-white transition-colors inline-flex items-center justify-center gap-1.5"
                    >
                      <Bike className="w-4 h-4" strokeWidth={1.5} />
                      <span>Mode Kurir</span>
                    </MotionLink>
                  )}

                  {normalizedStatus !== 'SELESAI' &&
                    normalizedStatus !== 'EXPIRED' &&
                    normalizedStatus !== 'DIBATALKAN' && (
                      <a
                        href={replaceRefundWaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`wa-replace-refund-${order.order_code}`}
                        className="h-11 px-3.5 rounded-xl bg-amber-50 border border-[#B45309]/30 text-xs font-semibold text-[#B45309] hover:bg-amber-100/80 transition-colors inline-flex items-center justify-center gap-1.5"
                      >
                        <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                        <span>Ganti Rasa / Refund</span>
                      </a>
                    )}

                  {isCod &&
                    onBlacklistCod &&
                    normalizedStatus !== 'DIBATALKAN' &&
                    normalizedStatus !== 'EXPIRED' && (
                      confirmBlacklistCode === order.order_code ? (
                        <div className="w-full rounded-xl bg-red-50 border border-[#B91C1C]/30 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-[#B91C1C] font-medium">
                            Tandai fiktif, batalkan order &amp; blokir COD untuk +{order.customer_phone}?
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmBlacklistCode(null)}
                              className="h-8 px-3 rounded-lg bg-white border border-[#E5E7EB] text-[#4B5563] font-medium cursor-pointer"
                            >
                              Batal
                            </button>
                            <button
                              type="button"
                              disabled={blacklistingOrderId === order.order_code}
                              onClick={async () => {
                                await onBlacklistCod(order);
                                setConfirmBlacklistCode(null);
                              }}
                              className="h-8 px-3 rounded-lg bg-[#B91C1C] text-white font-semibold hover:bg-[#991B1B] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              {blacklistingOrderId === order.order_code && (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              )}
                              <span>Ya, Tandai Fiktif</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmBlacklistCode(order.order_code)}
                          className="h-11 px-3.5 rounded-xl bg-white border border-[#B91C1C]/30 text-xs font-semibold text-[#B91C1C] hover:bg-red-50 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <ShieldBan className="w-4 h-4" strokeWidth={1.5} />
                          <span>Tandai Fiktif</span>
                        </button>
                      )
                    )}

                  {normalizedStatus === 'SELESAI' && (
                    <div className="w-full flex items-center justify-between text-xs text-[#003D29] bg-[#E6F2EE] border border-[#003D29]/25 rounded-xl px-3.5 py-2.5">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="w-4 h-4" strokeWidth={1.5} />
                        {isPickup
                          ? 'Pesanan selesai diambil di gerbang'
                          : 'Pesanan selesai diantar'}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-[#002B1D]">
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
