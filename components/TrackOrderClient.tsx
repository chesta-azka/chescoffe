'use client';

import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import {
  AlertTriangle,
  BellRing,
  Bike,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  CloudRain,
  Coffee,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  PackageCheck,
  Phone,
  QrCode,
  ReceiptText,
  RefreshCw,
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
import {
  LiveTrackingMap,
  type LiveTrackingTelemetry,
} from '@/components/LiveTrackingMap';
import { formatRupiah } from '@/lib/cart-utils';
import { DEFAULT_STORE_SETTINGS } from '@/lib/seed-data';
import { DEFAULT_PICKUP_GATE } from '@/lib/deliveryRules';
import { formatOrderTimestamp } from '@/lib/admin-utils';
import {
  buildAdminSupportWhatsAppLink,
  buildCourierPhoneHref,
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
  POP_LAYOUT_EXIT,
  REDUCED_EXIT,
  REDUCED_STAGGER_CONTAINER_VARIANTS,
  REDUCED_STAGGER_ITEM_VARIANTS,
  RESPONSIVE_SPRING,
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
import { generateAndDownloadQrisCard } from '@/lib/generateQrisCard';
import {
  isOrderQrisPaymentPending,
  isQrisWindowExpired,
} from '@/lib/qris-payment-state';
import { MotionButton } from '@/components/ui/MotionButton';
import { RollingNumber } from '@/components/ui/RollingNumber';
import {
  SkeletonBlock,
  TrackingPageSkeleton,
} from '@/components/ui/SkeletonShimmer';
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
  payment_status?: string | null;
  payment_reference?: string | null;
  payment_url?: string | null;
  qris_string?: string | null;
  qris_image_url?: string | null;
  payment_expires_at?: number | null;
  cod_expires_at?: number | null;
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
  courierNote: string | null;
  courierDelayMinutes: number;
  courierArrivedAtGate: boolean;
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
    payment_status:
      typeof data.payment_status === 'string'
        ? data.payment_status
        : typeof data.paymentStatus === 'string'
          ? data.paymentStatus
          : null,
    payment_reference:
      typeof data.payment_reference === 'string' ? data.payment_reference : null,
    payment_url: typeof data.payment_url === 'string' ? data.payment_url : null,
    qris_string: typeof data.qris_string === 'string' ? data.qris_string : null,
    qris_image_url:
      typeof data.qris_image_url === 'string' ? data.qris_image_url : null,
    payment_expires_at:
      typeof data.payment_expires_at === 'number' &&
      Number.isFinite(data.payment_expires_at)
        ? data.payment_expires_at
        : typeof data.paymentExpiresAt === 'number' &&
            Number.isFinite(data.paymentExpiresAt)
          ? data.paymentExpiresAt
          : null,
    cod_expires_at:
      typeof data.codExpiresAt === 'number' && Number.isFinite(data.codExpiresAt)
        ? data.codExpiresAt
        : null,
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
    courierNote:
      typeof data.courierNote === 'string' && data.courierNote.trim()
        ? data.courierNote.trim()
        : null,
    courierDelayMinutes:
      typeof data.courierDelayMinutes === 'number' &&
      Number.isFinite(data.courierDelayMinutes)
        ? Math.max(0, Math.round(data.courierDelayMinutes))
        : 0,
    courierArrivedAtGate: Boolean(
      data.arrivedAtGate ?? data.courierArrivedAtGate
    ),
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
  const prefersReducedMotion = useSafeReducedMotion();
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [downloadingQris, setDownloadingQris] = useState(false);
  const [liveClockMs, setLiveClockMs] = useState<number>(0);
  const [liveTelemetry, setLiveTelemetry] =
    useState<LiveTrackingTelemetry | null>(null);
  const [sheetExpanded, setSheetExpanded] = useState(true);
  const [deliveryNotesOpen, setDeliveryNotesOpen] = useState(false);

  const isPendingQris = order
    ? isOrderQrisPaymentPending({
        status: order.status,
        payment_method: order.payment_method,
        payment_status: order.payment_status,
      })
    : false;
  const isPendingCod = order?.status === 'PENDING_COD';

  useEffect(() => {
    const tickMs = isPendingQris || isPendingCod ? 1000 : 30_000;
    const initTimer = window.setTimeout(() => setLiveClockMs(Date.now()), 0);
    const interval = window.setInterval(() => {
      setLiveClockMs(Date.now());
    }, tickMs);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, [isPendingQris, isPendingCod]);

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
              payload.order.status !== 'CANCELLED' &&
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

  const handleCheckPaymentStatus = useCallback(
    async (manualTrigger = false) => {
      if (!isCodeFormatValid) return;
      if (manualTrigger) setCheckingPayment(true);
      try {
        const res = await fetch(
          `/api/orders/check-payment?orderCode=${encodeURIComponent(orderCode)}&t=${Date.now()}`,
          { cache: 'no-store' }
        );
        if (!res.ok) {
          if (manualTrigger) {
            showToast('Gagal mengecek status pembayaran. Coba sebentar lagi.', 'error');
          }
          return;
        }
        const payload = (await res.json()) as {
          paid?: boolean;
          expired?: boolean;
          status?: string;
        };
        if (payload.paid) {
          showToast(
            'Pembayaran QRIS lunas! Pesanan langsung diteruskan ke barista.',
            'success'
          );
          const trackRes = await fetch(
            `/api/track/${encodeURIComponent(orderCode)}?t=${Date.now()}`,
            { cache: 'no-store' }
          );
          if (trackRes.ok) {
            const trackData = (await trackRes.json()) as {
              order?: PublicTrackedOrder;
            };
            if (trackData.order) {
              setOrder(mapSanitizedOrder(orderCode, trackData.order));
            }
          }
        } else if (manualTrigger) {
          showToast(
            payload.expired
              ? 'Batas waktu QRIS sudah berakhir.'
              : 'Pembayaran belum masuk — selesaikan scan QRIS terlebih dahulu.',
            payload.expired ? 'error' : 'info'
          );
        }
      } catch {
        if (manualTrigger) {
          showToast('Koneksi bermasalah saat cek pembayaran.', 'error');
        }
      } finally {
        if (manualTrigger) setCheckingPayment(false);
      }
    },
    [isCodeFormatValid, orderCode, showToast]
  );

  // Auto-poll payment verification every 4 seconds while order awaits QRIS payment
  useEffect(() => {
    if (!isPendingQris) return;
    const timer = window.setInterval(() => {
      void handleCheckPaymentStatus(false);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [isPendingQris, handleCheckPaymentStatus]);

  const handleCopyAmount = async (amount: number) => {
    try {
      await navigator.clipboard.writeText(String(amount));
      setCopiedAmount(true);
      showToast('Nominal transfer persis disalin', 'success');
      window.setTimeout(() => setCopiedAmount(false), 2000);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const handleDownloadQrisCard = async () => {
    if (!order || downloadingQris) return;
    setDownloadingQris(true);
    try {
      await generateAndDownloadQrisCard({
        qrisImageUrl: order.qris_image_url,
        qrisString: order.qris_string,
        orderCode: order.order_code,
        grandTotal: order.grand_total,
        expiredAt: order.payment_expires_at,
      });
      showToast('Kartu QRIS tersimpan ke galeri/unduhan.', 'success');
    } catch {
      showToast('Gagal menyimpan gambar QRIS. Silakan screenshot layar ini.', 'error');
    } finally {
      setDownloadingQris(false);
    }
  };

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
  const courierPhoneHref = buildCourierPhoneHref(adminWhatsapp);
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
        extraDelayMinutes: order.courierDelayMinutes,
      })
    : null;
  const resolvedEtaMinutes =
    liveTelemetry?.etaMinutes !== null &&
    liveTelemetry?.etaMinutes !== undefined
      ? liveTelemetry.etaMinutes
      : safeEta
        ? Math.max(1, Math.round((safeEta.minMinutes + safeEta.maxMinutes) / 2))
        : 15;
  const deliveryProgressPercent = isCompleted
    ? 100
    : isCourierLive && liveTelemetry && liveTelemetry.distanceProgressPercent > 0
      ? Math.max(55, Math.min(98, Math.round(55 + liveTelemetry.distanceProgressPercent * 0.43)))
      : livePhaseState
        ? livePhaseState.progressPercent
        : 20;
  const primaryDeliveryStatusTitle = !order
    ? 'Memuat...'
    : isCompleted
      ? 'Pesanan Selesai'
      : isCourierLive
        ? order.courierArrivedAtGate
          ? 'Kurir di Depan Lokasi'
          : 'Sedang Diantar'
        : order.status === 'SIAP_ANTAR' || order.status === 'DITERIMA_KURIR'
          ? 'Siap Diantar Kurir'
          : order.status === 'DIBUAT'
            ? 'Sedang Diracik'
            : order.status === 'PENDING_COD'
              ? 'Konfirmasi COD via WA'
              : order.status === 'CONFIRMED_COD' || order.status === 'DITERIMA'
                ? 'Pesanan Diterima'
                : order.status === 'EXPIRED'
                  ? 'Pembayaran Kedaluwarsa'
                  : order.status === 'STOK_HABIS_REFUND'
                    ? 'Proses Refund'
                    : order.status === 'DIBATALKAN' || order.status === 'CANCELLED'
                      ? 'Pesanan Dibatalkan'
                      : 'Menunggu Konfirmasi';
  const staggerContainerVariants = prefersReducedMotion
    ? REDUCED_STAGGER_CONTAINER_VARIANTS
    : STAGGER_CONTAINER_VARIANTS;
  const staggerItemVariants = prefersReducedMotion
    ? REDUCED_STAGGER_ITEM_VARIANTS
    : STAGGER_ITEM_VARIANTS;
  const bannerExit = prefersReducedMotion ? REDUCED_EXIT : POP_LAYOUT_EXIT;

  // Trigger gentle vibration + toast once when courier signals "Saya di Depan Gerbang"
  useEffect(() => {
    if (!order?.courierArrivedAtGate || isCompleted) return;
    const key = `chescoffe_gate_vibrate_${order.order_code}`;
    try {
      if (window.sessionStorage.getItem(key) === '1') return;
      window.sessionStorage.setItem(key, '1');
    } catch {
      // ignore storage errors
    }
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      navigator.vibrate([150, 60, 150]);
    }
    showToast('Kurir Chescoffe sudah tiba di depan gerbang!', 'success');
  }, [order?.courierArrivedAtGate, order?.order_code, isCompleted, showToast]);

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
        ) : isPendingQris &&
          liveClockMs > 0 &&
          isQrisWindowExpired(order.payment_expires_at, liveClockMs) ? (
          /* Expired QRIS Screen (15m payment window elapsed) */
          <section
            data-testid="qris-expired-screen"
            className="max-w-md mx-auto my-6 bg-white border border-[#B91C1C]/30 rounded-[26px] p-6 sm:p-8 text-center space-y-4 shadow-xs"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#FEF2F2] text-[#B91C1C] flex items-center justify-center mx-auto">
              <Clock className="w-6 h-6" strokeWidth={1.75} />
            </div>
            <div className="space-y-1.5">
              <p className="font-mono tabular-nums text-xs font-bold text-[#B91C1C]">
                {order.order_code}
              </p>
              <h2 className="text-lg font-bold tracking-[-0.02em] text-[#0A1410]">
                Waktu Pembayaran QRIS Habis
              </h2>
              <p className="text-xs text-[#4B5563] leading-relaxed">
                Batas waktu pembayaran 15 menit sudah terlewati. Silakan buat
                pesanan baru atau cek ulang status jika Anda baru saja
                menyelesaikan transfer.
              </p>
            </div>
            <div className="pt-2 flex flex-col gap-2.5">
              <Link
                href="/menu"
                className="w-full h-11 rounded-full bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors flex items-center justify-center"
              >
                Buat Pesanan Baru
              </Link>
              <MotionButton
                type="button"
                onClick={() => void handleCheckPaymentStatus(true)}
                disabled={checkingPayment}
                className="w-full h-11 rounded-full bg-white border border-[#E5E7EB] text-xs font-semibold text-[#0A1410] hover:border-[#003D29]/40 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {checkingPayment ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                <span>Cek Status Pembayaran</span>
              </MotionButton>
            </div>
          </section>
        ) : isPendingQris ? (
          /* Locked QRIS Payment Screen until PAID */
          (() => {
            const remainingMs =
              order.payment_expires_at && liveClockMs > 0
                ? Math.max(0, order.payment_expires_at - liveClockMs)
                : 15 * 60 * 1000;
            const totalSec = Math.floor(remainingMs / 1000);
            const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
            const ss = String(totalSec % 60).padStart(2, '0');

            return (
              <div
                data-testid="qris-payment-lock-screen"
                className="max-w-xl mx-auto space-y-5"
              >
                <section className="rounded-[28px] bg-white border border-black/8 shadow-[0_12px_32px_rgba(0,61,41,0.08)] p-5 sm:p-7 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-black/6">
                    <div className="flex items-center gap-2.5">
                      <span className="w-10 h-10 rounded-2xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center shrink-0">
                        <QrCode className="w-5 h-5" strokeWidth={1.75} />
                      </span>
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#B45309]">
                          Belum Bayar · QRIS
                        </p>
                        <h2 className="font-mono tabular-nums text-base font-bold text-[#0A1410]">
                          {order.order_code}
                        </h2>
                      </div>
                    </div>

                    <div className="px-3.5 py-1.5 rounded-full bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                      <span className="font-mono tabular-nums text-xs font-bold">
                        Sisa {mm}:{ss}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-center gap-3 p-5 bg-[#F5F7F6] border border-black/6 rounded-2xl">
                    {order.qris_image_url ? (
                      <Image
                        src={order.qris_image_url}
                        alt={`QRIS Pembayaran ${order.order_code}`}
                        width={240}
                        height={240}
                        unoptimized={order.qris_image_url.startsWith('data:')}
                        referrerPolicy="no-referrer"
                        className="w-56 h-56 object-contain bg-white p-3 rounded-2xl border border-black/8 shadow-xs"
                      />
                    ) : (
                      <div className="w-56 h-56 rounded-2xl bg-white border border-black/8 p-4 flex flex-col items-center justify-center gap-3">
                        <SkeletonBlock className="w-36 h-36 rounded-xl" />
                        <Loader2 className="w-4 h-4 text-[#003D29] animate-spin" />
                      </div>
                    )}

                    <div className="text-center space-y-0.5">
                      <p className="text-[11px] font-medium text-[#4B5563]">
                        Total Pembayaran Persis
                      </p>
                      <p className="font-mono tabular-nums text-2xl font-bold text-[#0A1410]">
                        {formatRupiah(order.grand_total)}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <MotionButton
                      type="button"
                      onClick={() => void handleDownloadQrisCard()}
                      disabled={
                        downloadingQris ||
                        (!order.qris_image_url && !order.qris_string)
                      }
                      className="h-11 px-4 rounded-full bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {downloadingQris ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" strokeWidth={1.75} />
                      )}
                      <span>Simpan Kartu QRIS</span>
                    </MotionButton>

                    <MotionButton
                      type="button"
                      onClick={() => void handleCopyAmount(order.grand_total)}
                      className="h-11 px-4 rounded-full bg-white border border-[#003D29] text-[#003D29] text-xs font-semibold hover:bg-[#E6F2EE] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {copiedAmount ? (
                        <>
                          <Check className="w-4 h-4" strokeWidth={2} />
                          <span>Nominal Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" strokeWidth={1.75} />
                          <span>Salin Nominal Persis</span>
                        </>
                      )}
                    </MotionButton>
                  </div>

                  <MotionButton
                    type="button"
                    onClick={() => void handleCheckPaymentStatus(true)}
                    disabled={checkingPayment}
                    className="w-full h-11 px-4 rounded-full bg-[#E6F2EE] border border-[#003D29]/25 text-[#003D29] text-xs font-bold hover:bg-[#003D29] hover:text-white transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {checkingPayment ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4" strokeWidth={1.75} />
                    )}
                    <span>Cek Status Pembayaran</span>
                  </MotionButton>

                  {order.payment_url && (
                    <a
                      href={order.payment_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full h-10 rounded-full bg-[#F5F7F6] border border-black/8 text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors flex items-center justify-center gap-1.5"
                    >
                      <span>Buka Halaman Pembayaran RBPay</span>
                      <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </a>
                  )}

                  <p className="text-[11px] text-center text-[#4B5563] leading-relaxed">
                    Halaman ini otomatis memeriksa pembayaran setiap 4 detik dan
                    langsung membuka pelacakan pesanan begitu QRIS lunas.
                  </p>
                </section>
              </div>
            );
          })()
        ) : order.fulfillment_type === 'delivery' ? (
          <div className="space-y-4">
            {/* 1. Gojek / Instamart Dominant Live Map Hero at Top */}
            <div className="-mx-5 sm:mx-0">
              <LiveTrackingMap
                orderCode={order.order_code}
                customerLat={order.delivery_lat}
                customerLng={order.delivery_lng}
                isLiveActive={isCourierLive}
                isCompleted={isCompleted}
                phase={livePhaseState?.phase ?? 0}
                adminWhatsapp={adminWhatsapp}
                delayMinutes={order.courierDelayMinutes}
                courierNote={order.courierNote}
                courierArrivedAtGate={order.courierArrivedAtGate}
                immersiveHero
                onTelemetryChange={setLiveTelemetry}
              />
            </div>

            {/* 2. Draggable Spring Bottom Sheet (Gojek / Instamart style) */}
            <motion.section
              aria-label="Detail pelacakan pengantaran"
              data-testid="live-activities-tracker-card"
              data-phase={String(livePhaseState?.phase ?? 0)}
              layout
              drag={prefersReducedMotion ? false : 'y'}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.1, bottom: 0.25 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 42 || info.velocity.y > 260) {
                  setSheetExpanded(false);
                } else if (info.offset.y < -36 || info.velocity.y < -260) {
                  setSheetExpanded(true);
                }
              }}
              transition={RESPONSIVE_SPRING}
              className="relative z-20 -mt-8 rounded-[28px] bg-white border border-black/8 shadow-[0_-14px_38px_rgba(0,61,41,0.12)] p-5 space-y-4"
            >
              {/* Grabber Handle */}
              <button
                type="button"
                onClick={() => setSheetExpanded((prev) => !prev)}
                aria-label={
                  sheetExpanded
                    ? 'Perkecil panel detail pelacakan'
                    : 'Perluas panel detail pelacakan'
                }
                className="w-full flex flex-col items-center justify-center py-1 -mt-2 cursor-grab active:cursor-grabbing"
              >
                <span className="w-11 h-1.5 rounded-full bg-neutral-200" />
              </button>

              {/* Bold Primary Status + Large #003D29 Rolling ETA Badge */}
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <p className="text-xs font-medium tracking-wide text-neutral-500">
                    {livePhaseState?.badgeLabel ?? 'Pelacakan Langsung'}
                  </p>
                  <h2 className="text-xl sm:text-2xl tracking-tight font-bold leading-tight text-[#0A1410]">
                    {primaryDeliveryStatusTitle}
                  </h2>
                  {livePhaseState?.description && (
                    <p className="text-xs text-[#4B5563] leading-relaxed">
                      {livePhaseState.description}
                    </p>
                  )}
                </div>

                {!isCompleted && activeStepIndex >= 0 && (
                  <div
                    data-testid="live-activities-eta-pill"
                    className="rounded-2xl bg-[#003D29] text-white px-4 py-2.5 text-right shrink-0 shadow-[0_8px_22px_rgba(0,61,41,0.24)]"
                  >
                    <p className="text-[10px] font-medium tracking-wide uppercase text-[#E6F2EE]/80">
                      Estimasi
                    </p>
                    <p className="text-lg sm:text-xl font-bold tracking-tight tabular-nums leading-tight mt-0.5">
                      <RollingNumber
                        value={resolvedEtaMinutes}
                        suffix=" mnt"
                        className="font-mono tabular-nums"
                      />
                    </p>
                  </div>
                )}
              </div>

              {/* Visual Progress Bar with Moving Bike Icon */}
              <div className="rounded-2xl bg-[#F5F7F6] border border-black/5 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#0A1410] inline-flex items-center gap-1.5">
                    <Navigation className="w-3.5 h-3.5 text-[#003D29]" strokeWidth={2} />
                    <span>Progres Pengantaran</span>
                  </span>
                  {liveTelemetry?.remainingKm !== null &&
                  liveTelemetry?.remainingKm !== undefined &&
                  !isCompleted ? (
                    <span className="font-mono tabular-nums font-bold text-[#003D29]">
                      {liveTelemetry.remainingKm < 1 ? (
                        <RollingNumber
                          value={Math.max(
                            10,
                            Math.round(liveTelemetry.remainingKm * 1000)
                          )}
                          suffix=" m lagi"
                        />
                      ) : (
                        <RollingNumber
                          value={liveTelemetry.remainingKm}
                          decimals={1}
                          suffix=" km lagi"
                        />
                      )}
                    </span>
                  ) : (
                    <span className="font-mono tabular-nums font-semibold text-[#003D29]">
                      {deliveryProgressPercent}%
                    </span>
                  )}
                </div>

                <div className="relative pt-3 pb-1">
                  <div className="h-2.5 rounded-full bg-black/8 overflow-hidden">
                    <motion.div
                      initial={false}
                      animate={{ width: `${deliveryProgressPercent}%` }}
                      transition={
                        prefersReducedMotion
                          ? { duration: 0.15 }
                          : RESPONSIVE_SPRING
                      }
                      className="h-full rounded-full bg-[#003D29]"
                    />
                  </div>
                  <motion.div
                    initial={false}
                    animate={{
                      left: `calc(${Math.max(4, Math.min(94, deliveryProgressPercent))}% - 14px)`,
                    }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0.15 }
                        : RESPONSIVE_SPRING
                    }
                    className="absolute top-0 w-7 h-7 rounded-full bg-[#003D29] text-white border-2 border-white shadow-[0_4px_12px_rgba(0,61,41,0.3)] flex items-center justify-center"
                  >
                    <Bike className="w-3.5 h-3.5" strokeWidth={2} />
                  </motion.div>
                </div>

                <div className="grid grid-cols-4 gap-2 pt-1">
                  {LIVE_ACTIVITY_STEPS.map((step) => {
                    const phaseNum = livePhaseState?.phase ?? 0;
                    const isDone = phaseNum > step.phase;
                    const isCurrent = phaseNum === step.phase;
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
                        className="flex flex-col items-center text-center gap-1"
                      >
                        <span
                          className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                            isCurrent
                              ? 'bg-[#003D29] text-white'
                              : isDone
                                ? 'bg-[#E6F2EE] text-[#003D29]'
                                : 'bg-white border border-black/8 text-neutral-400'
                          }`}
                        >
                          <StepIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </span>
                        <span
                          className={`text-[10px] leading-tight ${
                            isCurrent
                              ? 'font-bold text-[#003D29]'
                              : isDone
                                ? 'font-semibold text-[#0A1410]'
                                : 'font-medium text-neutral-500'
                          }`}
                        >
                          {step.shortLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Animated Contextual Alert Banners */}
              <AnimatePresence mode="popLayout">
                {liveTelemetry?.within200m && !isCompleted && (
                  <motion.div
                    key="banner-200m"
                    layout
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={bannerExit}
                    transition={RESPONSIVE_SPRING}
                    className="rounded-2xl bg-[#003D29] text-white p-4 flex items-center gap-3 shadow-sm"
                  >
                    <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                      <BellRing className="w-4 h-4 text-emerald-300" strokeWidth={2} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">
                        Kurir sudah sangat dekat (
                        <span className="font-mono tabular-nums">
                          {liveTelemetry.nearbyMeters ?? 200}m
                        </span>
                        )
                      </p>
                      <p className="text-[11px] text-white/80">
                        Siap-siap menerima pesananmu di depan lokasi.
                      </p>
                    </div>
                  </motion.div>
                )}

                {order.courierArrivedAtGate && !isCompleted && (
                  <motion.div
                    key="banner-gate"
                    layout
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={bannerExit}
                    transition={RESPONSIVE_SPRING}
                    className="rounded-2xl bg-[#E6F2EE] border border-[#003D29]/25 p-4 flex items-center gap-3"
                  >
                    <BellRing className="w-4 h-4 text-[#003D29] shrink-0" strokeWidth={2} />
                    <p className="text-xs font-bold text-[#003D29]">
                      Kurir sudah tiba di depan gerbang lokasi Anda!
                    </p>
                  </motion.div>
                )}

                {order.courierNote && !isCompleted && (
                  <motion.div
                    key="banner-courier-note"
                    layout
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={bannerExit}
                    transition={RESPONSIVE_SPRING}
                    className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-center gap-3"
                  >
                    <CloudRain className="w-4 h-4 text-amber-700 shrink-0" strokeWidth={1.75} />
                    <p className="text-xs font-semibold text-amber-950">
                      Info Kurir: {order.courierNote}
                    </p>
                  </motion.div>
                )}

                {order.status === 'PENDING_COD' &&
                  (() => {
                    const remainingCodMs =
                      order.cod_expires_at && liveClockMs > 0
                        ? Math.max(0, order.cod_expires_at - liveClockMs)
                        : 15 * 60 * 1000;
                    const totalCodSec = Math.floor(remainingCodMs / 1000);
                    const codMm = String(Math.floor(totalCodSec / 60)).padStart(
                      2,
                      '0'
                    );
                    const codSs = String(totalCodSec % 60).padStart(2, '0');
                    return (
                      <motion.div
                        key="banner-pending-cod"
                        layout
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={bannerExit}
                        transition={RESPONSIVE_SPRING}
                        role="status"
                        data-testid="pending-cod-wa-banner"
                        className="rounded-2xl bg-[#FFFBEB] border border-[#F59E0B]/40 p-4 flex items-start justify-between gap-3"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center shrink-0">
                            <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                          </div>
                          <div className="space-y-1">
                            <p className="text-xs font-bold text-[#92400E]">
                              Menunggu Konfirmasi COD via WhatsApp
                            </p>
                            <p className="text-xs text-[#78350F] leading-relaxed font-medium">
                              Cek WhatsApp kamu dan balas YA dalam 15 menit agar
                              pesanan segera diracik.
                            </p>
                          </div>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] font-bold px-2.5 py-1 rounded-full bg-white border border-[#F59E0B]/35 text-[#B45309] shrink-0">
                          {codMm}:{codSs}
                        </span>
                      </motion.div>
                    );
                  })()}

                {order.status === 'CONFIRMED_COD' && (
                  <motion.div
                    key="banner-confirmed-cod"
                    layout
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={bannerExit}
                    transition={RESPONSIVE_SPRING}
                    role="status"
                    data-testid="confirmed-cod-banner"
                    className="rounded-2xl bg-[#E6F2EE] border border-[#003D29]/25 p-4 flex items-start gap-3"
                  >
                    <CheckCircle2
                      className="w-5 h-5 text-[#003D29] shrink-0 mt-0.5"
                      strokeWidth={1.75}
                    />
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-[#003D29]">
                        Pesanan COD Dikonfirmasi
                      </p>
                      <p className="text-xs text-[#002B1D] leading-relaxed">
                        Konfirmasi WhatsApp diterima. Siapkan uang tunai pas saat
                        kurir tiba.
                      </p>
                    </div>
                  </motion.div>
                )}

                {order.status === 'PERLU_CEK_ADMIN' && (
                  <motion.div
                    key="banner-admin-check"
                    layout
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={bannerExit}
                    role="status"
                    className="bg-amber-50 border border-[#B45309]/35 rounded-2xl p-4 flex items-start gap-3"
                  >
                    <AlertTriangle
                      className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5"
                      strokeWidth={1.75}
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
                  </motion.div>
                )}

                {order.status === 'EXPIRED' && (
                  <motion.div
                    key="banner-expired"
                    layout
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={bannerExit}
                    role="alert"
                    className="bg-white border border-[#B91C1C]/40 rounded-2xl p-4 flex items-start gap-3"
                  >
                    <Clock
                      className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5"
                      strokeWidth={1.75}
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
                  </motion.div>
                )}

                {order.status === 'STOK_HABIS_REFUND' && (
                  <motion.div
                    key="banner-refund"
                    layout
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={bannerExit}
                    role="alert"
                    className="bg-[#FEF2F2] border border-[#B91C1C]/40 rounded-2xl p-4 flex items-start gap-3"
                  >
                    <XCircle
                      className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5"
                      strokeWidth={1.75}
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
                  </motion.div>
                )}

                {activeStepIndex === -2 &&
                  order.status !== 'EXPIRED' &&
                  order.status !== 'STOK_HABIS_REFUND' && (
                    <motion.div
                      key="banner-cancelled"
                      layout
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={bannerExit}
                      className="bg-white border border-[#B91C1C]/40 rounded-2xl p-4 flex items-start gap-3"
                    >
                      <XCircle
                        className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5"
                        strokeWidth={1.75}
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
                    </motion.div>
                  )}
              </AnimatePresence>

              {/* Courier Card (Telepon & Chat WA) */}
              <div
                data-testid="buyer-courier-card"
                className="rounded-2xl bg-[#F5F7F6] border border-black/5 p-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative w-11 h-11 rounded-full bg-[#003D29] text-white flex items-center justify-center shrink-0">
                    <Bike className="w-5 h-5" strokeWidth={1.75} />
                    {isCourierLive && (
                      <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-white" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold tracking-tight text-[#0A1410] truncate">
                      Kurir Resmi Chescoffe
                    </p>
                    <p className="text-xs font-medium tracking-wide text-neutral-500 truncate">
                      {isCourierLive
                        ? liveTelemetry?.isSignalStale
                          ? 'Menyegarkan sinyal GPS...'
                          : 'GPS Live aktif menuju lokasimu'
                        : isCompleted
                          ? 'Pengantaran telah selesai'
                          : 'Siap mengantar setelah racikan selesai'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={courierPhoneHref}
                    aria-label="Telepon kurir Chescoffe"
                    data-testid="courier-call-btn"
                    className="h-10 px-3 rounded-full bg-white border border-black/10 text-[#0A1410] hover:border-[#003D29]/40 hover:text-[#003D29] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5" strokeWidth={2} />
                    <span className="hidden sm:inline">Telepon</span>
                  </a>
                  <a
                    href={adminWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Chat WhatsApp kurir Chescoffe"
                    data-testid="courier-chat-wa-btn"
                    className="h-10 px-3.5 rounded-full bg-[#003D29] text-white hover:bg-[#002B1D] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" strokeWidth={2} />
                    <span>Chat WA</span>
                  </a>
                </div>
              </div>

              {/* Layout-Animated Delivery Notes & Order Info Accordion */}
              <motion.div
                layout
                transition={RESPONSIVE_SPRING}
                className="rounded-2xl bg-[#F5F7F6] border border-black/5 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setDeliveryNotesOpen((prev) => !prev)}
                  aria-expanded={deliveryNotesOpen}
                  data-testid="delivery-notes-accordion-trigger"
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText
                      className="w-4 h-4 text-[#003D29] shrink-0"
                      strokeWidth={1.75}
                    />
                    <span className="text-xs font-bold text-[#0A1410] truncate">
                      Catatan Pengantaran &amp; Info Penerima
                    </span>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-neutral-500 shrink-0 transition-transform duration-200 ${
                      deliveryNotesOpen ? 'rotate-180' : ''
                    }`}
                    strokeWidth={2}
                  />
                </button>

                <AnimatePresence initial={false}>
                  {deliveryNotesOpen && (
                    <motion.div
                      key="delivery-notes-body"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={RESPONSIVE_SPRING}
                      className="overflow-hidden border-t border-black/5"
                    >
                      <div className="p-4 space-y-2.5 text-xs text-[#4B5563]">
                        <div className="flex items-center justify-between gap-2">
                          <span>Penerima</span>
                          <span className="font-semibold text-[#0A1410]">
                            {order.masked_customer_name}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span>Kode Pesanan</span>
                          <span className="font-mono tabular-nums font-semibold text-[#0A1410]">
                            {order.order_code}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span>Es Batu</span>
                          <span className="font-semibold text-[#003D29]">
                            {order.separate_ice
                              ? 'Dipisah (Gratis)'
                              : 'Standar racikan'}
                          </span>
                        </div>
                        {order.courierNote && (
                          <div className="pt-2 border-t border-black/5">
                            <p className="text-[11px] font-medium text-neutral-500">
                              Catatan Kurir
                            </p>
                            <p className="mt-0.5 font-semibold text-[#0A1410]">
                              {order.courierNote}
                            </p>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>

              {/* Toggle Detail Button when sheet is collapsed */}
              {!sheetExpanded && (
                <button
                  type="button"
                  onClick={() => setSheetExpanded(true)}
                  className="w-full h-10 rounded-full bg-[#E6F2EE] text-[#003D29] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Lihat Riwayat Status &amp; Ringkasan Pesanan</span>
                  <ChevronDown className="w-4 h-4" strokeWidth={2} />
                </button>
              )}

              {/* Expanded Detail Stack */}
              <AnimatePresence initial={false}>
                {sheetExpanded && (
                  <motion.div
                    key="sheet-expanded-details"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={RESPONSIVE_SPRING}
                    className="overflow-hidden pt-1"
                  >
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                      {/* Stepper + Proof Photo + Review */}
                      <div className="lg:col-span-7 space-y-4">
                        <section
                          aria-labelledby="status-stepper-heading"
                          className="bg-[#F5F7F6] border border-black/5 rounded-2xl p-5 space-y-4"
                        >
                          <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-black/5">
                            <h3
                              id="status-stepper-heading"
                              className="text-sm font-bold tracking-tight text-[#0A1410]"
                            >
                              Status Pesanan Realtime
                            </h3>
                            <span className="font-mono tabular-nums text-xs font-medium tracking-wide text-neutral-500">
                              {formatOrderTimestamp(order.created_at_ms)}
                            </span>
                          </div>

                          {activeStepIndex >= 0 &&
                            activeStepIndex < lastStepIndex && (
                              <div
                                data-testid="tracking-safe-eta-banner"
                                className="rounded-xl bg-[#E6F2EE] border border-[#003D29]/15 px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold text-[#003D29]"
                              >
                                <Clock
                                  className="w-4 h-4 shrink-0"
                                  strokeWidth={1.75}
                                />
                                <span className="font-mono tabular-nums">
                                  {safeEta?.label}
                                </span>
                              </div>
                            )}

                          <motion.ol
                            variants={staggerContainerVariants}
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
                                  variants={staggerItemVariants}
                                  className="relative flex gap-3.5 pb-4 last:pb-0"
                                >
                                  {!isLast && (
                                    <span
                                      aria-hidden="true"
                                      className={`absolute left-4 top-8 -bottom-0.5 w-px ${
                                        isDone ? 'bg-[#003D29]' : 'bg-[#D1D5DB]'
                                      }`}
                                    />
                                  )}

                                  <div
                                    className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                                      isDone
                                        ? 'bg-[#003D29] border-[#003D29]'
                                        : isCurrent
                                          ? 'bg-[#002B1D] border-[#002B1D]'
                                          : 'bg-white border-[#E5E7EB]'
                                    }`}
                                  >
                                    {renderStepIcon(step.key, isDone, isCurrent)}
                                  </div>

                                  <div className="pt-0.5 min-w-0">
                                    <div className="flex items-center gap-2">
                                      <p
                                        className={`text-sm font-semibold tracking-tight ${
                                          isDone || isCurrent
                                            ? 'text-[#0A1410]'
                                            : 'text-[#4B5563]'
                                        }`}
                                      >
                                        {step.title}
                                      </p>
                                      {isCurrent && (
                                        <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E6F2EE] text-[#003D29]">
                                          Sekarang
                                        </span>
                                      )}
                                    </div>
                                    <p className="mt-0.5 text-xs text-neutral-500 leading-relaxed">
                                      {step.subtitle}
                                    </p>
                                  </div>
                                </motion.li>
                              );
                            })}
                          </motion.ol>
                        </section>

                        {isCompleted && order.deliveryProofPhoto && (
                          <section className="bg-white border border-[#003D29]/30 rounded-2xl p-5 space-y-3.5">
                            <div className="flex items-start justify-between gap-2 pb-3 border-b border-black/5">
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center shrink-0">
                                  <Camera className="w-4 h-4" strokeWidth={1.75} />
                                </div>
                                <div>
                                  <h3 className="text-sm font-bold tracking-tight text-[#0A1410]">
                                    Pesanan Telah Sampai
                                  </h3>
                                  <p className="text-xs font-medium tracking-wide text-neutral-500">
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
                            <div className="overflow-hidden rounded-xl border border-black/8 bg-[#F5F7F6]">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={order.deliveryProofPhoto}
                                alt={`Bukti pengantaran pesanan ${order.order_code}`}
                                className="w-full max-h-64 object-cover"
                              />
                            </div>
                          </section>
                        )}

                        {isCompleted && reviewChecked && (
                          <section
                            aria-labelledby="review-card-heading"
                            className="bg-white border border-black/8 rounded-2xl p-5 space-y-4"
                          >
                            <div className="flex items-center justify-between gap-2 pb-3 border-b border-black/5">
                              <div>
                                <h3
                                  id="review-card-heading"
                                  className="text-sm font-bold tracking-tight text-[#0A1410]"
                                >
                                  {existingReview
                                    ? 'Terima Kasih atas Ulasanmu!'
                                    : 'Beri Rating & Ulasan'}
                                </h3>
                                <p className="text-xs font-medium tracking-wide text-neutral-500">
                                  {existingReview
                                    ? 'Ulasanmu tampil di halaman katalog Chescoffe'
                                    : 'Bagaimana rasa kopi dan layanan antar Chescoffe hari ini?'}
                                </p>
                              </div>
                              <span className="w-8 h-8 rounded-xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center shrink-0">
                                <Star
                                  className="w-4 h-4 fill-[#003D29]"
                                  strokeWidth={1.75}
                                />
                              </span>
                            </div>

                            {existingReview ? (
                              <div className="rounded-xl bg-[#F5F7F6] border border-black/5 p-4 space-y-2">
                                <div className="flex items-center gap-1">
                                  {[1, 2, 3, 4, 5].map((star) => (
                                    <Star
                                      key={star}
                                      className={`w-4 h-4 ${
                                        star <= existingReview.rating
                                          ? 'text-[#003D29] fill-[#003D29]'
                                          : 'text-[#D1D5DB]'
                                      }`}
                                      strokeWidth={1.75}
                                    />
                                  ))}
                                </div>
                                <p className="text-xs text-[#0A1410] leading-relaxed">
                                  &ldquo;{existingReview.comment}&rdquo;
                                </p>
                              </div>
                            ) : (
                              <form
                                onSubmit={handleSubmitReview}
                                className="space-y-3.5"
                              >
                                <div className="flex items-center gap-1.5">
                                  {[1, 2, 3, 4, 5].map((star) => {
                                    const active = star <= selectedRating;
                                    return (
                                      <motion.button
                                        key={star}
                                        type="button"
                                        whileTap={
                                          prefersReducedMotion
                                            ? undefined
                                            : { scale: 0.92 }
                                        }
                                        transition={RESPONSIVE_SPRING}
                                        onClick={() => setSelectedRating(star)}
                                        aria-label={`Beri ${star} bintang`}
                                        className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                                          active
                                            ? 'bg-[#E6F2EE] border-[#003D29] text-[#003D29]'
                                            : 'bg-[#F5F7F6] border-black/8 text-[#9CA3AF]'
                                        }`}
                                      >
                                        <Star
                                          className={`w-5 h-5 ${
                                            active ? 'fill-[#003D29]' : ''
                                          }`}
                                          strokeWidth={1.75}
                                        />
                                      </motion.button>
                                    );
                                  })}
                                  <span className="ml-2 font-mono tabular-nums text-xs font-bold text-[#003D29]">
                                    {selectedRating}/5
                                  </span>
                                </div>

                                <div>
                                  <textarea
                                    rows={3}
                                    value={reviewComment}
                                    onChange={(e) =>
                                      setReviewComment(e.target.value)
                                    }
                                    maxLength={MAX_REVIEW_COMMENT_LENGTH}
                                    placeholder="Ceritakan pengalamanmu (contoh: Kopinya creamy, gula arennya pas, kurir ramah)..."
                                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-black/10 text-xs text-[#0A1410] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15 resize-none"
                                  />
                                  <div className="mt-1 flex justify-end">
                                    <span className="font-mono tabular-nums text-[10px] text-neutral-500">
                                      {reviewComment.length}/
                                      {MAX_REVIEW_COMMENT_LENGTH}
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
                                  className="w-full h-11 rounded-full bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                                >
                                  {submittingReview ? (
                                    <Loader2
                                      className="w-4 h-4 animate-spin"
                                      strokeWidth={2}
                                    />
                                  ) : (
                                    <Send
                                      className="w-3.5 h-3.5"
                                      strokeWidth={2}
                                    />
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
                      </div>

                      {/* Order Summary & WA Support */}
                      <div className="lg:col-span-5 space-y-4">
                        <section
                          aria-labelledby="order-summary-heading"
                          className="bg-[#F5F7F6] border border-black/5 rounded-2xl p-5 space-y-4"
                        >
                          <div className="flex items-center justify-between gap-2 pb-3 border-b border-black/5">
                            <h3
                              id="order-summary-heading"
                              className="text-sm font-bold tracking-tight text-[#0A1410]"
                            >
                              Ringkasan Item
                            </h3>
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#003D29]">
                              <ShieldCheck
                                className="w-3.5 h-3.5"
                                strokeWidth={1.75}
                              />
                              <span>Privasi Terlindungi</span>
                            </span>
                          </div>

                          <div className="space-y-2.5">
                            {order.items_summary.map((item, idx) => {
                              const options = [
                                item.variant_label,
                                item.temperature,
                                item.sugar_level,
                                item.ice_level,
                                ...(item.selected_addons ?? []).map(
                                  (a) => a.label
                                ),
                              ].filter(Boolean);

                              return (
                                <div
                                  key={`${order.order_code}-item-${idx}`}
                                  className="flex items-start justify-between gap-3 text-xs"
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <p className="font-semibold text-[#0A1410]">
                                      <span className="font-mono tabular-nums mr-1.5">
                                        {item.quantity}x
                                      </span>
                                      {item.product_name}
                                    </p>
                                    {options.length > 0 && (
                                      <p className="text-[11px] text-neutral-500">
                                        {options.join(' · ')}
                                      </p>
                                    )}
                                  </div>
                                  <span className="font-mono tabular-nums font-semibold text-[#0A1410] whitespace-nowrap shrink-0">
                                    {formatRupiah(item.line_total)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>

                          {order.separate_ice && (
                            <div className="rounded-xl bg-[#E6F2EE]/80 border border-[#003D29]/20 px-3 py-2 flex items-center gap-2 text-[11px] font-medium text-[#002B1D]">
                              <Snowflake
                                className="w-3.5 h-3.5 text-[#003D29] shrink-0"
                                strokeWidth={1.75}
                              />
                              <span>
                                Es batu dipisah (Gratis) agar rasa tetap optimal
                              </span>
                            </div>
                          )}

                          <div className="pt-3 border-t border-black/5 space-y-1.5 text-xs">
                            <div className="flex justify-between text-neutral-500">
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
                                  -
                                  {formatRupiah(
                                    order.free_drink_discount_amount
                                  )}
                                </span>
                              </div>
                            )}
                            {order.voucher_discount_amount > 0 && (
                              <div className="flex justify-between text-[#003D29]">
                                <span>
                                  Voucher{' '}
                                  {order.voucher_code
                                    ? order.voucher_code
                                    : 'Promo'}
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
                                  -
                                  {formatRupiah(order.first_buyer_promo_amount)}
                                </span>
                              </div>
                            )}
                            <div className="flex justify-between text-neutral-500">
                              <span>Ongkos Kirim</span>
                              <span className="font-mono tabular-nums text-[#0A1410]">
                                {formatRupiah(order.delivery_fee)}
                              </span>
                            </div>
                            <div className="pt-2 border-t border-black/5 flex justify-between items-baseline text-sm font-bold text-[#0A1410]">
                              <span>
                                {order.payment_method === 'cod'
                                  ? 'Total Bayar (COD)'
                                  : 'Total Bayar'}
                              </span>
                              <span className="font-mono tabular-nums text-[#003D29]">
                                {formatRupiah(order.grand_total)}
                              </span>
                            </div>
                          </div>
                        </section>

                        <div className="space-y-2.5">
                          <a
                            href={saveTrackingWaUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid="save-tracking-wa-btn"
                            className="w-full h-11 rounded-full bg-white border border-[#003D29]/25 text-xs font-semibold text-[#003D29] hover:bg-[#E6F2EE] transition-colors flex items-center justify-center gap-2"
                          >
                            <MessageCircle
                              className="w-4 h-4"
                              strokeWidth={2}
                            />
                            <span>Simpan Link Tracking ke WA Saya</span>
                          </a>

                          <a
                            href={adminWaUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full h-11 rounded-full bg-[#E6F2EE] border border-[#003D29]/20 text-xs font-semibold text-[#003D29] hover:bg-[#003D29] hover:text-white transition-colors flex items-center justify-center gap-2"
                          >
                            <MessageCircle
                              className="w-4 h-4"
                              strokeWidth={2}
                            />
                            <span>Hubungi Admin WA</span>
                          </a>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.section>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Pick-Up Live Activities Tracker Card */}
            {livePhaseState && livePhaseState.phase >= 0 && (
              <section
                aria-label="Live Activities status pesanan"
                data-testid="live-activities-tracker-card"
                data-phase={String(livePhaseState.phase)}
                className="relative overflow-hidden rounded-[28px] glass-forest text-white p-5 sm:p-6 space-y-5"
              >
                {livePhaseState.showCelebration && !prefersReducedMotion && (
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
                        <Sparkles
                          className="w-3.5 h-3.5 text-amber-300"
                          strokeWidth={2}
                        />
                      ) : (
                        <span className="relative flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75" />
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                        </span>
                      )}
                      <span>{livePhaseState.badgeLabel}</span>
                    </div>

                    <h2 className="text-lg sm:text-xl tracking-tight font-bold leading-tight text-white">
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
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[#E6F2EE]/80">
                        Estimasi Siap
                      </p>
                      <p className="font-mono tabular-nums text-sm font-bold text-white mt-0.5">
                        <RollingNumber value={resolvedEtaMinutes} suffix=" mnt" />
                      </p>
                    </div>
                  )}
                </div>

                <div className="relative z-10 space-y-3">
                  <div className="h-2 rounded-full bg-white/15 overflow-hidden">
                    <motion.div
                      initial={false}
                      animate={{ width: `${livePhaseState.progressPercent}%` }}
                      transition={RESPONSIVE_SPRING}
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
                              ? Store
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
                              className="w-4 h-4"
                              strokeWidth={isCurrent ? 2 : 1.75}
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
                            {step.pickupShortLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 space-y-5 order-2 lg:order-1">
                <section
                  aria-labelledby="pickup-stepper-heading"
                  className="bg-white border border-black/8 rounded-[24px] p-5 space-y-4 shadow-xs"
                >
                  <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-black/5">
                    <h2
                      id="pickup-stepper-heading"
                      className="text-sm font-bold tracking-tight text-[#0A1410]"
                    >
                      Status Pesanan Realtime
                    </h2>
                    <span className="font-mono tabular-nums text-xs font-medium tracking-wide text-neutral-500">
                      {formatOrderTimestamp(order.created_at_ms)}
                    </span>
                  </div>

                  <motion.ol
                    variants={staggerContainerVariants}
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
                          variants={staggerItemVariants}
                          className="relative flex gap-3.5 pb-4 last:pb-0"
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
                                className={`text-sm font-semibold tracking-tight ${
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
                            <p className="mt-0.5 text-xs text-neutral-500 leading-relaxed">
                              {step.subtitle}
                            </p>
                          </div>
                        </motion.li>
                      );
                    })}
                  </motion.ol>
                </section>

                <section
                  aria-labelledby="pickup-summary-heading"
                  className="bg-white border border-black/8 rounded-[24px] p-5 space-y-4 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-black/5">
                    <h2
                      id="pickup-summary-heading"
                      className="text-sm font-bold tracking-tight text-[#0A1410]"
                    >
                      Ringkasan Item
                    </h2>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#003D29]">
                      <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Privasi Terlindungi</span>
                    </span>
                  </div>

                  <div className="rounded-xl bg-[#F5F7F6] border border-black/5 px-3.5 py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserCheck
                        className="w-4 h-4 text-[#003D29] shrink-0"
                        strokeWidth={1.75}
                      />
                      <div className="min-w-0">
                        <p className="text-[11px] text-neutral-500">Penerima</p>
                        <p className="text-xs font-semibold text-[#0A1410] truncate">
                          {order.masked_customer_name}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-[11px] text-neutral-500 shrink-0">
                      {order.order_code}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {order.items_summary.map((item, idx) => (
                      <div
                        key={`${order.order_code}-pickup-item-${idx}`}
                        className="flex items-start justify-between gap-3 text-xs"
                      >
                        <p className="font-semibold text-[#0A1410]">
                          <span className="font-mono tabular-nums mr-1.5">
                            {item.quantity}x
                          </span>
                          {item.product_name}
                        </p>
                        <span className="font-mono tabular-nums text-[#0A1410] whitespace-nowrap shrink-0">
                          {formatRupiah(item.line_total)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="pt-2 border-t border-black/5 flex justify-between items-baseline text-sm font-bold text-[#0A1410]">
                    <span>Total Bayar</span>
                    <span className="font-mono tabular-nums text-[#003D29]">
                      {formatRupiah(order.grand_total)}
                    </span>
                  </div>
                </section>

                <div className="space-y-2.5">
                  <a
                    href={saveTrackingWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="save-tracking-wa-btn"
                    className="w-full h-11 rounded-full bg-white border border-[#003D29]/30 text-xs font-semibold text-[#003D29] hover:bg-[#E6F2EE] transition-colors flex items-center justify-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4" strokeWidth={2} />
                    <span>Simpan Link Tracking ke WA Saya</span>
                  </a>

                  <a
                    href={adminWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full h-11 rounded-full bg-[#E6F2EE] border border-[#003D29]/25 text-xs font-semibold text-[#003D29] hover:bg-[#003D29] hover:text-white transition-colors flex items-center justify-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4" strokeWidth={2} />
                    <span>Hubungi Admin WA</span>
                  </a>
                </div>
              </div>

              <div className="lg:col-span-7 lg:sticky lg:top-24 order-1 lg:order-2">
                <section className="space-y-4">
                  <div className="rounded-[28px] glass-forest text-white p-6 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className="w-11 h-11 rounded-full bg-white/15 border border-white/25 text-[#E6F2EE] flex items-center justify-center shrink-0">
                          <Store className="w-5 h-5" strokeWidth={1.75} />
                        </div>
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wide text-[#E6F2EE]/80">
                            Ambil di Gerbang Cluster
                          </p>
                          <h2 className="mt-0.5 text-lg tracking-tight font-bold leading-tight text-white">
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
                          <ExternalLink
                            className="w-3.5 h-3.5"
                            strokeWidth={2}
                          />
                        </a>
                      )}
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </div>
        )}
      </div>
    </BuyerAppShell>
  );
}
