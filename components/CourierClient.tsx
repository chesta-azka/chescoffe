'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Banknote,
  BellRing,
  Camera,
  CheckCircle2,
  CloudRain,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  QrCode,
  Radio,
  ReceiptText,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/context/AuthContext';
import { AdminGuard } from '@/components/AdminGuard';
import { useCourierTracking } from '@/hooks/useCourierTracking';
import { formatRupiah } from '@/lib/cart-utils';
import {
  getOrderStatusMeta,
  normalizeToStandardStatus,
  toWhatsAppNumber,
  type AdminOrderItem,
} from '@/lib/admin-utils';
import {
  buildGoogleMapsNavigationLink,
  formatShortClock,
} from '@/lib/tracking';
import {
  buildCourierArrivedWhatsAppLink,
  buildCourierOtwWhatsAppLink,
  compressDeliveryProofImage,
  DELIVERY_GEOFENCE_RADIUS_METERS,
  evaluateDeliveryGeofence,
  resolveDeliveryProofPhotoUrl,
} from '@/lib/courier-utils';
import { MotionButton } from '@/components/ui/MotionButton';
import { SkeletonBlock } from '@/components/ui/SkeletonShimmer';
import type { OrderStatus } from '@/types';

interface CourierClientProps {
  orderCode: string;
}

interface CourierOrderSnapshot {
  order_code: string;
  user_id: string | null;
  customer_uid: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  delivery_landmark: string;
  delivery_lat: number | null;
  delivery_lng: number | null;
  distance_km: number | null;
  subtotal: number;
  member_discount_amount: number;
  free_drink_discount_amount: number;
  delivery_fee: number;
  grand_total: number;
  payment_method: string;
  status: OrderStatus;
  deliveryProofPhoto: string | null;
  loyalty_stamp_awarded: boolean;
  items_summary: AdminOrderItem[];
}

function CourierModeContent({ orderCode }: CourierClientProps) {
  const router = useRouter();
  const { getIdToken } = useAuth();
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const {
    isTracking,
    wakeLockSupported,
    wakeLockActive,
    onDisconnectArmed,
    lastPosition,
    error: gpsError,
    startTracking,
    stopTracking,
  } = useCourierTracking(orderCode);

  const [order, setOrder] = useState<CourierOrderSnapshot | null>(null);
  const [loading, setLoading] = useState(Boolean(db));
  const [isStarting, setIsStarting] = useState(false);
  const [confirmFinishOpen, setConfirmFinishOpen] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const [uploadStatusText, setUploadStatusText] = useState<string | null>(null);
  const [sendingSignal, setSendingSignal] = useState<'DELAY_5M' | 'ARRIVED_GATE' | null>(null);
  const [signalFeedback, setSignalFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [origin, setOrigin] = useState<string>('');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setOrigin(window.location.origin);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Delivery proof photo state (Canvas compressed 480px WebP <80KB)
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [proofWebpFile, setProofWebpFile] = useState<File | null>(null);
  const [proofSizeKb, setProofSizeKb] = useState<number | null>(null);
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);

  // Emergency GPS drift override with explicit confirmation step
  const [emergencyDrawerOpen, setEmergencyDrawerOpen] = useState(false);
  const [emergencyConfirmed, setEmergencyConfirmed] = useState(false);

  useEffect(() => {
    if (!db) {
      return;
    }

    const activeDb = db;
    const normalizedCode = orderCode.trim().toUpperCase();
    let cancelled = false;
    let fallbackUnsub: (() => void) | null = null;
    let fallbackAttempted = false;

    const applySnapshotData = (data: DocumentData) => {
      const rawItems = Array.isArray(data.items_summary)
        ? data.items_summary
        : [];
      const items: AdminOrderItem[] = rawItems.map(
        (entry: Record<string, unknown>) => ({
          product_id: String(entry.product_id ?? ''),
          product_name: String(entry.product_name ?? 'Menu Chescoffe'),
          temperature: String(entry.temperature ?? 'Ice'),
          sugar_level: String(entry.sugar_level ?? 'Normal'),
          selected_addons: Array.isArray(entry.selected_addons)
            ? (entry.selected_addons as AdminOrderItem['selected_addons'])
            : [],
          note: typeof entry.note === 'string' ? entry.note : '',
          quantity: Number(entry.quantity ?? 1),
          unit_price: Number(entry.unit_price ?? 0),
          line_total: Number(entry.line_total ?? 0),
        })
      );

      const existingProof =
        typeof data.deliveryProofPhoto === 'string' &&
        data.deliveryProofPhoto.trim()
          ? data.deliveryProofPhoto.trim()
          : null;

      setOrder({
        order_code: String(data.order_code ?? normalizedCode),
        user_id: typeof data.user_id === 'string' ? data.user_id : null,
        customer_uid: String(data.customer_uid ?? 'guest'),
        customer_name: String(data.customer_name ?? 'Pelanggan'),
        customer_phone: String(data.customer_phone ?? ''),
        delivery_address: String(data.delivery_address ?? ''),
        delivery_landmark: String(data.delivery_landmark ?? ''),
        delivery_lat:
          typeof data.delivery_lat === 'number' ? data.delivery_lat : null,
        delivery_lng:
          typeof data.delivery_lng === 'number' ? data.delivery_lng : null,
        distance_km:
          typeof data.distance_km === 'number' ? data.distance_km : null,
        subtotal: Number(data.subtotal ?? 0),
        member_discount_amount: Number(data.member_discount_amount ?? 0),
        free_drink_discount_amount: Number(
          data.free_drink_discount_amount ?? 0
        ),
        delivery_fee: Number(data.delivery_fee ?? 0),
        grand_total: Number(data.grand_total ?? 0),
        payment_method: String(data.payment_method ?? 'qris'),
        status: (data.status as OrderStatus) ?? 'DITERIMA_KURIR',
        deliveryProofPhoto: existingProof,
        loyalty_stamp_awarded: Boolean(
          data.loyalty_stamp_awarded ?? data.stampAwarded
        ),
        items_summary: items,
      });

      if (existingProof) {
        setProofPreviewUrl((prev) => prev ?? existingProof);
      }
      setLoading(false);
    };

    const unsubscribe = onSnapshot(
      doc(activeDb, 'orders', normalizedCode),
      async (snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          applySnapshotData(snap.data());
          return;
        }

        if (!fallbackAttempted) {
          fallbackAttempted = true;
          try {
            const fallbackQuery = query(
              collection(activeDb, 'orders'),
              where('order_code', '==', normalizedCode),
              limit(1)
            );
            const fallbackSnap = await getDocs(fallbackQuery);
            if (cancelled) return;
            if (!fallbackSnap.empty) {
              const matchedDoc = fallbackSnap.docs[0];
              fallbackUnsub = onSnapshot(
                matchedDoc.ref,
                (altSnap) => {
                  if (cancelled) return;
                  if (altSnap.exists()) {
                    applySnapshotData(altSnap.data());
                  } else {
                    setOrder(null);
                    setLoading(false);
                  }
                },
                () => {
                  if (!cancelled) setLoading(false);
                }
              );
              return;
            }
          } catch {
            // Fall through to not found state
          }
        }

        if (!fallbackUnsub) {
          setOrder(null);
          setLoading(false);
        }
      },
      () => {
        if (!cancelled) setLoading(false);
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
      if (fallbackUnsub) fallbackUnsub();
    };
  }, [orderCode]);

  const geofence = useMemo(() => {
    if (
      !order ||
      typeof order.delivery_lat !== 'number' ||
      typeof order.delivery_lng !== 'number'
    ) {
      return evaluateDeliveryGeofence(null, null);
    }
    return evaluateDeliveryGeofence(
      lastPosition ? { lat: lastPosition.lat, lng: lastPosition.lng } : null,
      { lat: order.delivery_lat, lng: order.delivery_lng },
      DELIVERY_GEOFENCE_RADIUS_METERS
    );
  }, [lastPosition, order]);

  const syncOrderAndPublicTracking = async (
    nextStatus: OrderStatus,
    proofUrl?: string | null
  ) => {
    const idToken = (await getIdToken()) || (await getIdToken(true));
    if (!idToken) {
      throw new Error(
        'Sesi admin tidak valid atau belum siap. Silakan muat ulang atau masuk kembali.'
      );
    }

    const apiRes = await fetch(
      `/api/admin/orders/${encodeURIComponent(orderCode)}/status`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          status: nextStatus,
          ...(proofUrl ? { deliveryProofPhoto: proofUrl } : {}),
        }),
      }
    );

    if (!apiRes.ok) {
      const errPayload = (await apiRes.json().catch(() => ({}))) as {
        error?: string;
      };
      throw new Error(
        errPayload.error || 'Gagal memperbarui status pesanan di server.'
      );
    }
  };

  const handleStartDelivery = async () => {
    setActionError(null);
    if (!db) {
      setActionError('Sambungan database Firebase sedang diputuskan.');
      return;
    }
    setIsStarting(true);
    try {
      await syncOrderAndPublicTracking('KURIR_JALAN');
      await startTracking();
    } catch (err) {
      console.error('Failed to start courier delivery:', err);
      setActionError(
        'Gagal memperbarui status pesanan ke KURIR_JALAN. Coba lagi.'
      );
    } finally {
      setIsStarting(false);
    }
  };

  const handleCameraPhotoSelect = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setActionError(null);
    setIsCompressingPhoto(true);
    try {
      const compressed = await compressDeliveryProofImage(file);
      setProofPreviewUrl(compressed.dataUrl);
      setProofWebpFile(compressed.file);
      setProofSizeKb(compressed.approxKb);
    } catch (err) {
      console.error('Photo compression error:', err);
      setActionError(
        err instanceof Error
          ? err.message
          : 'Gagal memproses foto WebP bukti pengantaran. Coba ambil foto ulang.'
      );
    } finally {
      setIsCompressingPhoto(false);
    }
  };

  const handleSendQuickSignal = async (action: 'DELAY_5M' | 'ARRIVED_GATE') => {
    if (sendingSignal) return;
    setActionError(null);
    setSignalFeedback(null);
    setSendingSignal(action);
    try {
      const idToken = (await getIdToken()) || (await getIdToken(true));
      if (!idToken) {
        throw new Error(
          'Sesi kurir belum terverifikasi. Muat ulang halaman dan coba lagi.'
        );
      }

      const res = await fetch(
        `/api/admin/orders/${encodeURIComponent(orderCode)}/courier-signal`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ action }),
        }
      );
      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(payload.error || 'Gagal mengirim pembaruan ke pembeli.');
      }

      setSignalFeedback(
        action === 'DELAY_5M'
          ? 'Estimasi +5 menit & status hujan/macet berhasil dikirim ke pembeli.'
          : 'Notifikasi tiba di depan gerbang berhasil dikirim ke pembeli.'
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Gagal mengirim sinyal kurir ke pembeli.'
      );
    } finally {
      setSendingSignal(null);
    }
  };

  const handleCompleteDelivery = async () => {
    setActionError(null);
    if (!order) {
      setActionError('Data pesanan belum dimuat.');
      return;
    }
    if (!proofPreviewUrl) {
      setActionError(
        'Foto bukti pengantaran wajib diambil sebelum menyelesaikan pesanan.'
      );
      return;
    }

    setIsCompleting(true);
    setUploadStatusText('Menyimpan foto...');
    try {
      // 1. Stop live GPS stream, release Wake Lock, and remove ephemeral RTDB node
      await stopTracking();

      // 2. Upload strictly validated WebP to Cloudinary with 3x auto-retry, else compressed WebP fallback
      const finalProofUrl = await resolveDeliveryProofPhotoUrl(
        proofPreviewUrl,
        proofWebpFile,
        {
          maxAttempts: 3,
          onAttempt: (attempt) => {
            setUploadStatusText(
              attempt > 1
                ? `Menyimpan foto... (${attempt}/3)`
                : 'Menyimpan foto...'
            );
          },
        }
      );

      // 3. Persist SELESAI + deliveryProofPhoto + completedAt + auto-increment loyalty stamp
      await syncOrderAndPublicTracking('SELESAI', finalProofUrl);

      setConfirmFinishOpen(false);
      router.push('/admin');
    } catch (err) {
      console.error('Failed to complete courier delivery:', err);
      setActionError('Gagal menyelesaikan pesanan. Coba lagi.');
    } finally {
      setUploadStatusText(null);
      setIsCompleting(false);
    }
  };

  const trackAbsoluteUrl = origin
    ? `${origin}/track/${encodeURIComponent(orderCode)}`
    : `/track/${encodeURIComponent(orderCode)}`;

  const navMapsUrl = buildGoogleMapsNavigationLink(
    order?.delivery_lat,
    order?.delivery_lng
  );
  const waOtwUrl = order?.customer_phone
    ? buildCourierOtwWhatsAppLink(
        order.customer_phone,
        order.customer_name,
        order.order_code,
        trackAbsoluteUrl
      )
    : null;
  const waArrivedUrl = order?.customer_phone
    ? buildCourierArrivedWhatsAppLink(
        order.customer_phone,
        order.customer_name,
        order.order_code
      )
    : null;
  const telHref = order?.customer_phone
    ? `tel:+${toWhatsAppNumber(order.customer_phone)}`
    : null;

  const normalizedStatus = order
    ? normalizeToStandardStatus(order.status)
    : 'DITERIMA_KURIR';
  const isCompleted = normalizedStatus === 'SELESAI';
  const isCod = order?.payment_method === 'cod';
  const showWakeLockWarning =
    !wakeLockSupported || (isTracking && !wakeLockActive);

  const geofenceSatisfied = geofence.withinRadius || emergencyConfirmed;
  const canCompleteDelivery =
    !isCompleted &&
    !isCompleting &&
    !isCompressingPhoto &&
    Boolean(proofPreviewUrl) &&
    geofenceSatisfied;

  return (
    <div className="max-w-[520px] mx-auto min-h-screen bg-[#F5F7F6] border-x border-black/5 flex flex-col">
      {/* High-Contrast Sticky Header */}
      <header className="sticky top-0 z-40 h-16 bg-white/80 backdrop-blur-md backdrop-saturate-150 border-b border-black/5 px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href="/admin"
            aria-label="Kembali ke Dashboard Admin"
            className="w-10 h-10 rounded-xl bg-white border border-[#E5E7EB] text-[#0A1410] flex items-center justify-center shrink-0 hover:border-[#003D29]/40 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
          </Link>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#003D29]">
              Mode Kurir Chescoffe
            </p>
            <h1 className="font-mono tabular-nums text-sm font-semibold text-[#0A1410] truncate">
              {orderCode}
            </h1>
          </div>
        </div>

        {/* Live GPS Status Pill */}
        <div className="bg-white border border-[#E5E7EB] rounded-xl px-3 py-1.5 flex items-center gap-2 shrink-0">
          <span className="relative flex h-2.5 w-2.5">
            {isTracking && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#003D29] opacity-60" />
            )}
            <span
              className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                isTracking ? 'bg-[#003D29]' : 'bg-[#D1D5DB]'
              }`}
            />
          </span>
          <div className="text-left leading-tight">
            <p className="text-[11px] font-semibold text-[#0A1410]">
              {isTracking ? 'GPS Live' : 'GPS Standby'}
            </p>
            <p className="font-mono tabular-nums text-[10px] text-[#4B5563]">
              {lastPosition
                ? formatShortClock(lastPosition.updatedAt)
                : '--:--:--'}
            </p>
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 py-5 space-y-4 pb-10">
        {/* Wake Lock Warning / Active Banners */}
        {showWakeLockWarning && (
          <div
            role="status"
            className="bg-white border border-[#B45309]/35 rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-[#B45309]"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            <span>Jangan kunci layar HP agar GPS tetap terkirim.</span>
          </div>
        )}

        {isTracking && wakeLockActive && (
          <div className="bg-[#E6F2EE] border border-[#003D29]/25 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-[#003D29]">
            <span className="inline-flex items-center gap-2 font-semibold">
              <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={1.5} />
              <span>
                Wake Lock aktif
                {onDisconnectArmed ? ' · Auto-hapus saat offline' : ''}
              </span>
            </span>
            <span className="font-mono tabular-nums text-[11px] font-semibold">
              4s
            </span>
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            <SkeletonBlock className="h-44 rounded-2xl border border-[#E5E7EB]" />
            <SkeletonBlock className="h-32 rounded-2xl border border-[#E5E7EB]" />
          </div>
        ) : !order ? (
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 text-center space-y-3">
            <p className="text-sm font-semibold text-[#0A1410]">
              Pesanan {orderCode} tidak ditemukan
            </p>
            <p className="text-xs text-[#4B5563]">
              Pastikan kode pesanan sudah tercatat di Firestore.
            </p>
            <Link
              href="/admin"
              className="inline-flex items-center justify-center h-11 px-5 rounded-xl bg-[#003D29] text-white text-xs font-semibold"
            >
              Kembali ke Admin
            </Link>
          </div>
        ) : (
          <>
            {/* Buyer Full Info Card (Only accessible by verified Admin/Courier) */}
            <section className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4 shadow-xs">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E5E7EB]">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                    Tujuan Pengantaran
                  </p>
                  <h2 className="mt-0.5 text-lg font-semibold tracking-[-0.02em] text-[#0A1410]">
                    {order.customer_name}
                  </h2>
                  {order.customer_phone && (
                    <p className="mt-0.5 font-mono tabular-nums text-xs text-[#4B5563]">
                      +{toWhatsAppNumber(order.customer_phone)}
                    </p>
                  )}
                </div>
                <span className="text-[11px] font-semibold px-2.5 py-1 rounded-xl bg-[#E6F2EE] text-[#003D29] shrink-0">
                  {getOrderStatusMeta(order.status).label}
                </span>
              </div>

              {/* COD Collection Alert or QRIS Paid Badge */}
              {isCod ? (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-[#B45309]/35 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#B45309]">
                    <Banknote className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                    <span>TAGIH TUNAI (COD)</span>
                  </div>
                  <span className="font-mono tabular-nums text-base font-bold text-[#B45309]">
                    {formatRupiah(order.grand_total)}
                  </span>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-[#E6F2EE] border border-[#003D29]/20 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#003D29]">
                    <QrCode className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                    <span>QRIS Lunas (Tidak perlu tagih)</span>
                  </div>
                  <span className="font-mono tabular-nums text-sm font-semibold text-[#002B1D]">
                    {formatRupiah(order.grand_total)}
                  </span>
                </div>
              )}

              {/* Address + Landmark */}
              <div className="space-y-2.5">
                <div className="flex items-start gap-2.5 text-sm text-[#0A1410]">
                  <MapPin
                    className="w-4 h-4 text-[#003D29] shrink-0 mt-0.5"
                    strokeWidth={1.5}
                  />
                  <div className="space-y-1">
                    <p className="leading-relaxed font-medium">
                      {order.delivery_address || 'Alamat belum dicatat'}
                    </p>
                    {order.delivery_landmark && (
                      <p className="text-xs text-[#003D29] bg-[#E6F2EE] px-2.5 py-1.5 rounded-lg inline-block font-medium">
                        Patokan / Pagar: {order.delivery_landmark}
                      </p>
                    )}
                  </div>
                </div>

                {order.items_summary.length > 0 && (
                  <div className="rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] p-3.5 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                      <ReceiptText className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Item &amp; Catatan</span>
                    </div>
                    <div className="space-y-1.5">
                      {order.items_summary.map((item, idx) => (
                        <div key={`${order.order_code}-${idx}`} className="text-xs">
                          <p className="font-medium text-[#0A1410]">
                            <span className="font-mono tabular-nums mr-1.5">
                              {item.quantity}x
                            </span>
                            {item.product_name}{' '}
                            <span className="text-[#4B5563] font-normal">
                              ({item.temperature}, {item.sugar_level})
                            </span>
                          </p>
                          {item.note && item.note.trim().length > 0 && (
                            <p className="mt-0.5 text-[11px] text-[#003D29] font-medium">
                              Catatan: {item.note}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Navigation & 1-Click WA Auto-Template Buttons (strict rel="noopener noreferrer") */}
              <div className="space-y-2.5 pt-1">
                {navMapsUrl && (
                  <a
                    href={navMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-12 rounded-xl bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors flex items-center justify-center gap-2"
                  >
                    <Navigation className="w-4 h-4" strokeWidth={1.5} />
                    <span>Navigasi Google Maps</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-80" strokeWidth={1.5} />
                  </a>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  {waOtwUrl && (
                    <a
                      href={waOtwUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-12 px-3 rounded-xl bg-[#E6F2EE] border border-[#003D29]/25 text-xs font-semibold text-[#003D29] hover:bg-[#003D29] hover:text-white transition-colors flex items-center justify-center gap-1.5 text-center"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                      <span>WA: Sedang OTW</span>
                    </a>
                  )}
                  {waArrivedUrl && (
                    <a
                      href={waArrivedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-12 px-3 rounded-xl bg-white border border-[#003D29]/30 text-xs font-semibold text-[#002B1D] hover:bg-[#E6F2EE] transition-colors flex items-center justify-center gap-1.5 text-center"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                      <span>WA: Sudah Sampai</span>
                    </a>
                  )}
                </div>

                {telHref && (
                  <a
                    href={telHref}
                    rel="noopener noreferrer"
                    className="h-11 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-semibold text-[#0A1410] hover:border-[#003D29]/40 transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Phone className="w-4 h-4" strokeWidth={1.5} />
                    <span>Telepon Pembeli</span>
                  </a>
                )}
              </div>
            </section>

            {/* Step 1: Start Live GPS Tracking Button & Quick Courier Pro Controls */}
            {!isCompleted && (
              <section className="space-y-3">
                <MotionButton
                  type="button"
                  disabled={isStarting || isTracking}
                  onClick={handleStartDelivery}
                  className="w-full h-14 rounded-2xl bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors flex items-center justify-center gap-2.5 disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer shadow-xs"
                >
                  {isStarting ? (
                    <Loader2 className="w-5 h-5 animate-spin" strokeWidth={1.75} />
                  ) : isTracking ? (
                    <Radio className="w-5 h-5 text-[#6EE7B7]" strokeWidth={2} />
                  ) : (
                    <Navigation className="w-5 h-5 text-emerald-300" strokeWidth={2} />
                  )}
                  <span>
                    {isTracking
                      ? 'Live GPS Sedang Berjalan...'
                      : 'Mulai Antar (GPS ON)'}
                  </span>
                </MotionButton>

                {normalizedStatus === 'KURIR_JALAN' && (
                  <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 space-y-2.5 shadow-xs">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                      Kabar Cepat ke Pembeli
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <MotionButton
                        type="button"
                        disabled={sendingSignal !== null}
                        onClick={() => handleSendQuickSignal('DELAY_5M')}
                        data-testid="courier-signal-delay-btn"
                        className="h-12 px-3.5 rounded-xl bg-amber-50 border border-[#B45309]/35 text-xs font-semibold text-[#B45309] hover:bg-amber-100/80 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55"
                      >
                        {sendingSignal === 'DELAY_5M' ? (
                          <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
                        ) : (
                          <CloudRain className="w-4 h-4 shrink-0" strokeWidth={2} />
                        )}
                        <span>Hujan / Macet (+5 mnt)</span>
                      </MotionButton>

                      <MotionButton
                        type="button"
                        disabled={sendingSignal !== null}
                        onClick={() => handleSendQuickSignal('ARRIVED_GATE')}
                        data-testid="courier-signal-gate-btn"
                        className="h-12 px-3.5 rounded-xl bg-[#E6F2EE] border border-[#003D29]/30 text-xs font-semibold text-[#003D29] hover:bg-[#003D29] hover:text-white transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55"
                      >
                        {sendingSignal === 'ARRIVED_GATE' ? (
                          <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
                        ) : (
                          <BellRing className="w-4 h-4 shrink-0" strokeWidth={2} />
                        )}
                        <span>Kurir di Depan</span>
                      </MotionButton>
                    </div>
                    {signalFeedback && (
                      <p className="text-[11px] font-medium text-[#003D29] bg-[#E6F2EE]/75 rounded-lg px-3 py-1.5">
                        {signalFeedback}
                      </p>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* Geofencing 100m Radius Card */}
            {!isCompleted && (
              <section className="bg-white border border-[#E5E7EB] rounded-2xl p-4 space-y-3 shadow-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                      Geofencing Radius 100 Meter
                    </p>
                    {geofence.hasFix && geofence.distanceMeters !== null ? (
                      <p
                        className={`text-sm font-semibold ${
                          geofence.withinRadius
                            ? 'text-[#003D29]'
                            : 'text-[#B45309]'
                        }`}
                      >
                        Jarak ke pembeli:{' '}
                        <span className="font-mono tabular-nums">
                          {geofence.distanceMeters} meter
                        </span>{' '}
                        {geofence.withinRadius
                          ? '— Dalam Radius Antar'
                          : '— Di Luar Radius 100m'}
                      </p>
                    ) : (
                      <p className="text-xs text-[#4B5563]">
                        Aktifkan Live GPS untuk mengukur jarak presisi ke pin rumah
                        pembeli.
                      </p>
                    )}
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold shrink-0 ${
                      geofenceSatisfied
                        ? 'bg-[#E6F2EE] text-[#003D29]'
                        : 'bg-[#F5F7F6] border border-[#E5E7EB] text-[#4B5563]'
                    }`}
                  >
                    {geofence.withinRadius
                      ? 'Valid'
                      : emergencyConfirmed
                        ? 'Darurat Aktif'
                        : 'Menunggu'}
                  </span>
                </div>

                {lastPosition && (
                  <p className="font-mono tabular-nums text-[11px] text-[#4B5563]">
                    Posisi kurir: {lastPosition.lat.toFixed(5)},{' '}
                    {lastPosition.lng.toFixed(5)} · Update{' '}
                    {formatShortClock(lastPosition.updatedAt)}
                  </p>
                )}

                {/* Subtle Emergency GPS Drift Override with Explicit Confirmation Step */}
                {!geofence.withinRadius && (
                  <div className="pt-2 border-t border-[#E5E7EB]">
                    {!emergencyDrawerOpen && !emergencyConfirmed ? (
                      <button
                        type="button"
                        onClick={() => setEmergencyDrawerOpen(true)}
                        className="text-xs font-medium text-[#4B5563] hover:text-[#0A1410] underline underline-offset-4 cursor-pointer"
                      >
                        Mode Darurat GPS Meleset
                      </button>
                    ) : emergencyConfirmed ? (
                      <div className="flex items-center justify-between gap-2 text-xs text-[#B45309] bg-amber-50 border border-[#B45309]/30 rounded-xl px-3 py-2">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <ShieldAlert className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                          Mode Darurat GPS Meleset aktif
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEmergencyConfirmed(false);
                            setEmergencyDrawerOpen(false);
                          }}
                          className="underline font-semibold cursor-pointer"
                        >
                          Batalkan
                        </button>
                      </div>
                    ) : (
                      <div className="bg-[#F5F7F6] border border-[#E5E7EB] rounded-xl p-3 space-y-2.5">
                        <p className="text-xs text-[#0A1410] leading-relaxed">
                          Gunakan hanya jika kamu benar-benar sudah berada di depan
                          rumah pembeli namun sinyal GPS HP meleset. Foto bukti antar
                          tetap wajib diambil.
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setEmergencyDrawerOpen(false)}
                            className="h-9 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#4B5563] cursor-pointer"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEmergencyConfirmed(true);
                              setEmergencyDrawerOpen(false);
                            }}
                            className="h-9 rounded-xl bg-[#003D29] text-white text-xs font-semibold cursor-pointer"
                          >
                            Konfirmasi Mode Darurat
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* Mandatory Delivery Proof Photo Capture (Canvas 800px / 0.6 JPEG) */}
            <section className="bg-white border border-[#E5E7EB] rounded-2xl p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#0A1410]">
                    Foto Bukti Pengantaran{' '}
                    <span className="text-[#B91C1C]">*</span>
                  </p>
                  <p className="text-[11px] text-[#4B5563]">
                    Ambil foto pesanan di tangan pembeli atau di depan rumah (kompresi
                    otomatis ringan).
                  </p>
                </div>
                {proofSizeKb && (
                  <span className="font-mono tabular-nums text-[11px] px-2 py-0.5 rounded-lg bg-[#E6F2EE] text-[#003D29] shrink-0">
                    ~{proofSizeKb} KB
                  </span>
                )}
              </div>

              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleCameraPhotoSelect}
                className="hidden"
                id="courier-delivery-proof-input"
              />

              {proofPreviewUrl ? (
                <div className="space-y-2.5">
                  <div className="relative w-full overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F5F7F6]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={proofPreviewUrl}
                      alt={`Bukti pengantaran ${orderCode}`}
                      className="w-full max-h-64 object-cover"
                    />
                  </div>
                  {!isCompleted && (
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      disabled={isCompressingPhoto}
                      className="w-full h-10 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-semibold text-[#0A1410] hover:border-[#003D29]/40 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Ambil Ulang Foto</span>
                    </button>
                  )}
                </div>
              ) : (
                <MotionButton
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={isCompressingPhoto || isCompleted}
                  className="w-full h-24 rounded-xl border-2 border-dashed border-[#003D29]/35 bg-[#E6F2EE]/45 hover:bg-[#E6F2EE] text-[#003D29] transition-colors flex flex-col items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isCompressingPhoto ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" strokeWidth={1.5} />
                      <span className="text-xs font-semibold">
                        Mengompresi foto...
                      </span>
                    </>
                  ) : (
                    <>
                      <Camera className="w-5 h-5" strokeWidth={1.5} />
                      <span className="text-xs font-semibold">
                        Buka Kamera &amp; Foto Bukti Antar
                      </span>
                    </>
                  )}
                </MotionButton>
              )}
            </section>

            {(gpsError || actionError) && (
              <div
                role="alert"
                className="bg-white border border-[#B91C1C]/35 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-[#B91C1C]"
              >
                <AlertCircle
                  className="w-4 h-4 shrink-0 mt-0.5"
                  strokeWidth={1.5}
                />
                <span>{actionError || gpsError}</span>
              </div>
            )}

            {/* Complete Delivery Action (Requires Geofence <=100m or Confirmed Emergency + Proof Photo) */}
            <section className="space-y-3 pt-1">
              {confirmFinishOpen ? (
                <div className="bg-white border border-[#003D29]/40 rounded-2xl p-4 space-y-3 shadow-xs">
                  <p className="text-xs font-medium text-[#0A1410] leading-relaxed">
                    Selesaikan pesanan{' '}
                    <span className="font-mono font-semibold">{orderCode}</span>?
                    Live GPS akan berhenti, koordinat RTDB dihapus, foto bukti
                    disimpan, dan stempel loyalitas pembeli (jika member) otomatis
                    bertambah +1.
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setConfirmFinishOpen(false)}
                      disabled={isCompleting}
                      className="h-12 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-semibold text-[#0A1410] cursor-pointer"
                    >
                      Batal
                    </button>
                    <MotionButton
                      type="button"
                      onClick={handleCompleteDelivery}
                      disabled={isCompleting}
                      className="h-12 rounded-xl bg-[#003D29] hover:bg-[#002B1D] text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      {isCompleting ? (
                        <Loader2
                          className="w-4 h-4 animate-spin"
                          strokeWidth={1.75}
                        />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" strokeWidth={1.5} />
                      )}
                      <span>
                        {isCompleting
                          ? uploadStatusText || 'Menyimpan foto...'
                          : 'Ya, Selesai'}
                      </span>
                    </MotionButton>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <MotionButton
                    type="button"
                    disabled={!canCompleteDelivery}
                    onClick={() => setConfirmFinishOpen(true)}
                    className="w-full h-14 rounded-2xl bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors flex items-center justify-center gap-2.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <CheckCircle2 className="w-5 h-5" strokeWidth={1.5} />
                    <span>
                      {isCompleted
                        ? 'Pesanan Sudah Selesai'
                        : 'Pesanan Sampai (Selesai)'}
                    </span>
                  </MotionButton>

                  {!isCompleted && !canCompleteDelivery && (
                    <p className="text-[11px] text-center text-[#4B5563]">
                      {!geofenceSatisfied
                        ? 'Masuk radius 100 meter dari rumah pembeli (atau aktifkan Mode Darurat) & ambil foto bukti untuk menyelesaikan.'
                        : 'Ambil foto bukti pengantaran terlebih dahulu untuk mengaktifkan tombol Selesai.'}
                    </p>
                  )}
                </div>
              )}

              <Link
                href={`/track/${encodeURIComponent(orderCode)}`}
                className="w-full h-11 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#4B5563] hover:text-[#0A1410] transition-colors flex items-center justify-center gap-1.5"
              >
                <span>Lihat Halaman Tracking Pembeli</span>
                <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
              </Link>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

export function CourierClient({ orderCode }: CourierClientProps) {
  return (
    <AdminGuard>
      <CourierModeContent orderCode={orderCode} />
    </AdminGuard>
  );
}
