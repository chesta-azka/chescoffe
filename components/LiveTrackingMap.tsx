'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  Bike,
  CheckCircle2,
  Clock,
  MessageCircle,
  Navigation,
  Phone,
  Radio,
  ShieldCheck,
} from 'lucide-react';
import { off, onValue, ref as rtdbRef } from 'firebase/database';
import { rtdb } from '@/lib/firebase/client';
import {
  formatDistanceKm,
  isValidCoordinate,
  OUTLET_LAT,
  OUTLET_LNG,
  type Coordinates,
} from '@/lib/shipping';
import {
  buildAdminSupportWhatsAppLink,
  buildCourierPhoneHref,
  calculateRemainingDistanceKm,
  formatShortClock,
} from '@/lib/tracking';
import { computeSafeEtaRange } from '@/lib/eta';
import type { LiveActivityPhase } from '@/lib/tracking-phases';

const STALE_GPS_THRESHOLD_MS = 120_000;

const LiveTrackingMapCanvas = dynamic(
  () => import('@/components/LiveTrackingMapCanvas'),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-[300px] lg:h-[440px] rounded-[24px] border border-black/8 bg-[#EEF2EF] flex flex-col items-center justify-center gap-2 text-xs text-[#4B5563]">
        <Bike className="w-5 h-5 text-[#003D29]" strokeWidth={1.75} />
        <span>Memuat peta posisi kurir...</span>
      </div>
    ),
  }
);

interface LiveTrackingMapProps {
  orderCode: string;
  customerLat: number | null;
  customerLng: number | null;
  /** RTDB listener is ONLY activated when isLiveActive === true (status === KURIR_JALAN). */
  isLiveActive: boolean;
  isCompleted?: boolean;
  phase?: LiveActivityPhase;
  adminWhatsapp?: string;
}

interface LiveCourierState {
  coords: Coordinates;
  updatedAt: number;
}

export function LiveTrackingMap({
  orderCode,
  customerLat,
  customerLng,
  isLiveActive,
  isCompleted = false,
  phase = 0,
  adminWhatsapp = '6281200000000',
}: LiveTrackingMapProps) {
  const [courierState, setCourierState] = useState<LiveCourierState | null>(
    null
  );
  const [nowMs, setNowMs] = useState<number>(0);

  const customerCoords: Coordinates =
    typeof customerLat === 'number' &&
    typeof customerLng === 'number' &&
    isValidCoordinate(customerLat, customerLng)
      ? { lat: customerLat, lng: customerLng }
      : { lat: OUTLET_LAT + 0.004, lng: OUTLET_LNG + 0.003 };

  useEffect(() => {
    if (!isLiveActive) return;
    const initTimer = window.setTimeout(() => setNowMs(Date.now()), 0);
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(timer);
    };
  }, [isLiveActive]);

  // Strict Anti-Stalking RTDB lifecycle: ONLY subscribe when status === KURIR_JALAN,
  // and immediately detach (`unsubscribe` + `off`) once status changes or becomes SELESAI.
  useEffect(() => {
    if (!rtdb || !isLiveActive) {
      return;
    }

    const locationRef = rtdbRef(rtdb, `courier_locations/${orderCode}`);
    const unsubscribe = onValue(
      locationRef,
      (snapshot) => {
        const val = snapshot.val() as {
          lat?: unknown;
          lng?: unknown;
          updatedAt?: unknown;
          updated_at?: unknown;
        } | null;

        if (!val) {
          setCourierState(null);
          return;
        }

        const lat = Number(val.lat);
        const lng = Number(val.lng);
        const updatedAt = Number(val.updatedAt ?? val.updated_at ?? Date.now());

        if (isValidCoordinate(lat, lng)) {
          setCourierState({
            coords: { lat, lng },
            updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now(),
          });
          setNowMs(Date.now());
        }
      },
      () => {
        // Silent fail to avoid exposing internal RTDB details on public tracking page
      }
    );

    return () => {
      unsubscribe();
      off(locationRef);
    };
  }, [orderCode, isLiveActive]);

  const effectiveCourierState = isLiveActive ? courierState : null;
  const activeCourier = effectiveCourierState?.coords ?? {
    lat: OUTLET_LAT,
    lng: OUTLET_LNG,
  };
  const remainingKm = calculateRemainingDistanceKm(
    activeCourier,
    customerCoords
  );
  const safeEta = computeSafeEtaRange({
    fulfillmentType: 'delivery',
    status: isLiveActive ? 'KURIR_JALAN' : 'DIBUAT',
    distanceKm: remainingKm,
  });

  const staleDurationMs =
    isLiveActive && effectiveCourierState && nowMs > 0
      ? Math.max(0, nowMs - effectiveCourierState.updatedAt)
      : 0;
  const isSignalStale = staleDurationMs > STALE_GPS_THRESHOLD_MS;
  const staleMinutes = Math.max(2, Math.floor(staleDurationMs / 60_000));
  const courierChatWaUrl = buildAdminSupportWhatsAppLink(
    adminWhatsapp,
    orderCode
  );
  const courierPhoneHref = buildCourierPhoneHref(adminWhatsapp);

  return (
    <section aria-labelledby="live-tracking-map-heading" className="space-y-4">
      {/* Clean Mapbox light-v11 Map Container with Overlaid Floating Glass-Light ETA Pill */}
      <div className="relative rounded-[26px] overflow-hidden border border-black/8 shadow-[0_14px_34px_rgba(0,61,41,0.1)] bg-white">
        {/* Floating Apple Liquid Glass Safe Range ETA Pill on Top of Map */}
        <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
          <div
            data-testid="map-floating-eta-pill"
            className="pointer-events-auto glass-light rounded-full px-3.5 py-2 flex items-center gap-2 max-w-full"
          >
            {isLiveActive ? (
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#003D29]" />
              </span>
            ) : isCompleted ? (
              <CheckCircle2
                className="w-4 h-4 text-[#003D29] shrink-0"
                strokeWidth={2}
              />
            ) : (
              <Clock
                className="w-3.5 h-3.5 text-[#003D29] shrink-0"
                strokeWidth={2}
              />
            )}
            <span
              id="live-tracking-map-heading"
              className="text-xs font-bold text-[#0A1410] font-mono tabular-nums truncate"
            >
              {isCompleted ? 'Pesanan Sampai' : safeEta.label}
            </span>
          </div>

          <div className="pointer-events-auto glass-light rounded-full px-3 py-2 hidden sm:inline-flex items-center gap-1.5 font-mono tabular-nums text-[11px] font-semibold text-[#003D29] shrink-0">
            {isLiveActive ? (
              <>
                <Radio className="w-3.5 h-3.5" strokeWidth={2} />
                <span>
                  {effectiveCourierState
                    ? formatShortClock(effectiveCourierState.updatedAt)
                    : 'GPS Aktif'}
                </span>
              </>
            ) : isCompleted ? (
              <span>Selesai</span>
            ) : (
              <span>{formatDistanceKm(remainingKm)}</span>
            )}
          </div>
        </div>

        <LiveTrackingMapCanvas
          customerCoords={customerCoords}
          courierCoords={effectiveCourierState?.coords ?? null}
          showCourierMarker={isLiveActive}
          phase={phase}
        />
      </div>

      {/* Stale GPS Fallback Warning */}
      {isSignalStale && (
        <div
          role="status"
          data-testid="stale-gps-banner"
          className="rounded-[20px] bg-amber-50 border border-[#B45309]/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <div className="flex items-start gap-2 text-xs text-[#92400E]">
            <AlertTriangle
              className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5"
              strokeWidth={1.75}
            />
            <span>
              Sinyal kurir sedang lemah (terakhir update{' '}
              <span className="font-mono tabular-nums font-bold">
                {staleMinutes} menit
              </span>{' '}
              lalu).
            </span>
          </div>
          <a
            href={courierChatWaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-3.5 rounded-full bg-[#B45309] text-white text-xs font-semibold hover:bg-[#92400E] transition-colors inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Chat Kurir</span>
          </a>
        </div>
      )}

      {/* Official Courier Card (Glass-Forest) with Badge + 1-Click WA & Telepon */}
      <div
        data-testid="glass-forest-courier-card"
        className="rounded-[24px] glass-forest text-white p-4 sm:p-5 space-y-3.5"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative w-12 h-12 rounded-full bg-white/15 border-2 border-white/30 flex items-center justify-center shrink-0">
              <Bike className="w-5 h-5 text-[#E6F2EE]" strokeWidth={1.85} />
              <span
                aria-hidden="true"
                className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-[#003D29] ${
                  isLiveActive
                    ? 'bg-emerald-400'
                    : isCompleted
                      ? 'bg-[#E6F2EE]'
                      : 'bg-amber-300'
                }`}
              />
            </div>

            <div className="min-w-0">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 border border-white/20 text-[10px] font-bold uppercase tracking-[0.06em] text-[#E6F2EE]">
                <ShieldCheck className="w-3 h-3 text-emerald-300" strokeWidth={2} />
                <span>Kurir Resmi Chescoffe</span>
              </span>
              <p className="mt-1 text-[15px] font-bold text-white truncate">
                {isCompleted
                  ? 'Pesanan telah diserahkan'
                  : isLiveActive
                    ? 'Kurir Menuju Lokasimu'
                    : phase === 1
                      ? 'Kurir Bersiap Ambil di Outlet'
                      : 'Menyiapkan Kurir Terdekat'}
              </p>
              {!isCompleted && (
                <p className="mt-0.5 text-xs text-white/80 inline-flex items-center gap-1.5 font-mono tabular-nums">
                  <Navigation className="w-3 h-3 text-emerald-300" strokeWidth={2} />
                  <span>{formatDistanceKm(remainingKm)}</span>
                  <span className="font-sans text-white/60">·</span>
                  <span>{safeEta.shortLabel}</span>
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <a
            href={courierChatWaUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Hubungi kurir via WhatsApp"
            className="h-10 px-4 rounded-full bg-white text-[#003D29] hover:bg-[#E6F2EE] active:scale-[0.97] text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5 shadow-xs"
          >
            <MessageCircle className="w-3.5 h-3.5" strokeWidth={2} />
            <span>Chat WA</span>
          </a>

          <a
            href={courierPhoneHref}
            aria-label="Telepon kurir Chescoffe"
            className="h-10 px-4 rounded-full bg-white/15 border border-white/25 text-white hover:bg-white/25 active:scale-[0.97] text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5"
          >
            <Phone className="w-3.5 h-3.5" strokeWidth={2} />
            <span>Telepon</span>
          </a>
        </div>
      </div>
    </section>
  );
}
