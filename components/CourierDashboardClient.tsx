'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  AnimatePresence,
  LayoutGroup,
  motion,
} from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  BellRing,
  Bike,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  CloudRain,
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  Package,
  Pause,
  Phone,
  Play,
  QrCode,
  Radio,
  RefreshCw,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useUI } from '@/context/UIContext';
import { AdminGuard } from '@/components/AdminGuard';
import { useCourierTracking } from '@/hooks/useCourierTracking';
import { formatRupiah } from '@/lib/cart-utils';
import {
  normalizeToStandardStatus,
  toWhatsAppNumber,
  type AdminOrderRecord,
} from '@/lib/admin-utils';
import {
  buildGoogleMapsNavigationLink,
  calculateRemainingDistanceKm,
  estimateCourierEtaMinutes,
  formatShortClock,
  isCourierOnTheWay,
} from '@/lib/tracking';
import {
  buildCourierOtwWhatsAppLink,
  calculateDistanceMeters,
  compressDeliveryProofImage,
  resolveDeliveryProofPhotoUrl,
} from '@/lib/courier-utils';
import {
  COURIER_REALTIME_MIN_MOVEMENT_METERS,
  COURIER_REALTIME_THROTTLE_MS,
} from '@/lib/gps-filter';
import { isValidCoordinate, OUTLET_LAT, OUTLET_LNG } from '@/lib/shipping';
import {
  POP_LAYOUT_EXIT,
  REDUCED_EXIT,
  REDUCED_STAGGER_CONTAINER_VARIANTS,
  REDUCED_STAGGER_ITEM_VARIANTS,
  RESPONSIVE_SPRING,
  STAGGER_CONTAINER_VARIANTS,
  STAGGER_ITEM_VARIANTS,
} from '@/lib/motion';
import { MotionButton } from '@/components/ui/MotionButton';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { SlideToConfirm } from '@/components/ui/SlideToConfirm';
import { SkeletonBlock } from '@/components/ui/SkeletonShimmer';
import type { OrderStatus } from '@/types';

const LightweightCourierMap = dynamic(
  () => import('@/components/LiveTrackingMapCanvas'),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-[220px] rounded-[20px] border border-black/8 bg-[#EEF2EF] p-4 flex flex-col justify-between">
        <SkeletonBlock className="h-6 w-28 rounded-full" />
        <div className="flex items-center justify-center">
          <Bike className="w-6 h-6 text-[#003D29]/60 animate-pulse" strokeWidth={1.75} />
        </div>
        <SkeletonBlock className="h-5 w-36 rounded-full" />
      </div>
    ),
  }
);

type CourierTab = 'active' | 'queue';

const DELIVERY_QUEUE_STATUSES = new Set([
  'DITERIMA',
  'CONFIRMED_COD',
  'PESANAN_MASUK',
  'DIBUAT',
  'LAGI_DIPACK',
  'SIAP_ANTAR',
  'DITERIMA_KURIR',
]);

function CourierDashboardContent() {
  const { getIdToken } = useAuth();
  const { showToast } = useUI();
  const prefersReducedMotion = useSafeReducedMotion();

  const [isOnlineShift, setIsOnlineShift] = useState(true);
  const [activeTab, setActiveTab] = useState<CourierTab>('active');
  const [orders, setOrders] = useState<AdminOrderRecord[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedOrderCode, setSelectedOrderCode] = useState<string>('');
  const [notesExpanded, setNotesExpanded] = useState(false);

  const [actionLoading, setActionLoading] = useState<
    'PICKUP' | 'COMPLETE' | 'ARRIVED_GATE' | 'DELAY_5M' | null
  >(null);
  const [gateSentOrderCode, setGateSentOrderCode] = useState<string | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [proofWebpFile, setProofWebpFile] = useState<File | null>(null);
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [originUrl, setOriginUrl] = useState('');

  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setOriginUrl(window.location.origin);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const fetchCourierOrders = useCallback(
    async (manual = false) => {
      if (manual) {
        setRefreshing(true);
        setErrorMessage(null);
      }
      try {
        const token = (await getIdToken()) || (await getIdToken(true));
        if (!token) {
          setLoadingOrders(false);
          setRefreshing(false);
          return;
        }
        const res = await fetch('/api/admin/orders?limit=60', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!res.ok) {
          throw new Error('Gagal memuat daftar order kurir.');
        }
        const data = (await res.json()) as { orders?: AdminOrderRecord[] };
        const deliveryOrders = (data.orders ?? []).filter(
          (o) =>
            o.fulfillment_type !== 'pickup' &&
            (isCourierOnTheWay(o.status) ||
              DELIVERY_QUEUE_STATUSES.has(normalizeToStandardStatus(o.status)))
        );
        setErrorMessage(null);
        setOrders(deliveryOrders);

        setSelectedOrderCode((prev) => {
          if (prev && deliveryOrders.some((o) => o.order_code === prev)) {
            return prev;
          }
          const inFlight = deliveryOrders.find((o) =>
            isCourierOnTheWay(o.status)
          );
          return inFlight?.order_code ?? deliveryOrders[0]?.order_code ?? '';
        });
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Gagal terhubung ke server.'
        );
      } finally {
        setLoadingOrders(false);
        setRefreshing(false);
      }
    },
    [getIdToken]
  );

  useEffect(() => {
    const initialTimer = window.setTimeout(() => {
      void fetchCourierOrders(false);
    }, 0);
    const interval = window.setInterval(() => {
      void fetchCourierOrders(false);
    }, 15_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [fetchCourierOrders]);

  const activeDeliveries = useMemo(
    () => orders.filter((o) => isCourierOnTheWay(o.status)),
    [orders]
  );
  const queuedDeliveries = useMemo(
    () => orders.filter((o) => !isCourierOnTheWay(o.status)),
    [orders]
  );

  const visibleOrders =
    activeTab === 'active' ? activeDeliveries : queuedDeliveries;

  const selectedOrder = useMemo(
    () => orders.find((o) => o.order_code === selectedOrderCode) ?? null,
    [orders, selectedOrderCode]
  );

  const isSelectedOnDelivery = selectedOrder
    ? isCourierOnTheWay(selectedOrder.status)
    : false;

  const {
    isTracking,
    wakeLockActive,
    rtdbConnected,
    latestAccuracy,
    lastPosition,
    error: gpsError,
    startTracking,
    stopTracking,
  } = useCourierTracking(selectedOrder?.order_code ?? '', {
    throttleMs: COURIER_REALTIME_THROTTLE_MS,
    minMovementMeters: COURIER_REALTIME_MIN_MOVEMENT_METERS,
    paused: !isOnlineShift,
  });

  // Auto-start GPS watch when an active KURIR_JALAN order is open & shift is Online
  useEffect(() => {
    if (
      isOnlineShift &&
      selectedOrder &&
      isSelectedOnDelivery &&
      !isTracking
    ) {
      void startTracking();
    }
  }, [isOnlineShift, selectedOrder, isSelectedOnDelivery, isTracking, startTracking]);

  const handleSelectOrder = useCallback((orderCode: string) => {
    setSelectedOrderCode(orderCode);
    setProofPreviewUrl(null);
    setProofWebpFile(null);
    setNotesExpanded(false);
  }, []);

  const handleToggleShift = async () => {
    const nextOnline = !isOnlineShift;
    setIsOnlineShift(nextOnline);
    if (!nextOnline && isTracking) {
      showToast('Shift dijeda — pengiriman titik GPS sementara dihentikan', 'info');
    } else if (nextOnline) {
      showToast('Shift Online aktif — siap mengantar pesanan', 'success');
      if (selectedOrder && isSelectedOnDelivery && !isTracking) {
        await startTracking();
      }
    }
  };

  const patchOrderStatus = async (
    orderCode: string,
    nextStatus: OrderStatus,
    deliveryProofPhoto?: string | null
  ) => {
    const token = (await getIdToken()) || (await getIdToken(true));
    if (!token) {
      throw new Error('Sesi kurir belum terverifikasi. Muat ulang halaman.');
    }
    const res = await fetch(
      `/api/admin/orders/${encodeURIComponent(orderCode)}/status`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          status: nextStatus,
          ...(deliveryProofPhoto ? { deliveryProofPhoto } : {}),
        }),
      }
    );
    if (!res.ok) {
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(payload.error || 'Gagal memperbarui status pesanan.');
    }
  };

  const handleSlideStartDelivery = async () => {
    if (!selectedOrder) return;
    if (!isOnlineShift) {
      setIsOnlineShift(true);
    }
    setActionLoading('PICKUP');
    setErrorMessage(null);
    try {
      await patchOrderStatus(selectedOrder.order_code, 'KURIR_JALAN');
      await startTracking();
      setActiveTab('active');
      showToast(
        `Pesanan ${selectedOrder.order_code} diambil — Live GPS aktif!`,
        'success'
      );
      await fetchCourierOrders(false);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal memulai pengantaran.';
      setErrorMessage(msg);
      showToast(msg, 'error');
      throw err;
    } finally {
      setActionLoading(null);
    }
  };

  const handleSlideCompleteDelivery = async () => {
    if (!selectedOrder) return;
    setActionLoading('COMPLETE');
    setErrorMessage(null);
    try {
      await stopTracking();
      let finalProofUrl: string | null = null;
      if (proofPreviewUrl) {
        finalProofUrl = await resolveDeliveryProofPhotoUrl(
          proofPreviewUrl,
          proofWebpFile,
          { maxAttempts: 3 }
        );
      }
      await patchOrderStatus(
        selectedOrder.order_code,
        'SELESAI',
        finalProofUrl
      );
      showToast(
        `Pesanan ${selectedOrder.order_code} selesai diantar!`,
        'success'
      );
      setProofPreviewUrl(null);
      setProofWebpFile(null);
      await fetchCourierOrders(false);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal menyelesaikan pesanan.';
      setErrorMessage(msg);
      showToast(msg, 'error');
      throw err;
    } finally {
      setActionLoading(null);
    }
  };

  const handleSendCourierSignal = async (action: 'ARRIVED_GATE' | 'DELAY_5M') => {
    if (!selectedOrder || actionLoading) return;
    setActionLoading(action);
    setErrorMessage(null);
    try {
      const token = (await getIdToken()) || (await getIdToken(true));
      if (!token) {
        throw new Error('Sesi kurir tidak valid.');
      }
      const res = await fetch(
        `/api/admin/orders/${encodeURIComponent(selectedOrder.order_code)}/courier-signal`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ action }),
        }
      );
      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error || 'Gagal mengirim notifikasi kurir.');
      }
      if (action === 'ARRIVED_GATE') {
        setGateSentOrderCode(selectedOrder.order_code);
        showToast(
          'Notifikasi "Kurir di Depan" terkirim ke pembeli & WhatsApp!',
          'success'
        );
      } else {
        showToast('Info hujan/macet (+5 menit) terkirim ke pembeli.', 'info');
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal mengirim sinyal ke pembeli.';
      setErrorMessage(msg);
      showToast(msg, 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleCameraChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsCompressingPhoto(true);
    try {
      const compressed = await compressDeliveryProofImage(file);
      setProofPreviewUrl(compressed.dataUrl);
      setProofWebpFile(compressed.file);
      showToast(`Foto bukti siap (${compressed.approxKb} KB WebP)`, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal memproses foto bukti.',
        'error'
      );
    } finally {
      setIsCompressingPhoto(false);
    }
  };

  const buyerCoords = useMemo(() => {
    if (
      selectedOrder &&
      typeof selectedOrder.delivery_lat === 'number' &&
      typeof selectedOrder.delivery_lng === 'number' &&
      isValidCoordinate(selectedOrder.delivery_lat, selectedOrder.delivery_lng)
    ) {
      return {
        lat: selectedOrder.delivery_lat,
        lng: selectedOrder.delivery_lng,
      };
    }
    return { lat: OUTLET_LAT + 0.004, lng: OUTLET_LNG + 0.003 };
  }, [selectedOrder]);

  const liveCourierOrigin = useMemo(
    () =>
      lastPosition
        ? { lat: lastPosition.lat, lng: lastPosition.lng }
        : { lat: OUTLET_LAT, lng: OUTLET_LNG },
    [lastPosition]
  );

  const distanceMeters = useMemo(
    () => calculateDistanceMeters(liveCourierOrigin, buyerCoords),
    [liveCourierOrigin, buyerCoords]
  );
  const remainingRoadKm = useMemo(
    () => calculateRemainingDistanceKm(liveCourierOrigin, buyerCoords),
    [liveCourierOrigin, buyerCoords]
  );
  const etaMinutes = useMemo(
    () => estimateCourierEtaMinutes(remainingRoadKm),
    [remainingRoadKm]
  );

  const googleMapsUrl = buildGoogleMapsNavigationLink(
    buyerCoords.lat,
    buyerCoords.lng
  );
  const buyerTelHref = selectedOrder?.customer_phone
    ? `tel:+${toWhatsAppNumber(selectedOrder.customer_phone)}`
    : null;
  const buyerWaHref =
    selectedOrder && selectedOrder.customer_phone
      ? buildCourierOtwWhatsAppLink(
          selectedOrder.customer_phone,
          selectedOrder.customer_name,
          selectedOrder.order_code,
          originUrl
            ? `${originUrl}/track/${encodeURIComponent(selectedOrder.order_code)}`
            : `/track/${encodeURIComponent(selectedOrder.order_code)}`
        )
      : null;

  const isGateNotified =
    selectedOrder !== null && gateSentOrderCode === selectedOrder.order_code;

  const containerVariants = prefersReducedMotion
    ? REDUCED_STAGGER_CONTAINER_VARIANTS
    : STAGGER_CONTAINER_VARIANTS;
  const itemVariants = prefersReducedMotion
    ? REDUCED_STAGGER_ITEM_VARIANTS
    : STAGGER_ITEM_VARIANTS;

  return (
    <div className="min-h-screen bg-[#F5F7F6] text-[#0A1410] pb-12">
      <div className="max-w-lg mx-auto min-h-screen flex flex-col md:border-x md:border-black/[0.06] bg-[#F5F7F6]">
        {/* Sticky Apple Liquid Glass Driver Header + Online/Pause Shift Toggle */}
        <header className="sticky top-0 z-40 glass-light border-t-0 border-x-0 rounded-none px-4 py-3 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Link
                href="/admin"
                aria-label="Kembali ke Dashboard Admin"
                className="w-9 h-9 rounded-full bg-white/90 border border-black/8 flex items-center justify-center text-[#0A1410] hover:border-[#003D29]/40 transition-colors shrink-0"
              >
                <ArrowLeft className="w-4 h-4" strokeWidth={2} />
              </Link>
              <div className="min-w-0">
                <p className="text-xs font-medium tracking-wide text-neutral-500">
                  Chescoffe Driver Partner
                </p>
                <h1 className="text-base font-bold tracking-tight leading-tight text-[#0A1410] truncate">
                  Mode Kurir Live
                </h1>
              </div>
            </div>

            {/* Online / Pause Shift Toggle */}
            <MotionButton
              type="button"
              onClick={() => void handleToggleShift()}
              data-testid="courier-shift-toggle"
              aria-pressed={isOnlineShift}
              className={`h-10 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0 shadow-xs ${
                isOnlineShift
                  ? 'bg-[#003D29] text-white'
                  : 'bg-amber-100 text-amber-900 border border-amber-300'
              }`}
            >
              {isOnlineShift ? (
                <>
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                  </span>
                  <span>Online</span>
                  <Pause className="w-3.5 h-3.5 opacity-80" strokeWidth={2} />
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" strokeWidth={2} />
                  <span>Pause Shift</span>
                </>
              )}
            </MotionButton>
          </div>

          {/* Live Telemetry Pills: GPS Accuracy + Firebase RTDB Status + Wake Lock */}
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                data-testid="courier-gps-accuracy-badge"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-medium tabular-nums ${
                  latestAccuracy !== null && latestAccuracy <= 40
                    ? 'bg-[#E6F2EE] border-[#003D29]/20 text-[#003D29]'
                    : latestAccuracy !== null
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-white border-black/8 text-neutral-500'
                }`}
              >
                <Compass className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>
                  {latestAccuracy !== null
                    ? `GPS ±${Math.round(latestAccuracy)} m`
                    : isTracking
                      ? 'Mencari GPS...'
                      : 'GPS Standby'}
                </span>
              </span>

              <span
                data-testid="courier-rtdb-status-badge"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-medium ${
                  rtdbConnected
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                {rtdbConnected ? (
                  <Wifi className="w-3.5 h-3.5" strokeWidth={1.75} />
                ) : (
                  <WifiOff className="w-3.5 h-3.5" strokeWidth={1.75} />
                )}
                <span>{rtdbConnected ? 'RTDB Live' : 'RTDB Offline'}</span>
              </span>

              {wakeLockActive && (
                <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-black/8 text-neutral-600 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#003D29]" strokeWidth={1.75} />
                  <span>Layar Aktif</span>
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => void fetchCourierOrders(true)}
              aria-label="Muat ulang daftar order"
              className="w-8 h-8 rounded-full bg-white border border-black/8 text-[#003D29] flex items-center justify-center hover:bg-[#E6F2EE] transition-colors cursor-pointer shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                strokeWidth={2}
              />
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 py-4 space-y-4">
          {/* Error / GPS Notice Banner */}
          <AnimatePresence mode="popLayout">
            {(errorMessage || gpsError) && (
              <motion.div
                key="courier-alert"
                layout
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? REDUCED_EXIT : POP_LAYOUT_EXIT}
                transition={RESPONSIVE_SPRING}
                role="alert"
                className="rounded-[20px] bg-amber-50 border border-amber-300/60 p-4 flex items-start gap-3 text-xs text-amber-950"
              >
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" strokeWidth={1.75} />
                <p className="leading-relaxed font-medium">
                  {errorMessage || gpsError}
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Segmented Tabs with Shared layoutId="activePill" */}
          <LayoutGroup id="courier-order-tabs">
            <div
              role="tablist"
              aria-label="Filter pengantaran kurir"
              className="glass-card-list rounded-full p-1.5 grid grid-cols-2 gap-1.5"
            >
              {(
                [
                  {
                    id: 'active',
                    label: 'Sedang Diantar',
                    count: activeDeliveries.length,
                  },
                  {
                    id: 'queue',
                    label: 'Siap Diambil',
                    count: queuedDeliveries.length,
                  },
                ] as const
              ).map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative h-10 rounded-full text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      isActive ? 'text-white' : 'text-neutral-600 hover:text-[#003D29]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="activePill"
                        transition={RESPONSIVE_SPRING}
                        className="absolute inset-0 rounded-full bg-[#003D29] shadow-[0_6px_16px_rgba(0,61,41,0.24)]"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                    <span
                      className={`relative z-10 font-mono tabular-nums text-[11px] px-2 py-0.5 rounded-full ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-[#F5F7F6] text-neutral-600'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </LayoutGroup>

          {/* Order Selector Strip */}
          {loadingOrders ? (
            <div className="space-y-3">
              <SkeletonBlock className="h-24 rounded-[24px]" />
              <SkeletonBlock className="h-56 rounded-[24px]" />
            </div>
          ) : orders.length === 0 ? (
            <section className="glass-card-list rounded-[24px] p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-[#E6F2EE] text-[#003D29] flex items-center justify-center mx-auto">
                <Bike className="w-5 h-5" strokeWidth={1.75} />
              </div>
              <h2 className="text-base font-bold tracking-tight leading-tight text-[#0A1410]">
                Belum ada pengantaran aktif
              </h2>
              <p className="text-xs font-medium tracking-wide text-neutral-500 max-w-xs mx-auto leading-relaxed">
                Pesanan pesan-antar yang masuk atau sedang diracik barista akan muncul otomatis di sini.
              </p>
            </section>
          ) : (
            <>
              {/* Horizontal Selectable Order Pills */}
              {visibleOrders.length > 0 ? (
                <motion.div
                  key={activeTab}
                  variants={containerVariants}
                  initial="hidden"
                  animate="visible"
                  className="flex gap-3 overflow-x-auto no-scrollbar pb-1"
                >
                  {visibleOrders.map((ord) => {
                    const isSelected = ord.order_code === selectedOrder?.order_code;
                    const onRoad = isCourierOnTheWay(ord.status);
                    return (
                      <motion.button
                        key={ord.order_code}
                        variants={itemVariants}
                        layout
                        type="button"
                        onClick={() => handleSelectOrder(ord.order_code)}
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                        className={`min-w-[210px] p-4 rounded-[24px] text-left border transition-all cursor-pointer shrink-0 space-y-1.5 ${
                          isSelected
                            ? 'bg-[#003D29] text-white border-[#003D29] shadow-[0_12px_26px_rgba(0,61,41,0.24)]'
                            : 'bg-white text-[#0A1410] border-black/8 hover:border-[#003D29]/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono tabular-nums text-xs font-bold">
                            {ord.order_code}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              isSelected
                                ? 'bg-white/20 text-white'
                                : onRoad
                                  ? 'bg-[#E6F2EE] text-[#003D29]'
                                  : 'bg-neutral-100 text-neutral-600'
                            }`}
                          >
                            {onRoad ? 'Di Jalan' : ord.status}
                          </span>
                        </div>
                        <p className="text-sm font-bold tracking-tight truncate">
                          {ord.customer_name}
                        </p>
                        <p
                          className={`text-xs truncate ${
                            isSelected ? 'text-white/75' : 'text-neutral-500'
                          }`}
                        >
                          {ord.delivery_address || 'Pin koordinat pembeli'}
                        </p>
                      </motion.button>
                    );
                  })}
                </motion.div>
              ) : (
                <div className="glass-card-list rounded-[24px] p-4 text-center text-xs font-medium text-neutral-500">
                  {activeTab === 'active'
                    ? 'Tidak ada pesanan yang sedang di jalan. Cek tab Siap Diambil.'
                    : 'Semua antrean sudah diambil kurir.'}
                </div>
              )}

              {/* Active Delivery Workspace Card */}
              {selectedOrder && (
                <motion.section
                  layout
                  transition={RESPONSIVE_SPRING}
                  aria-label="Detail pengantaran aktif"
                  className="space-y-4"
                >
                  {/* Lightweight Live Route Map + Quick Google Maps & Distance Metrics */}
                  <div className="glass-card-list rounded-[28px] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium tracking-wide text-neutral-500">
                          Navigasi Pengantaran
                        </p>
                        <h2 className="text-base font-bold tracking-tight leading-tight text-[#0A1410] truncate">
                          {selectedOrder.customer_name}
                        </h2>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="px-3 py-1.5 rounded-2xl bg-[#E6F2EE] text-[#003D29] text-right">
                          <p className="text-[10px] font-bold uppercase tracking-wide opacity-80">
                            ETA
                          </p>
                          <p className="text-xs font-bold font-mono tabular-nums">
                            <RollingNumber value={etaMinutes} suffix=" mnt" />
                          </p>
                        </div>
                        <div className="px-3 py-1.5 rounded-2xl bg-[#F5F7F6] border border-black/6 text-[#0A1410] text-right">
                          <p className="text-[10px] font-medium uppercase tracking-wide text-neutral-500">
                            Jarak
                          </p>
                          <p className="text-xs font-bold font-mono tabular-nums">
                            {Number.isFinite(distanceMeters) && distanceMeters < 1000 ? (
                              <RollingNumber value={distanceMeters} suffix=" m" />
                            ) : (
                              <RollingNumber
                                value={remainingRoadKm}
                                decimals={1}
                                suffix=" km"
                              />
                            )}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-[20px] overflow-hidden border border-black/8">
                      <LightweightCourierMap
                        customerCoords={buyerCoords}
                        courierCoords={
                          lastPosition
                            ? { lat: lastPosition.lat, lng: lastPosition.lng }
                            : null
                        }
                        courierHeading={lastPosition?.heading ?? null}
                        showCourierMarker={isSelectedOnDelivery || isTracking}
                        phase={isSelectedOnDelivery ? 2 : 1}
                        heightClassName="h-[220px]"
                      />
                    </div>

                    {/* Broadcast Telemetry Footer */}
                    <div className="flex items-center justify-between gap-2 text-xs text-neutral-500 px-1">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Radio
                          className={`w-3.5 h-3.5 ${
                            isTracking && isOnlineShift
                              ? 'text-emerald-600'
                              : 'text-neutral-400'
                          }`}
                          strokeWidth={1.75}
                        />
                        <span>
                          {isTracking && isOnlineShift
                            ? 'Broadcast RTDB tiap 1.8 dtk'
                            : !isOnlineShift
                              ? 'Shift Dijeda'
                              : 'GPS belum disiarkan'}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-[11px]">
                        {lastPosition
                          ? `${formatShortClock(lastPosition.updatedAt)}${
                              lastPosition.heading !== null
                                ? ` · ${lastPosition.heading} deg`
                                : ''
                            }`
                          : '--:--:--'}
                      </span>
                    </div>

                    {/* Quick Action Row: Buka Google Maps + 1-Tap Kurir di Depan */}
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      {googleMapsUrl ? (
                        <a
                          href={googleMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid="courier-open-gmaps"
                          className="h-12 px-4 rounded-2xl bg-[#F5F7F6] border border-black/10 text-[#0A1410] hover:border-[#003D29]/40 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                        >
                          <Navigation className="w-4 h-4 text-[#003D29]" strokeWidth={2} />
                          <span>Google Maps</span>
                          <ExternalLink className="w-3.5 h-3.5 opacity-60" strokeWidth={2} />
                        </a>
                      ) : (
                        <div className="h-12 px-4 rounded-2xl bg-neutral-100 text-neutral-400 text-xs font-semibold inline-flex items-center justify-center gap-2">
                          <MapPin className="w-4 h-4" strokeWidth={1.75} />
                          <span>Pin Belum Ada</span>
                        </div>
                      )}

                      <motion.button
                        layout
                        type="button"
                        disabled={!isSelectedOnDelivery || actionLoading === 'ARRIVED_GATE'}
                        onClick={() => void handleSendCourierSignal('ARRIVED_GATE')}
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                        data-testid="courier-arrived-gate-btn"
                        className={`h-12 px-4 rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-45 ${
                          isGateNotified
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[#E6F2EE] text-[#003D29] border border-[#003D29]/25 hover:bg-[#003D29] hover:text-white'
                        }`}
                      >
                        {actionLoading === 'ARRIVED_GATE' ? (
                          <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
                        ) : isGateNotified ? (
                          <Check className="w-4 h-4" strokeWidth={2} />
                        ) : (
                          <BellRing className="w-4 h-4" strokeWidth={2} />
                        )}
                        <span>{isGateNotified ? 'Notif Terkirim' : 'Kurir di Depan'}</span>
                      </motion.button>
                    </div>
                  </div>

                  {/* Buyer Address, Payment COD/QRIS & Contact Card */}
                  <div className="glass-card-list rounded-[24px] p-4 sm:p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono tabular-nums text-xs font-bold text-[#003D29]">
                            {selectedOrder.order_code}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              selectedOrder.payment_method === 'cod'
                                ? 'bg-amber-50 text-amber-900 border border-amber-300/70'
                                : 'bg-[#E6F2EE] text-[#003D29]'
                            }`}
                          >
                            {selectedOrder.payment_method === 'cod' ? (
                              <>
                                <Banknote className="w-3.5 h-3.5" strokeWidth={2} />
                                <span>Tagih COD</span>
                              </>
                            ) : (
                              <>
                                <QrCode className="w-3.5 h-3.5" strokeWidth={2} />
                                <span>QRIS Lunas</span>
                              </>
                            )}
                          </span>
                        </div>
                        <p className="text-sm font-bold tracking-tight leading-snug text-[#0A1410]">
                          {selectedOrder.delivery_address || 'Alamat via pin peta'}
                        </p>
                        {selectedOrder.delivery_landmark && (
                          <p className="text-xs font-medium text-neutral-500">
                            Patokan: {selectedOrder.delivery_landmark}
                          </p>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-[11px] font-medium text-neutral-500">
                          Total
                        </p>
                        <p className="font-mono tabular-nums text-sm font-bold text-[#003D29]">
                          {formatRupiah(selectedOrder.grand_total)}
                        </p>
                      </div>
                    </div>

                    {/* Accordion Items & Notes with Framer Motion layout */}
                    <motion.div
                      layout
                      transition={RESPONSIVE_SPRING}
                      className="rounded-2xl bg-[#F5F7F6] border border-black/6 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setNotesExpanded((prev) => !prev)}
                        aria-expanded={notesExpanded}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-[#0A1410] cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Package className="w-4 h-4 text-[#003D29]" strokeWidth={1.75} />
                          <span>
                            Daftar Minuman (
                            <span className="tabular-nums">
                              {selectedOrder.items_summary.reduce(
                                (sum, i) => sum + i.quantity,
                                0
                              )}
                            </span>{' '}
                            cup)
                          </span>
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 text-neutral-500 transition-transform ${
                            notesExpanded ? 'rotate-180' : ''
                          }`}
                          strokeWidth={2}
                        />
                      </button>

                      <AnimatePresence initial={false}>
                        {notesExpanded && (
                          <motion.div
                            key="courier-items-body"
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={RESPONSIVE_SPRING}
                            className="px-3.5 pb-3 space-y-2 border-t border-black/6 pt-2.5"
                          >
                            {selectedOrder.items_summary.map((item, idx) => (
                              <div
                                key={`${selectedOrder.order_code}-item-${idx}`}
                                className="flex items-start justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-[#0A1410]">
                                    <span className="font-mono tabular-nums mr-1">
                                      {item.quantity}x
                                    </span>
                                    {item.product_name}
                                  </p>
                                  <p className="text-[11px] text-neutral-500">
                                    {[item.temperature, item.sugar_level, item.note]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </p>
                                </div>
                                <span className="font-mono tabular-nums font-semibold text-[#0A1410] shrink-0">
                                  {formatRupiah(item.line_total)}
                                </span>
                              </div>
                            ))}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.div>

                    {/* Quick Buyer Contact & Delay Signal */}
                    <div className="grid grid-cols-3 gap-2.5 pt-1">
                      {buyerTelHref && (
                        <a
                          href={buyerTelHref}
                          className="h-10 rounded-full bg-white border border-black/10 text-xs font-bold text-[#0A1410] hover:border-[#003D29]/40 inline-flex items-center justify-center gap-1.5"
                        >
                          <Phone className="w-3.5 h-3.5 text-[#003D29]" strokeWidth={2} />
                          <span>Telepon</span>
                        </a>
                      )}
                      {buyerWaHref && (
                        <a
                          href={buyerWaHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-10 rounded-full bg-[#E6F2EE] text-xs font-bold text-[#003D29] hover:bg-[#d5eae2] inline-flex items-center justify-center gap-1.5"
                        >
                          <MessageCircle className="w-3.5 h-3.5" strokeWidth={2} />
                          <span>Chat WA</span>
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={!isSelectedOnDelivery || actionLoading === 'DELAY_5M'}
                        onClick={() => void handleSendCourierSignal('DELAY_5M')}
                        className="h-10 rounded-full bg-amber-50 border border-amber-300/70 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-45 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <CloudRain className="w-3.5 h-3.5" strokeWidth={2} />
                        <span>+5 Mnt</span>
                      </button>
                    </div>
                  </div>

                  {/* Optional Proof Photo Upload when Delivering */}
                  {isSelectedOnDelivery && (
                    <div className="glass-card-list rounded-[24px] p-4 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span className="w-9 h-9 rounded-full bg-[#E6F2EE] text-[#003D29] flex items-center justify-center shrink-0">
                            <Camera className="w-4 h-4" strokeWidth={1.75} />
                          </span>
                          <div>
                            <p className="text-xs font-bold text-[#0A1410]">
                              Foto Bukti Pengantaran
                            </p>
                            <p className="text-[11px] font-medium text-neutral-500">
                              Opsional · otomatis dikompresi WebP ringan
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => cameraInputRef.current?.click()}
                          disabled={isCompressingPhoto}
                          className="h-9 px-3.5 rounded-full bg-[#003D29] text-white text-xs font-bold hover:bg-[#002B1D] transition-colors inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          {isCompressingPhoto ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />
                          ) : (
                            <Camera className="w-3.5 h-3.5" strokeWidth={2} />
                          )}
                          <span>{proofPreviewUrl ? 'Ulangi' : 'Ambil Foto'}</span>
                        </button>
                      </div>

                      <input
                        ref={cameraInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handleCameraChange}
                        className="hidden"
                      />

                      {proofPreviewUrl && (
                        <div className="overflow-hidden rounded-2xl border border-black/8 bg-[#F5F7F6]">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={proofPreviewUrl}
                            alt="Preview foto bukti pengantaran"
                            className="w-full max-h-44 object-cover"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Slide-to-Action Gesture (Anti-Misclick While Riding) */}
                  <div className="pt-1">
                    {!isSelectedOnDelivery ? (
                      <SlideToConfirm
                        testId="slide-start-delivery"
                        label="Geser untuk Ambil Pesanan"
                        loadingLabel="Mengaktifkan GPS & Status..."
                        confirmedLabel="Pesanan Diambil"
                        isLoading={actionLoading === 'PICKUP'}
                        onConfirm={handleSlideStartDelivery}
                        icon={<Bike className="w-5 h-5" strokeWidth={2} />}
                        tone="forest"
                      />
                    ) : (
                      <SlideToConfirm
                        testId="slide-complete-delivery"
                        label="Geser untuk Selesaikan Pesanan"
                        loadingLabel="Menyelesaikan Pesanan..."
                        confirmedLabel="Pesanan Selesai"
                        isLoading={actionLoading === 'COMPLETE'}
                        onConfirm={handleSlideCompleteDelivery}
                        icon={<CheckCircle2 className="w-5 h-5" strokeWidth={2} />}
                        tone="emerald"
                      />
                    )}
                  </div>
                </motion.section>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export function CourierDashboardClient() {
  return (
    <AdminGuard>
      <CourierDashboardContent />
    </AdminGuard>
  );
}
