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
  Radio,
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
  calculateRemainingDistanceKm,
  formatShortClock,
} from '@/lib/tracking';
import { computeSafeEtaRange } from '@/lib/eta';

const STALE_GPS_THRESHOLD_MS = 120_000;

const LiveTrackingMapCanvas = dynamic(
  () => import('@/components/LiveTrackingMapCanvas'),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-[280px] lg:h-[460px] rounded-xl border border-[#E5E7EB] bg-[#F5F7F6] flex flex-col items-center justify-center gap-2 text-xs text-[#4B5563]">
        <Bike className="w-5 h-5 text-[#003D29]" strokeWidth={1.5} />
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

  return (
    <section
      aria-labelledby="live-tracking-map-heading"
      className="bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          {isLiveActive ? (
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#003D29] opacity-60" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#003D29]" />
            </span>
          ) : isCompleted ? (
            <CheckCircle2
              className="w-4 h-4 text-[#003D29] shrink-0"
              strokeWidth={1.5}
            />
          ) : (
            <Clock
              className="w-4 h-4 text-[#4B5563] shrink-0"
              strokeWidth={1.5}
            />
          )}
          <h2
            id="live-tracking-map-heading"
            className="text-sm font-semibold tracking-[-0.02em] text-[#0A1410]"
          >
            {isLiveActive
              ? 'Live Posisi Kurir'
              : isCompleted
                ? 'Pengantaran Selesai'
                : 'Peta Rute Pengantaran'}
          </h2>
        </div>

        <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[11px] text-[#4B5563]">
          {isLiveActive ? (
            <>
              <Radio className="w-3.5 h-3.5 text-[#003D29]" strokeWidth={1.5} />
              <span>
                {effectiveCourierState
                  ? formatShortClock(effectiveCourierState.updatedAt)
                  : 'Menunggu GPS'}
              </span>
            </>
          ) : isCompleted ? (
            <span className="text-[#003D29] font-sans font-medium">
              GPS Nonaktif
            </span>
          ) : (
            <span className="font-sans">Menunggu Kurir</span>
          )}
        </span>
      </div>

      {isSignalStale && (
        <div
          role="status"
          data-testid="stale-gps-banner"
          className="rounded-xl bg-amber-50 border border-[#B45309]/30 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <div className="flex items-start gap-2 text-xs text-[#92400E]">
            <AlertTriangle
              className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5"
              strokeWidth={1.5}
            />
            <span>
              Sinyal kurir sedang lemah (terakhir update{' '}
              <span className="font-mono tabular-nums font-semibold">
                {staleMinutes} menit
              </span>{' '}
              lalu).
            </span>
          </div>
          <a
            href={courierChatWaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-8 px-3 rounded-lg bg-[#B45309] text-white text-[11px] font-semibold hover:bg-[#92400E] transition-colors inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Chat WA Kurir</span>
          </a>
        </div>
      )}

      <LiveTrackingMapCanvas
        customerCoords={customerCoords}
        courierCoords={effectiveCourierState?.coords ?? null}
        showCourierMarker={isLiveActive}
      />

      <div className="rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] px-4 py-3.5 flex items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] text-[#4B5563]">
            <Navigation className="w-3.5 h-3.5 text-[#003D29]" strokeWidth={1.5} />
            <span>
              {isCompleted
                ? 'Status Pengantaran'
                : 'Estimasi Jarak Tersisa (Haversine)'}
            </span>
          </div>
          {isCompleted ? (
            <p className="text-sm font-semibold text-[#003D29]">
              Pesanan telah sampai di tujuan
            </p>
          ) : (
            <div className="flex items-baseline gap-2">
              <span className="font-mono tabular-nums text-sm font-semibold text-[#0A1410]">
                {formatDistanceKm(remainingKm)}
              </span>
              <span className="text-[11px] text-[#4B5563]">
                {effectiveCourierState
                  ? 'dari posisi kurir'
                  : 'dari outlet Sukamulya'}
              </span>
            </div>
          )}
        </div>

        {!isCompleted && (
          <div className="text-right shrink-0">
            <p className="text-[11px] text-[#4B5563]">
              {isLiveActive ? 'Estimasi Sampai' : 'Estimasi Total'}
            </p>
            <p className="font-mono tabular-nums text-sm font-semibold text-[#003D29]">
              {safeEta.shortLabel}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
