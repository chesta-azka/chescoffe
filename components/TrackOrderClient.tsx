'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Bike,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Coffee,
  Copy,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  PackageCheck,
  ReceiptText,
  Send,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Star,
  Store,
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
import { useAuth } from '@/context/AuthContext';
import { useUI } from '@/context/UIContext';
import { BuyerAppShell } from '@/components/BuyerAppShell';
import { LiveTrackingMap } from '@/components/LiveTrackingMap';
import { formatRupiah } from '@/lib/cart-utils';
import { DEFAULT_STORE_SETTINGS } from '@/lib/seed-data';
import { DEFAULT_PICKUP_GATE } from '@/lib/deliveryRules';
import { formatOrderTimestamp } from '@/lib/admin-utils';
import {
  buildAdminSupportWhatsAppLink,
  buildGoogleMapsNavigationLink,
  buildPickupGateWhatsAppLink,
  buildWhatsAppSaveTrackingLink,
  getTrackingStepIndex,
  isCourierOnTheWay,
  isValidOrderCodeFormat,
  maskCustomerName,
  PICKUP_TRACKING_STEPS,
  TRACKING_STEPS,
  type SanitizedTrackingItem,
  type TrackingStepDefinition,
} from '@/lib/tracking';
import {
  STAGGER_CONTAINER_VARIANTS,
  STAGGER_ITEM_VARIANTS,
} from '@/lib/motion';
import { computeSafeEtaRange } from '@/lib/eta';
import {
  LIVE_ACTIVITY_STEPS,
  resolveLiveActivityPhase,
} from '@/lib/tracking-phases';
import { updateOrderHistoryStatus } from '@/lib/order-history';
import { MAX_REVIEW_COMMENT_LENGTH } from '@/lib/reviews';
import { MotionButton } from '@/components/ui/MotionButton';
import { TrackingPageSkeleton } from '@/components/ui/SkeletonShimmer';
import type { OrderStatus, PublicCustomerReview } from '@/types';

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
  fulfillment_type: 'delivery' | 'pickup';
  separate_ice: boolean;
  payment_method?: string;
  delivery_lat: number | null;
  delivery_lng: number | null;
  distance_km: number | null;
  travel_duration_seconds?: number | null;
  subtotal: number;
  member_discount_amount: number;
  free_drink_discount_amount: number;
  voucher_code: string | null;
  voucher_discount_amount: number;
  first_buyer_promo_amount: number;
  delivery_fee: number;
  grand_total: number;
  status: OrderStatus;
  deliveryProofPhoto: string | null;
  items_summary: SanitizedTrackingItem[];
  created_at_ms: number;
  stage_timestamp_ms: number | null;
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
      variant_id:
        typeof entry.variant_id === 'string' ? entry.variant_id : undefined,
      variant_label:
        typeof entry.variant_label === 'string'
          ? entry.variant_label
          : undefined,
      temperature: String(entry.temperature ?? 'Ice'),
      sugar_level: String(entry.sugar_level ?? 'Normal Sugar'),
      ice_level:
        typeof entry.ice_level === 'string' && entry.ice_level.trim()
          ? entry.ice_level.trim()
          : undefined,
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

  const fulfillmentType: 'delivery' | 'pickup' =
    data.fulfillment_type === 'pickup' ? 'pickup' : 'delivery';

  return {
    order_code: String(data.order_code ?? id),
    masked_customer_name: maskedName,
    fulfillment_type: fulfillmentType,
    separate_ice: Boolean(data.separate_ice),
    payment_method:
      typeof data.payment_method === 'string' ? data.payment_method : undefined,
    delivery_lat:
      typeof data.delivery_lat === 'number' ? data.delivery_lat : null,
    delivery_lng:
      typeof data.delivery_lng === 'number' ? data.delivery_lng : null,
    distance_km: typeof data.distance_km === 'number' ? data.distance_km : null,
    travel_duration_seconds:
      typeof data.travel_duration_seconds === 'number'
        ? data.travel_duration_seconds
        : null,
    subtotal: Number(data.subtotal ?? 0),
    member_discount_amount: Number(data.member_discount_amount ?? 0),
    free_drink_discount_amount: Number(data.free_drink_discount_amount ?? 0),
    voucher_code:
      typeof data.voucher_code === 'string' && data.voucher_code.trim()
        ? data.voucher_code.trim()
        : null,
    voucher_discount_amount: Number(data.voucher_discount_amount ?? 0),
    first_buyer_promo_amount: Number(data.first_buyer_promo_amount ?? 0),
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
    stage_timestamp_ms:
      typeof data.stageTimestamp === 'number' && Number.isFinite(data.stageTimestamp)
        ? data.stageTimestamp
        : typeof data.updatedAt === 'number' && Number.isFinite(data.updatedAt)
          ? data.updatedAt
          : data.updated_at
            ? toMs(data.updated_at)
            : null,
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
  const { user, getIdToken } = useAuth();
  const { showToast } = useUI();

  const [order, setOrder] = useState<PublicTrackedOrder | null>(null);
  const [loading, setLoading] = useState<boolean>(isCodeFormatValid);
  const [adminWhatsapp, setAdminWhatsapp] = useState(
    DEFAULT_STORE_SETTINGS.admin_whatsapp ?? '6281200000000'
  );
  const [pickupGate, setPickupGate] = useState(DEFAULT_PICKUP_GATE);
  const [copiedLink, setCopiedLink] = useState(false);
  const [liveClockMs, setLiveClockMs] = useState<number>(0);

  useEffect(() => {
    const initTimer = window.setTimeout(() => setLiveClockMs(Date.now()), 0);
    const interval = window.setInterval(() => {
      setLiveClockMs(Date.now());
    }, 30_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, []);

  const shareTrackingUrl = useSyncExternalStore(
    () => () => {},
    () => window.location.href,
    () => `/track/${encodeURIComponent(orderCode)}`
  );
  const saveTrackingWaUrl = buildWhatsAppSaveTrackingLink(
    shareTrackingUrl,
    orderCode
  );

  // Customer Rating & Review state (visible once order is SELESAI)
  const [existingReview, setExistingReview] =
    useState<PublicCustomerReview | null>(null);
  const [reviewChecked, setReviewChecked] = useState(false);
  const [selectedRating, setSelectedRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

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
              payload.order.status !== 'EXPIRED' &&
              payload.order.status !== 'STOK_HABIS_REFUND' &&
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

  // 2. Public subscription to store_settings/main for Admin WhatsApp & Pick-Up Gate
  useEffect(() => {
    if (!db) {
      return;
    }

    const unsubscribe = onSnapshot(
      doc(db, 'store_settings', 'main'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          const wa = data.admin_whatsapp;
          if (typeof wa === 'string' && wa.trim().length >= 8) {
            setAdminWhatsapp(wa.trim());
          }
          setPickupGate({
            name:
              typeof data.pickup_gate_name === 'string' &&
              data.pickup_gate_name.trim()
                ? data.pickup_gate_name.trim()
                : DEFAULT_PICKUP_GATE.name,
            lat:
              typeof data.pickup_gate_lat === 'number'
                ? data.pickup_gate_lat
                : DEFAULT_PICKUP_GATE.lat,
            lng:
              typeof data.pickup_gate_lng === 'number'
                ? data.pickup_gate_lng
                : DEFAULT_PICKUP_GATE.lng,
          });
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
      showToast('Link pelacakan disalin ke clipboard', 'success');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Clipboard unavailable in restricted iframe contexts
    }
  };

  const trackingSteps =
    order?.fulfillment_type === 'pickup'
      ? PICKUP_TRACKING_STEPS
      : TRACKING_STEPS;
  const activeStepIndex = order
    ? getTrackingStepIndex(order.status, order.fulfillment_type)
    : -1;
  const lastStepIndex = trackingSteps.length - 1;
  const isCourierLive =
    order && order.fulfillment_type !== 'pickup'
      ? isCourierOnTheWay(order.status)
      : false;
  const isPickupReady =
    order?.fulfillment_type === 'pickup' && order.status === 'SIAP_DIAMBIL';
  const isCompleted = activeStepIndex === lastStepIndex;
  const adminWaUrl = buildAdminSupportWhatsAppLink(adminWhatsapp, orderCode);
  const pickupGateWaUrl = buildPickupGateWhatsAppLink(adminWhatsapp, orderCode);
  const pickupGateMapsUrl = buildGoogleMapsNavigationLink(
    pickupGate.lat,
    pickupGate.lng
  );
  const livePhaseState = order
    ? resolveLiveActivityPhase({
        status: order.status,
        fulfillmentType: order.fulfillment_type,
        stageTimestampMs: order.stage_timestamp_ms ?? order.created_at_ms,
        nowMs: liveClockMs,
      })
    : null;
  const safeEta = order
    ? computeSafeEtaRange({
        fulfillmentType: order.fulfillment_type,
        status: order.status,
        durationSeconds: order.travel_duration_seconds,
        distanceKm: order.distance_km,
      })
    : null;

  // Sync latest tracking status into localStorage chescoffe_order_history
  useEffect(() => {
    if (!order?.status) return;
    updateOrderHistoryStatus(order.order_code, order.status);
    window.dispatchEvent(new Event('chescoffe:order-history-updated'));
  }, [order?.order_code, order?.status]);

  // Fetch existing review when order reaches SELESAI
  useEffect(() => {
    if (!isCompleted || !isCodeFormatValid) return;
    let cancelled = false;
    const loadExistingReview = async () => {
      try {
        const res = await fetch(
          `/api/reviews?orderCode=${encodeURIComponent(orderCode)}`,
          { cache: 'no-store' }
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          review?: PublicCustomerReview | null;
        };
        if (!cancelled) {
          setExistingReview(data.review ?? null);
          setReviewChecked(true);
        }
      } catch {
        if (!cancelled) setReviewChecked(true);
      }
    };
    void loadExistingReview();
    return () => {
      cancelled = true;
    };
  }, [isCompleted, isCodeFormatValid, orderCode]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError(null);
    const trimmedComment = reviewComment.trim();
    if (trimmedComment.length < 3) {
      setReviewError('Tulis ulasan singkat minimal 3 karakter.');
      return;
    }

    setSubmittingReview(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (user) {
        const token = await getIdToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          orderCode,
          rating: selectedRating,
          comment: trimmedComment,
        }),
      });
      const data = (await res.json()) as {
        review?: PublicCustomerReview;
        error?: string;
      };
      if (!res.ok || !data.review) {
        setReviewError(
          data.error || 'Gagal mengirim ulasan. Coba beberapa saat lagi.'
        );
        return;
      }
      setExistingReview(data.review);
      setReviewComment('');
      showToast('Terima kasih! Ulasanmu berhasil dikirim', 'success');
    } catch {
      setReviewError('Jaringan terputus saat mengirim ulasan. Coba lagi.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const renderStepIcon = (
    stepKey: TrackingStepDefinition['key'],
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
      case 'SIAP_DIAMBIL':
        return <Store className={`w-4 h-4 ${iconColor}`} strokeWidth={1.5} />;
      case 'SIAP_ANTAR':
      case 'DITERIMA_KURIR':
        return <PackageCheck className={`w-4 h-4 ${iconColor}`} strokeWidth={1.5} />;
      case 'KURIR_JALAN':
        return <Bike className={`w-4 h-4 ${iconColor}`} strokeWidth={1.5} />;
      case 'SELESAI':
        return (
          <CheckCircle2 className={`w-4 h-4 ${iconColor}`} strokeWidth={1.5} />
        );
    }
  };

  return (
    <BuyerAppShell
      mode="subpage"
      title={orderCode}
      subtitle="Lacak Pesanan"
      backHref="/orders"
      desktopWidth="wide"
      bottomPaddingClass="pb-36"
      rightAction={
        <div className="flex items-center gap-2 shrink-0">
          <a
            href={saveTrackingWaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex h-9 px-3.5 rounded-full bg-[#E6F2EE]/90 border border-[#003D29]/20 text-xs font-semibold text-[#003D29] hover:bg-[#003D29] hover:text-white transition-colors items-center gap-1.5"
          >
            <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Simpan ke WA</span>
          </a>

          <MotionButton
            type="button"
            onClick={handleCopyTrackingLink}
            className="h-9 px-3.5 rounded-full bg-white/85 border border-black/8 text-xs font-semibold text-[#0A1410] hover:border-[#003D29]/40 transition-colors inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#003D29]" strokeWidth={2} />
                <span>Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Salin Link</span>
              </>
            )}
          </MotionButton>
        </div>
      }
    >
      <div className="w-full">
        {loading ? (
          <TrackingPageSkeleton />
        ) : !order ? (
          /* Generic Anti-OSINT Not Found State (zero Firebase/system error leaks) */
          <section className="max-w-md mx-auto my-8 bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center space-y-3.5 shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center mx-auto">
              <Coffee className="w-5 h-5" strokeWidth={1.5} />
            </div>
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#0A1410]">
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
                className="w-full h-11 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" strokeWidth={1.5} />
                <span>Hubungi Admin WA</span>
              </a>
              <Link
                href="/menu"
                className="w-full h-11 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors flex items-center justify-center"
              >
                Pesan Kopi Sekarang
              </Link>
            </div>
          </section>
        ) : (
          <div className="space-y-6">
            {/* 4-Phase Apple Live Activities Dynamic Tracker Card (Glass-Forest) */}
            {livePhaseState && livePhaseState.phase >= 0 && (
              <section
                aria-label="Live Activities status pesanan"
                data-testid="live-activities-tracker-card"
                data-phase={String(livePhaseState.phase)}
                className="relative overflow-hidden rounded-[28px] glass-forest text-white p-5 sm:p-6 space-y-5"
              >
                {/* Subtle Celebration Confetti Dots on Phase 3 (SELESAI) */}
                {livePhaseState.showCelebration && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 overflow-hidden"
                  >
                    {[
                      { left: '12%', delay: 0, color: 'bg-emerald-300' },
                      { left: '28%', delay: 0.15, color: 'bg-amber-300' },
                      { left: '48%', delay: 0.08, color: 'bg-white' },
                      { left: '68%', delay: 0.22, color: 'bg-emerald-200' },
                      { left: '84%', delay: 0.12, color: 'bg-amber-200' },
                    ].map((dot, idx) => (
                      <motion.span
                        key={idx}
                        initial={{ y: -12, opacity: 0, scale: 0.6 }}
                        animate={{
                          y: [0, 38, 64],
                          opacity: [0, 0.95, 0],
                          scale: [0.7, 1.15, 0.7],
                        }}
                        transition={{
                          duration: 2.2,
                          delay: dot.delay,
                          repeat: 2,
                          ease: 'easeOut',
                        }}
                        style={{ left: dot.left }}
                        className={`absolute top-2 w-2 h-2 rounded-full ${dot.color}`}
                      />
                    ))}
                  </div>
                )}

                <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 border border-white/20 text-[11px] font-bold text-[#E6F2EE]">
                      {livePhaseState.phase === 3 ? (
                        <Sparkles className="w-3.5 h-3.5 text-amber-300" strokeWidth={2} />
                      ) : (
                        <span className="relative flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75" />
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                        </span>
                      )}
                      <span>{livePhaseState.badgeLabel}</span>
                    </div>

                    <h2 className="text-lg sm:text-xl font-bold tracking-[-0.02em] text-white leading-snug">
                      {livePhaseState.headline}
                    </h2>
                    <p className="text-xs sm:text-[13px] text-white/85 leading-relaxed max-w-2xl">
                      {livePhaseState.description}
                    </p>
                  </div>

                  {safeEta && livePhaseState.phase < 3 && (
                    <div
                      data-testid="live-activities-eta-pill"
                      className="rounded-2xl bg-white/15 border border-white/25 px-3.5 py-2 text-right shrink-0"
                    >
                      <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#E6F2EE]/80">
                        Estimasi Tiba
                      </p>
                      <p className="font-mono tabular-nums text-sm font-bold text-white mt-0.5">
                        {safeEta.shortLabel}
                      </p>
                    </div>
                  )}
                </div>

                {/* Brief Celebratory Banner when Courier Picks Up Order (Phase 2) */}
                {livePhaseState.pickedUpBanner && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="relative z-10 rounded-2xl bg-emerald-400/20 border border-emerald-300/35 px-3.5 py-2.5 flex items-center gap-2 text-xs font-bold text-emerald-100"
                  >
                    <Bike className="w-4 h-4 text-emerald-300 shrink-0" strokeWidth={2} />
                    <span>{livePhaseState.pickedUpBanner}</span>
                  </motion.div>
                )}

                {/* 4 Horizontal Apple Live Activities Steps + Flowing Shimmer Progress Bar */}
                <div className="relative z-10 space-y-3">
                  <div className="h-2 rounded-full bg-white/15 overflow-hidden">
                    <motion.div
                      initial={false}
                      animate={{ width: `${livePhaseState.progressPercent}%` }}
                      transition={{ type: 'spring', stiffness: 220, damping: 26 }}
                      className={`h-full rounded-full bg-gradient-to-r from-[#E6F2EE] via-emerald-300 to-white ${
                        livePhaseState.phase < 3 ? 'chescoffe-live-bar' : ''
                      }`}
                    />
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {LIVE_ACTIVITY_STEPS.map((step) => {
                      const isDone = livePhaseState.phase > step.phase;
                      const isCurrent = livePhaseState.phase === step.phase;
                      const StepIcon =
                        step.phase === 0
                          ? Coffee
                          : step.phase === 1
                            ? PackageCheck
                            : step.phase === 2
                              ? Bike
                              : CheckCircle2;

                      return (
                        <div
                          key={step.phase}
                          className="flex flex-col items-center text-center gap-1.5"
                        >
                          <div
                            className={`w-9 h-9 rounded-full flex items-center justify-center transition-all ${
                              isCurrent
                                ? 'bg-white text-[#003D29] shadow-[0_6px_18px_rgba(255,255,255,0.35)] scale-105'
                                : isDone
                                  ? 'bg-emerald-400/30 border border-emerald-300/50 text-white'
                                  : 'bg-white/10 border border-white/15 text-white/50'
                            }`}
                          >
                            <StepIcon
                              className={`w-4 h-4 ${
                                isCurrent && step.phase === 0
                                  ? 'animate-pulse'
                                  : ''
                              }`}
                              strokeWidth={isCurrent ? 2.2 : 1.75}
                            />
                          </div>
                          <span
                            className={`text-[10px] sm:text-[11px] leading-tight ${
                              isCurrent
                                ? 'font-bold text-white'
                                : isDone
                                  ? 'font-semibold text-[#E6F2EE]'
                                  : 'font-medium text-white/55'
                            }`}
                          >
                            {order.fulfillment_type === 'pickup'
                              ? step.pickupShortLabel
                              : step.shortLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            {/* LEFT COLUMN (5 cols on Desktop): Stepper, Proof Photo, Rating Card, Masked Summary */}
            <div className="lg:col-span-5 space-y-5 order-2 lg:order-1">
              {order.status === 'PERLU_CEK_ADMIN' && (
                <div
                  role="status"
                  className="bg-amber-50 border border-[#B45309]/35 rounded-2xl p-4 flex items-start gap-3"
                >
                  <AlertTriangle
                    className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5"
                    strokeWidth={1.5}
                  />
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-[#B45309]">
                      Pembayaran Sedang Diverifikasi Admin
                    </p>
                    <p className="text-xs text-[#4B5563] leading-relaxed">
                      Pembayaran diterima setelah batas waktu kunci stok. Admin
                      sedang memeriksa ketersediaan stok atau memproses bantuan
                      refund.
                    </p>
                  </div>
                </div>
              )}

              {order.status === 'EXPIRED' && (
                <div
                  role="alert"
                  className="bg-white border border-[#B91C1C]/40 rounded-2xl p-4 flex items-start gap-3"
                >
                  <Clock
                    className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5"
                    strokeWidth={1.5}
                  />
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-[#B91C1C]">
                      Waktu Pembayaran Habis (Expired)
                    </p>
                    <p className="text-xs text-[#4B5563] leading-relaxed">
                      Batas waktu pembayaran QRIS telah berakhir sehingga stok
                      dikembalikan otomatis. Silakan buat pesanan baru.
                    </p>
                  </div>
                </div>
              )}

              {order.status === 'STOK_HABIS_REFUND' && (
                <div
                  role="alert"
                  className="bg-[#FEF2F2] border border-[#B91C1C]/40 rounded-2xl p-4 flex items-start gap-3"
                >
                  <XCircle
                    className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5"
                    strokeWidth={1.5}
                  />
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-[#B91C1C]">
                      Stok Habis — Dalam Proses Refund
                    </p>
                    <p className="text-xs text-[#4B5563] leading-relaxed">
                      Mohon maaf, stok menu habis saat pembayaran terkonfirmasi.
                      Hubungi Admin WA untuk percepatan pengembalian dana Anda.
                    </p>
                  </div>
                </div>
              )}

              {activeStepIndex === -2 &&
                order.status !== 'EXPIRED' &&
                order.status !== 'STOK_HABIS_REFUND' && (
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
                    className="text-sm font-semibold tracking-[-0.02em] text-[#0A1410]"
                  >
                    Status Pesanan Realtime
                  </h2>
                  <span className="font-mono tabular-nums text-[11px] text-[#4B5563]">
                    {formatOrderTimestamp(order.created_at_ms)}
                  </span>
                </div>

                {activeStepIndex >= 0 && activeStepIndex < lastStepIndex && (
                  <div
                    data-testid="tracking-safe-eta-banner"
                    className="rounded-xl bg-[#E6F2EE] border border-[#003D29]/15 px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#003D29]">
                      <Clock className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                      <span className="font-mono tabular-nums">
                        {
                          computeSafeEtaRange({
                            fulfillmentType: order.fulfillment_type,
                            status: order.status,
                            durationSeconds: order.travel_duration_seconds,
                            distanceKm: order.distance_km,
                          }).label
                        }
                      </span>
                    </div>
                  </div>
                )}

                <motion.ol
                  variants={STAGGER_CONTAINER_VARIANTS}
                  initial="hidden"
                  animate="visible"
                  className="space-y-0"
                >
                  {trackingSteps.map((step, index) => {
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
                              isDone ? 'bg-[#003D29]' : 'bg-[#E5E7EB]'
                            }`}
                          />
                        )}

                        <div
                          className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                            isDone
                              ? 'bg-[#003D29] border-[#003D29]'
                              : isCurrent
                                ? 'bg-[#002B1D] border-[#002B1D]'
                                : 'bg-[#F5F7F6] border-[#E5E7EB]'
                          }`}
                        >
                          {renderStepIcon(step.key, isDone, isCurrent)}
                        </div>

                        <div className="pt-0.5 min-w-0">
                          <div className="flex items-center gap-2">
                            <p
                              className={`text-sm font-semibold tracking-[-0.02em] ${
                                isDone || isCurrent
                                  ? 'text-[#0A1410]'
                                  : 'text-[#4B5563]'
                              }`}
                            >
                              {step.title}
                            </p>
                            {isCurrent && (
                              <span className="inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-[#E6F2EE] text-[#003D29]">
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
                <section className="bg-white border border-[#003D29]/30 rounded-2xl p-5 space-y-3.5 shadow-xs">
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E5E7EB]">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center shrink-0">
                        <Camera className="w-4 h-4" strokeWidth={1.5} />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-[#0A1410]">
                          Pesanan Telah Sampai
                        </h3>
                        <p className="text-[11px] text-[#4B5563]">
                          Foto bukti serah terima dari kurir Chescoffe
                        </p>
                      </div>
                    </div>
                    {order.completed_at_ms && (
                      <span className="font-mono tabular-nums text-[11px] font-medium px-2.5 py-1 rounded-lg bg-[#E6F2EE] text-[#003D29] shrink-0">
                        {formatOrderTimestamp(order.completed_at_ms)}
                      </span>
                    )}
                  </div>
                  <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F5F7F6]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={order.deliveryProofPhoto}
                      alt={`Bukti pengantaran pesanan ${order.order_code}`}
                      className="w-full max-h-64 object-cover"
                    />
                  </div>
                </section>
              )}

              {/* "Beri Rating & Ulasan" Card for SELESAI orders */}
              {isCompleted && reviewChecked && (
                <section
                  aria-labelledby="review-card-heading"
                  className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5E7EB]">
                    <div>
                      <h3
                        id="review-card-heading"
                        className="text-sm font-semibold text-[#0A1410]"
                      >
                        {existingReview
                          ? 'Terima Kasih atas Ulasanmu!'
                          : 'Beri Rating & Ulasan'}
                      </h3>
                      <p className="text-[11px] text-[#4B5563]">
                        {existingReview
                          ? 'Ulasanmu tampil di halaman katalog Chescoffe'
                          : 'Bagaimana rasa kopi dan layanan antar Chescoffe hari ini?'}
                      </p>
                    </div>
                    <span className="w-8 h-8 rounded-xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center shrink-0">
                      <Star className="w-4 h-4 fill-[#003D29]" strokeWidth={1.5} />
                    </span>
                  </div>

                  {existingReview ? (
                    <div className="rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] p-4 space-y-2">
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`w-4 h-4 ${
                              star <= existingReview.rating
                                ? 'text-[#003D29] fill-[#003D29]'
                                : 'text-[#D1D5DB]'
                            }`}
                            strokeWidth={1.5}
                          />
                        ))}
                      </div>
                      <p className="text-xs text-[#0A1410] leading-relaxed">
                        &ldquo;{existingReview.comment}&rdquo;
                      </p>
                    </div>
                  ) : (
                    <form onSubmit={handleSubmitReview} className="space-y-3.5">
                      <div className="flex items-center gap-1.5">
                        {[1, 2, 3, 4, 5].map((star) => {
                          const active = star <= selectedRating;
                          return (
                            <motion.button
                              key={star}
                              type="button"
                              whileTap={{ scale: 0.88 }}
                              transition={{
                                type: 'spring',
                                stiffness: 450,
                                damping: 24,
                              }}
                              onClick={() => setSelectedRating(star)}
                              aria-label={`Beri ${star} bintang`}
                              className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#E6F2EE] border-[#003D29] text-[#003D29]'
                                  : 'bg-[#F5F7F6] border-[#E5E7EB] text-[#9CA3AF]'
                              }`}
                            >
                              <Star
                                className={`w-5 h-5 ${
                                  active ? 'fill-[#003D29]' : ''
                                }`}
                                strokeWidth={1.5}
                              />
                            </motion.button>
                          );
                        })}
                        <span className="ml-2 font-mono tabular-nums text-xs font-semibold text-[#003D29]">
                          {selectedRating}/5
                        </span>
                      </div>

                      <div>
                        <textarea
                          rows={3}
                          value={reviewComment}
                          onChange={(e) => setReviewComment(e.target.value)}
                          maxLength={MAX_REVIEW_COMMENT_LENGTH}
                          placeholder="Ceritakan pengalamanmu (contoh: Kopinya creamy, gula arennya pas, kurir ramah)..."
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E5E7EB] text-xs text-[#0A1410] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15 resize-none"
                        />
                        <div className="mt-1 flex justify-end">
                          <span className="font-mono tabular-nums text-[10px] text-[#4B5563]">
                            {reviewComment.length}/{MAX_REVIEW_COMMENT_LENGTH}
                          </span>
                        </div>
                      </div>

                      {reviewError && (
                        <p
                          role="alert"
                          className="text-xs font-medium text-[#B91C1C]"
                        >
                          {reviewError}
                        </p>
                      )}

                      <MotionButton
                        type="submit"
                        disabled={submittingReview}
                        className="w-full h-11 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {submittingReview ? (
                          <Loader2
                            className="w-4 h-4 animate-spin"
                            strokeWidth={1.5}
                          />
                        ) : (
                          <Send className="w-3.5 h-3.5" strokeWidth={1.5} />
                        )}
                        <span>
                          {submittingReview
                            ? 'Mengirim Ulasan...'
                            : 'Kirim Rating & Ulasan'}
                        </span>
                      </MotionButton>
                    </form>
                  )}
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
                    className="text-sm font-semibold tracking-[-0.02em] text-[#0A1410]"
                  >
                    Ringkasan Item
                  </h2>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#003D29]">
                    <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Privasi Terlindungi</span>
                  </span>
                </div>

                {/* Masked Recipient Row ONLY — zero phone, email, or house address */}
                <div className="rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] px-3.5 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <UserCheck
                      className="w-4 h-4 text-[#003D29] shrink-0"
                      strokeWidth={1.5}
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#4B5563]">Penerima</p>
                      <p className="text-xs font-semibold text-[#0A1410] truncate">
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
                      item.variant_label,
                      item.temperature,
                      item.sugar_level,
                      item.ice_level,
                      ...(item.selected_addons ?? []).map((a) => a.label),
                    ].filter(Boolean);

                    return (
                      <div
                        key={`${order.order_code}-item-${idx}`}
                        className="flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-medium text-[#0A1410]">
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
                        <span className="font-mono tabular-nums text-[#0A1410] whitespace-nowrap shrink-0">
                          {formatRupiah(item.line_total)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {order.separate_ice && (
                  <div className="rounded-xl bg-[#E6F2EE]/70 border border-[#003D29]/20 px-3 py-2 flex items-center gap-2 text-[11px] font-medium text-[#002B1D]">
                    <Snowflake
                      className="w-3.5 h-3.5 text-[#003D29] shrink-0"
                      strokeWidth={1.5}
                    />
                    <span>Es batu dipisah (Gratis) agar rasa tetap optimal</span>
                  </div>
                )}

                <div className="pt-3 border-t border-[#E5E7EB] space-y-1.5 text-xs">
                  <div className="flex justify-between text-[#4B5563]">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums text-[#0A1410]">
                      {formatRupiah(order.subtotal)}
                    </span>
                  </div>
                  {order.member_discount_amount > 0 && (
                    <div className="flex justify-between text-[#003D29]">
                      <span>Diskon Member 10%</span>
                      <span className="font-mono tabular-nums">
                        -{formatRupiah(order.member_discount_amount)}
                      </span>
                    </div>
                  )}
                  {order.free_drink_discount_amount > 0 && (
                    <div className="flex justify-between text-[#003D29]">
                      <span>Voucher Kopi Gratis</span>
                      <span className="font-mono tabular-nums">
                        -{formatRupiah(order.free_drink_discount_amount)}
                      </span>
                    </div>
                  )}
                  {order.voucher_discount_amount > 0 && (
                    <div className="flex justify-between text-[#003D29]">
                      <span>
                        Voucher{' '}
                        {order.voucher_code ? order.voucher_code : 'Promo'}
                      </span>
                      <span className="font-mono tabular-nums">
                        -{formatRupiah(order.voucher_discount_amount)}
                      </span>
                    </div>
                  )}
                  {order.first_buyer_promo_amount > 0 && (
                    <div className="flex justify-between text-[#003D29]">
                      <span>Promo Order Pertama</span>
                      <span className="font-mono tabular-nums">
                        -{formatRupiah(order.first_buyer_promo_amount)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#4B5563]">
                    <span>
                      {order.fulfillment_type === 'pickup'
                        ? 'Pick-Up Gerbang Cluster'
                        : 'Ongkos Kirim'}
                    </span>
                    <span className="font-mono tabular-nums text-[#0A1410]">
                      {formatRupiah(order.delivery_fee)}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-[#E5E7EB] flex justify-between items-baseline text-sm font-semibold text-[#0A1410]">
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

              {/* Backup Tracking Link & Admin Support CTA */}
              <div className="space-y-2.5">
                <a
                  href={saveTrackingWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="save-tracking-wa-btn"
                  className="w-full h-11 rounded-xl bg-white border border-[#003D29]/30 text-xs font-semibold text-[#003D29] hover:bg-[#E6F2EE] transition-colors flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" strokeWidth={1.5} />
                  <span>Simpan Link Tracking ke WA Saya</span>
                </a>

                <a
                  href={adminWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-12 rounded-xl bg-[#E6F2EE] border border-[#003D29]/25 text-xs font-semibold text-[#003D29] hover:bg-[#003D29] hover:text-white transition-colors flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" strokeWidth={1.5} />
                  <span>Hubungi Admin WA</span>
                </a>
              </div>
            </div>

            {/* RIGHT COLUMN (7 cols on Desktop, sticky top-24; TOP on Mobile during KURIR_JALAN / SIAP_DIAMBIL) */}
            <div
              className={`lg:col-span-7 lg:sticky lg:top-24 ${
                isCourierLive || isPickupReady
                  ? 'order-1 lg:order-2'
                  : 'order-2 lg:order-2'
              }`}
            >
              {order.fulfillment_type === 'pickup' ? (
                <section className="space-y-4">
                  {/* Glass-Forest Pick-Up Gate Card */}
                  <div className="rounded-[26px] glass-forest text-white p-6 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className="w-11 h-11 rounded-full bg-white/15 border border-white/25 text-[#E6F2EE] flex items-center justify-center shrink-0">
                          <Store className="w-5 h-5" strokeWidth={1.75} />
                        </div>
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#E6F2EE]/80">
                            Ambil di Gerbang Cluster
                          </p>
                          <h2 className="mt-0.5 text-lg font-bold text-white">
                            {pickupGate.name}
                          </h2>
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-xs font-bold px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[#E6F2EE] shrink-0">
                        Rp 0
                      </span>
                    </div>

                    <div className="rounded-2xl bg-white/10 border border-white/15 p-4 space-y-1.5">
                      <p className="text-sm font-bold text-white">
                        {isPickupReady
                          ? 'Pesananmu sudah siap diambil di Gerbang!'
                          : isCompleted
                            ? 'Pesanan sudah diserahkan di Gerbang Cluster.'
                            : 'Barista sedang menyiapkan pesananmu.'}
                      </p>
                      <p className="text-xs text-white/80 leading-relaxed">
                        {isPickupReady
                          ? 'Sesampainya di Gerbang Utama Cluster, tekan tombol di bawah untuk mengabari tim Chescoffe via WhatsApp.'
                          : 'Status akan otomatis berubah menjadi "Siap Diambil" segera setelah minuman selesai diracik.'}
                      </p>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <a
                        href={pickupGateWaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="pickup-im-at-gate-btn"
                        className="flex-1 h-12 px-5 rounded-full bg-white text-[#003D29] hover:bg-[#E6F2EE] active:scale-[0.97] text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 shadow-xs"
                      >
                        <MessageCircle className="w-4 h-4" strokeWidth={2} />
                        <span>Saya Sudah di Gerbang</span>
                      </a>

                      {pickupGateMapsUrl && (
                        <a
                          href={pickupGateMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-12 px-5 rounded-full bg-white/15 border border-white/25 text-xs font-semibold text-white hover:bg-white/25 transition-colors flex items-center justify-center gap-2"
                        >
                          <MapPin className="w-4 h-4" strokeWidth={1.75} />
                          <span>Google Maps</span>
                          <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </a>
                      )}
                    </div>
                  </div>
                </section>
              ) : (
                <LiveTrackingMap
                  orderCode={order.order_code}
                  customerLat={order.delivery_lat}
                  customerLng={order.delivery_lng}
                  isLiveActive={isCourierLive}
                  isCompleted={isCompleted}
                  phase={livePhaseState?.phase ?? 0}
                  adminWhatsapp={adminWhatsapp}
                />
              )}
            </div>
            </div>
          </div>
        )}
      </div>
    </BuyerAppShell>
  );
}
