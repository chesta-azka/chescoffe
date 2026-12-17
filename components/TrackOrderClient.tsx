'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Bike,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Coffee,
  Copy,
  MessageCircle,
  Package,
  ReceiptText,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  doc,
  onSnapshot,
  Timestamp,
  type DocumentData,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { LiveTrackingMap } from '@/components/LiveTrackingMap';
import { formatRupiah } from '@/lib/cart-utils';
import { DEFAULT_STORE_SETTINGS } from '@/lib/seed-data';
import { formatOrderTimestamp } from '@/lib/admin-utils';
import {
  buildAdminSupportWhatsAppLink,
  getTrackingStepIndex,
  isCourierOnTheWay,
  isValidOrderCodeFormat,
  maskCustomerName,
  TRACKING_STEPS,
  type SanitizedTrackingItem,
} from '@/lib/tracking';
import {
  STAGGER_CONTAINER_VARIANTS,
  STAGGER_ITEM_VARIANTS,
} from '@/lib/motion';
import { MotionButton } from '@/components/ui/MotionButton';
import { TrackingPageSkeleton } from '@/components/ui/SkeletonShimmer';
import type { OrderStatus } from '@/types';

interface TrackOrderClientProps {
  orderCode: string;
}

/**
 * Strictly PII-free public tracking model.
 * Deliberately excludes customer_phone, customer_email, delivery_address, and delivery_landmark.
 */
interface PublicTrackedOrder {
  order_code: string;
  masked_customer_name: string;
  payment_method?: string;
  delivery_lat: number | null;
  delivery_lng: number | null;
  distance_km: number | null;
  subtotal: number;
  member_discount_amount: number;
  free_drink_discount_amount: number;
  delivery_fee: number;
  grand_total: number;
  status: OrderStatus;
  deliveryProofPhoto: string | null;
  items_summary: SanitizedTrackingItem[];
  created_at_ms: number;
  completed_at_ms: number | null;
}

function toMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (
    value &&
    typeof value === 'object' &&
    'seconds' in value &&
    typeof (value as { seconds: unknown }).seconds === 'number'
  ) {
    return (value as { seconds: number }).seconds * 1000;
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : Date.now();
  }
  return Date.now();
}

function mapSanitizedOrder(
  id: string,
  data: DocumentData
): PublicTrackedOrder {
  const rawItems = Array.isArray(data.items_summary) ? data.items_summary : [];
  const items: SanitizedTrackingItem[] = rawItems.map(
    (entry: Record<string, unknown>) => ({
      product_name: String(entry.product_name ?? 'Menu Chescoffe'),
      temperature: String(entry.temperature ?? 'Ice'),
      sugar_level: String(entry.sugar_level ?? 'Normal'),
      selected_addons: Array.isArray(entry.selected_addons)
        ? (entry.selected_addons as Array<{ label: string }>).map((a) => ({
            label: String(a?.label ?? ''),
          }))
        : [],
      quantity: Number(entry.quantity ?? 1),
      line_total: Number(entry.line_total ?? 0),
    })
  );

  // Always enforce masking even if reading from legacy orders/{orderCode} document
  const maskedName =
    typeof data.masked_customer_name === 'string' &&
    data.masked_customer_name.trim().length > 0
      ? data.masked_customer_name.trim()
      : maskCustomerName(
          typeof data.customer_name === 'string' ? data.customer_name : null
        );

  return {
    order_code: String(data.order_code ?? id),
    masked_customer_name: maskedName,
    payment_method:
      typeof data.payment_method === 'string' ? data.payment_method : undefined,
    delivery_lat:
      typeof data.delivery_lat === 'number' ? data.delivery_lat : null,
    delivery_lng:
      typeof data.delivery_lng === 'number' ? data.delivery_lng : null,
    distance_km: typeof data.distance_km === 'number' ? data.distance_km : null,
    subtotal: Number(data.subtotal ?? 0),
    member_discount_amount: Number(data.member_discount_amount ?? 0),
    free_drink_discount_amount: Number(data.free_drink_discount_amount ?? 0),
    delivery_fee: Number(data.delivery_fee ?? 0),
    grand_total: Number(data.grand_total ?? 0),
    status: (data.status as OrderStatus) ?? 'MENUNGGU',
    deliveryProofPhoto:
      typeof data.deliveryProofPhoto === 'string' &&
      data.deliveryProofPhoto.trim()
        ? data.deliveryProofPhoto.trim()
        : null,
    items_summary: items,
    created_at_ms:
      typeof data.created_at_ms === 'number' && Number.isFinite(data.created_at_ms)
        ? data.created_at_ms
        : toMs(data.created_at ?? data.updated_at),
    completed_at_ms:
      typeof data.completed_at_ms === 'number' &&
      Number.isFinite(data.completed_at_ms)
        ? data.completed_at_ms
        : data.completedAt
          ? toMs(data.completedAt)
          : data.status === 'SELESAI'
            ? toMs(data.updated_at)
            : null,
  };
}

export function TrackOrderClient({ orderCode }: TrackOrderClientProps) {
  const isCodeFormatValid = isValidOrderCodeFormat(orderCode);

  const [order, setOrder] = useState<PublicTrackedOrder | null>(null);
  const [loading, setLoading] = useState<boolean>(isCodeFormatValid);
  const [adminWhatsapp, setAdminWhatsapp] = useState(
    DEFAULT_STORE_SETTINGS.admin_whatsapp ?? '6281200000000'
  );
  const [copiedLink, setCopiedLink] = useState(false);

  // 1. Public real-time Firestore subscription on `public_tracking/{orderCode}` with zero-PII server fallback
  useEffect(() => {
    if (!isCodeFormatValid) {
      return;
    }

    let cancelled = false;
    let pollTimer: number | null = null;
    let unsubPublic: (() => void) | null = null;

    const fetchServerFallback = async (schedulePoll: boolean) => {
      try {
        const res = await fetch(`/api/track/${encodeURIComponent(orderCode)}`, {
          cache: 'no-store',
        });
        if (cancelled) return;
        if (res.ok) {
          const payload = (await res.json()) as {
            order?: PublicTrackedOrder;
          };
          if (payload.order && !cancelled) {
            setOrder(mapSanitizedOrder(orderCode, payload.order));
            setLoading(false);
            if (
              schedulePoll &&
              payload.order.status !== 'SELESAI' &&
              payload.order.status !== 'DIBATALKAN' &&
              pollTimer === null
            ) {
              pollTimer = window.setInterval(() => {
                void fetchServerFallback(false);
              }, 8000);
            }
            return;
          }
        }
      } catch {
        // Ignore transient network errors
      }
      if (!cancelled) {
        setOrder(null);
        setLoading(false);
      }
    };

    if (!db) {
      void fetchServerFallback(true);
      return () => {
        cancelled = true;
        if (pollTimer !== null) window.clearInterval(pollTimer);
      };
    }

    const activeDb = db;

    unsubPublic = onSnapshot(
      doc(activeDb, 'public_tracking', orderCode),
      (snap) => {
        if (snap.exists()) {
          if (pollTimer !== null) {
            window.clearInterval(pollTimer);
            pollTimer = null;
          }
          setOrder(mapSanitizedOrder(snap.id, snap.data()));
          setLoading(false);
        } else {
          void fetchServerFallback(true);
        }
      },
      () => {
        void fetchServerFallback(true);
      }
    );

    return () => {
      cancelled = true;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (unsubPublic) unsubPublic();
    };
  }, [orderCode, isCodeFormatValid]);

  // 2. Public subscription to store_settings/main for Admin WhatsApp support link
  useEffect(() => {
    if (!db) {
      return;
    }

    const unsubscribe = onSnapshot(
      doc(db, 'store_settings', 'main'),
      (snap) => {
        if (snap.exists()) {
          const wa = snap.data().admin_whatsapp;
          if (typeof wa === 'string' && wa.trim().length >= 8) {
            setAdminWhatsapp(wa.trim());
          }
        }
      },
      () => {}
    );

    return () => unsubscribe();
  }, []);

  const handleCopyTrackingLink = async () => {
    try {
      const shareUrl =
        typeof window !== 'undefined'
          ? window.location.href
          : `/track/${encodeURIComponent(orderCode)}`;
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Clipboard unavailable in restricted iframe contexts
    }
  };

  const activeStepIndex = order ? getTrackingStepIndex(order.status) : -1;
  const lastStepIndex = TRACKING_STEPS.length - 1;
  const isCourierLive = order ? isCourierOnTheWay(order.status) : false;
  const isCompleted = activeStepIndex === lastStepIndex;
  const adminWaUrl = buildAdminSupportWhatsAppLink(adminWhatsapp, orderCode);

  const renderStepIcon = (
    stepKey: (typeof TRACKING_STEPS)[number]['key'],
    isDone: boolean,
    isCurrent: boolean
  ) => {
    const iconColor = isDone || isCurrent ? 'text-white' : 'text-[#4B5563]';
    if (isDone) {
      return <Check className={`w-4 h-4 ${iconColor}`} strokeWidth={1.75} />;
    }
    switch (stepKey) {
      case 'MENUNGGU':
        return <Clock className={`w-4 h-4 ${iconColor}`} strokeWidth={1.5} />;
      case 'DITERIMA':
        return (
          <ReceiptText className={`w-4 h-4 ${iconColor}`} strokeWidth={1.5} />
        );
      case 'DIBUAT':
        return <Coffee className={`w-4 h-4 ${iconColor}`} strokeWidth={1.5} />;
      case 'DITERIMA_KURIR':
        return <Package className={`w-4 h-4 ${iconColor}`} strokeWidth={1.5} />;
      case 'KURIR_JALAN':
        return <Bike className={`w-4 h-4 ${iconColor}`} strokeWidth={1.5} />;
      case 'SELESAI':
        return (
          <CheckCircle2 className={`w-4 h-4 ${iconColor}`} strokeWidth={1.5} />
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#F9FAF8] text-[#111827] flex flex-col">
      {/* Responsive Top Header */}
      <header className="sticky top-0 z-40 h-16 bg-[#F9FAF8]/95 backdrop-blur-sm border-b border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              aria-label="Kembali ke beranda Chescoffe"
              className="w-9 h-9 rounded-xl bg-white border border-[#E5E7EB] text-[#111827] hover:border-[#006041]/40 transition-colors flex items-center justify-center shrink-0"
            >
              <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
            </Link>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#006041]">
                Lacak Pesanan Chescoffe
              </p>
              <h1 className="font-mono tabular-nums text-sm sm:text-base font-semibold text-[#111827] truncate">
                {orderCode}
              </h1>
            </div>
          </div>

          <MotionButton
            type="button"
            onClick={handleCopyTrackingLink}
            className="h-9 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#111827] hover:border-[#006041]/40 transition-colors inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#006041]" strokeWidth={1.5} />
                <span>Link Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Salin Link</span>
              </>
            )}
          </MotionButton>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {loading ? (
          <TrackingPageSkeleton />
        ) : !order ? (
          /* Generic Anti-OSINT Not Found State (zero Firebase/system error leaks) */
          <section className="max-w-md mx-auto my-8 bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center space-y-3.5 shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-[#E6F2EE] text-[#006041] flex items-center justify-center mx-auto">
              <Coffee className="w-5 h-5" strokeWidth={1.5} />
            </div>
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#111827]">
              Pesanan tidak ditemukan
            </h2>
            <p className="text-xs text-[#4B5563] leading-relaxed">
              Periksa kembali kode pesanan Anda atau hubungi Admin Chescoffe
              jika memerlukan bantuan.
            </p>
            <div className="pt-2 flex flex-col gap-2.5">
              <a
                href={adminWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-11 rounded-xl bg-[#006041] text-white text-xs font-semibold hover:bg-[#004B32] transition-colors flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" strokeWidth={1.5} />
                <span>Hubungi Admin WA</span>
              </a>
              <Link
                href="/menu"
                className="w-full h-11 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#111827] hover:border-[#006041]/40 transition-colors flex items-center justify-center"
              >
                Pesan Kopi Sekarang
              </Link>
            </div>
          </section>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            {/* LEFT COLUMN (5 cols on Desktop): 6-Step Stepper, Proof Photo, Masked Summary */}
            <div className="lg:col-span-5 space-y-5 order-2 lg:order-1">
              {activeStepIndex === -2 && (
                <div className="bg-white border border-[#B91C1C]/40 rounded-2xl p-4 flex items-start gap-3">
                  <XCircle
                    className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5"
                    strokeWidth={1.5}
                  />
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-[#B91C1C]">
                      Pesanan Dibatalkan
                    </p>
                    <p className="text-xs text-[#4B5563] leading-relaxed">
                      Pesanan ini telah dibatalkan. Hubungi Admin Chescoffe jika
                      membutuhkan bantuan lebih lanjut.
                    </p>
                  </div>
                </div>
              )}

              {/* Realtime 6-Step Status Stepper */}
              <section
                aria-labelledby="status-stepper-heading"
                className="bg-white border border-[#E5E7EB] rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs"
              >
                <div className="flex items-baseline justify-between gap-2 pb-3.5 border-b border-[#E5E7EB]">
                  <h2
                    id="status-stepper-heading"
                    className="text-sm font-semibold tracking-[-0.02em] text-[#111827]"
                  >
                    Status Pesanan Realtime
                  </h2>
                  <span className="font-mono tabular-nums text-[11px] text-[#4B5563]">
                    {formatOrderTimestamp(order.created_at_ms)}
                  </span>
                </div>

                <motion.ol
                  variants={STAGGER_CONTAINER_VARIANTS}
                  initial="hidden"
                  animate="visible"
                  className="space-y-0"
                >
                  {TRACKING_STEPS.map((step, index) => {
                    const isDone =
                      activeStepIndex > index ||
                      activeStepIndex === lastStepIndex;
                    const isCurrent =
                      activeStepIndex === index &&
                      activeStepIndex !== lastStepIndex;
                    const isLast = index === lastStepIndex;

                    return (
                      <motion.li
                        key={step.key}
                        variants={STAGGER_ITEM_VARIANTS}
                        className="relative flex gap-3.5 pb-5 last:pb-0"
                      >
                        {!isLast && (
                          <span
                            aria-hidden="true"
                            className={`absolute left-4 top-8 -bottom-0.5 w-px ${
                              isDone ? 'bg-[#006041]' : 'bg-[#E5E7EB]'
                            }`}
                          />
                        )}

                        <div
                          className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                            isDone
                              ? 'bg-[#006041] border-[#006041]'
                              : isCurrent
                                ? 'bg-[#004B32] border-[#004B32]'
                                : 'bg-[#F9FAF8] border-[#E5E7EB]'
                          }`}
                        >
                          {renderStepIcon(step.key, isDone, isCurrent)}
                        </div>

                        <div className="pt-0.5 min-w-0">
                          <div className="flex items-center gap-2">
                            <p
                              className={`text-sm font-semibold tracking-[-0.02em] ${
                                isDone || isCurrent
                                  ? 'text-[#111827]'
                                  : 'text-[#4B5563]'
                              }`}
                            >
                              {step.title}
                            </p>
                            {isCurrent && (
                              <span className="inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-[#E6F2EE] text-[#006041]">
                                Sekarang
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-[#4B5563] leading-relaxed">
                            {step.subtitle}
                          </p>
                        </div>
                      </motion.li>
                    );
                  })}
                </motion.ol>
              </section>

              {/* "Pesanan Telah Sampai" Arrival Proof Photo Card */}
              {isCompleted && order.deliveryProofPhoto && (
                <section className="bg-white border border-[#006041]/30 rounded-2xl p-5 space-y-3.5 shadow-xs">
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E5E7EB]">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-[#E6F2EE] text-[#006041] flex items-center justify-center shrink-0">
                        <Camera className="w-4 h-4" strokeWidth={1.5} />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-[#111827]">
                          Pesanan Telah Sampai
                        </h3>
                        <p className="text-[11px] text-[#4B5563]">
                          Foto bukti serah terima dari kurir Chescoffe
                        </p>
                      </div>
                    </div>
                    {order.completed_at_ms && (
                      <span className="font-mono tabular-nums text-[11px] font-medium px-2.5 py-1 rounded-lg bg-[#E6F2EE] text-[#006041] shrink-0">
                        {formatOrderTimestamp(order.completed_at_ms)}
                      </span>
                    )}
                  </div>
                  <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F9FAF8]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={order.deliveryProofPhoto}
                      alt={`Bukti pengantaran pesanan ${order.order_code}`}
                      className="w-full max-h-64 object-cover"
                    />
                  </div>
                </section>
              )}

              {/* Sanitized Order Summary (ZERO PII: masked customer name only) */}
              <section
                aria-labelledby="order-summary-heading"
                className="bg-white border border-[#E5E7EB] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5E7EB]">
                  <h2
                    id="order-summary-heading"
                    className="text-sm font-semibold tracking-[-0.02em] text-[#111827]"
                  >
                    Ringkasan Item
                  </h2>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#006041]">
                    <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Privasi Terlindungi</span>
                  </span>
                </div>

                {/* Masked Recipient Row ONLY — zero phone, email, or house address */}
                <div className="rounded-xl bg-[#F9FAF8] border border-[#E5E7EB] px-3.5 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <UserCheck
                      className="w-4 h-4 text-[#006041] shrink-0"
                      strokeWidth={1.5}
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#4B5563]">Penerima</p>
                      <p className="text-xs font-semibold text-[#111827] truncate">
                        {order.masked_customer_name}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-[#4B5563] shrink-0">
                    {order.order_code}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {order.items_summary.map((item, idx) => {
                    const options = [
                      item.temperature,
                      item.sugar_level,
                      ...(item.selected_addons ?? []).map((a) => a.label),
                    ].filter(Boolean);

                    return (
                      <div
                        key={`${order.order_code}-item-${idx}`}
                        className="flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-medium text-[#111827]">
                            <span className="font-mono tabular-nums mr-1.5">
                              {item.quantity}x
                            </span>
                            {item.product_name}
                          </p>
                          {options.length > 0 && (
                            <p className="text-[11px] text-[#4B5563]">
                              {options.join(' · ')}
                            </p>
                          )}
                        </div>
                        <span className="font-mono tabular-nums text-[#111827] whitespace-nowrap shrink-0">
                          {formatRupiah(item.line_total)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-3 border-t border-[#E5E7EB] space-y-1.5 text-xs">
                  <div className="flex justify-between text-[#4B5563]">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums text-[#111827]">
                      {formatRupiah(order.subtotal)}
                    </span>
                  </div>
                  {order.member_discount_amount > 0 && (
                    <div className="flex justify-between text-[#006041]">
                      <span>Diskon Member 10%</span>
                      <span className="font-mono tabular-nums">
                        -{formatRupiah(order.member_discount_amount)}
                      </span>
                    </div>
                  )}
                  {order.free_drink_discount_amount > 0 && (
                    <div className="flex justify-between text-[#006041]">
                      <span>Voucher Kopi Gratis</span>
                      <span className="font-mono tabular-nums">
                        -{formatRupiah(order.free_drink_discount_amount)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#4B5563]">
                    <span>Ongkos Kirim</span>
                    <span className="font-mono tabular-nums text-[#111827]">
                      {formatRupiah(order.delivery_fee)}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-[#E5E7EB] flex justify-between items-baseline text-sm font-semibold text-[#111827]">
                    <span>
                      {order.payment_method === 'cod'
                        ? 'Total Bayar (COD)'
                        : 'Total Bayar'}
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatRupiah(order.grand_total)}
                    </span>
                  </div>
                </div>
              </section>

              {/* Support CTA with strict rel="noopener noreferrer" */}
              <a
                href={adminWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-12 rounded-xl bg-[#E6F2EE] border border-[#006041]/25 text-xs font-semibold text-[#006041] hover:bg-[#006041] hover:text-white transition-colors flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" strokeWidth={1.5} />
                <span>Hubungi Admin WA</span>
              </a>
            </div>

            {/* RIGHT COLUMN (7 cols on Desktop, sticky top-24; TOP on Mobile during KURIR_JALAN) */}
            <div
              className={`lg:col-span-7 lg:sticky lg:top-24 ${
                isCourierLive ? 'order-1 lg:order-2' : 'order-2 lg:order-2'
              }`}
            >
              <LiveTrackingMap
                orderCode={order.order_code}
                customerLat={order.delivery_lat}
                customerLng={order.delivery_lng}
                isLiveActive={isCourierLive}
                isCompleted={isCompleted}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
