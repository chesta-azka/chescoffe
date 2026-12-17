'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { Bike, CheckCircle2, Clock, Navigation, Radio } from 'lucide-react';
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
  calculateRemainingDistanceKm,
  estimateCourierEtaMinutes,
  formatShortClock,
} from '@/lib/tracking';

const LiveTrackingMapCanvas = dynamic(
  () => import('@/components/LiveTrackingMapCanvas'),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-[280px] lg:h-[460px] rounded-xl border border-[#E5E7EB] bg-[#F9FAF8] flex flex-col items-center justify-center gap-2 text-xs text-[#4B5563]">
        <Bike className="w-5 h-5 text-[#006041]" strokeWidth={1.5} />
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
}: LiveTrackingMapProps) {
  const [courierState, setCourierState] = useState<LiveCourierState | null>(
    null
  );

  const customerCoords: Coordinates =
    typeof customerLat === 'number' &&
    typeof customerLng === 'number' &&
    isValidCoordinate(customerLat, customerLng)
      ? { lat: customerLat, lng: customerLng }
      : { lat: OUTLET_LAT + 0.004, lng: OUTLET_LNG + 0.003 };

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
  const etaMinutes = estimateCourierEtaMinutes(remainingKm);

  return (
    <section
      aria-labelledby="live-tracking-map-heading"
      className="bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          {isLiveActive ? (
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#006041] opacity-60" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#006041]" />
            </span>
          ) : isCompleted ? (
            <CheckCircle2
              className="w-4 h-4 text-[#006041] shrink-0"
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
            className="text-sm font-semibold tracking-[-0.02em] text-[#111827]"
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
              <Radio className="w-3.5 h-3.5 text-[#006041]" strokeWidth={1.5} />
              <span>
                {effectiveCourierState
                  ? formatShortClock(effectiveCourierState.updatedAt)
                  : 'Menunggu GPS'}
              </span>
            </>
          ) : isCompleted ? (
            <span className="text-[#006041] font-sans font-medium">
              GPS Nonaktif
            </span>
          ) : (
            <span className="font-sans">Menunggu Kurir</span>
          )}
        </span>
      </div>

      <LiveTrackingMapCanvas
        customerCoords={customerCoords}
        courierCoords={effectiveCourierState?.coords ?? null}
        showCourierMarker={isLiveActive}
      />

      <div className="rounded-xl bg-[#F9FAF8] border border-[#E5E7EB] px-4 py-3.5 flex items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] text-[#4B5563]">
            <Navigation className="w-3.5 h-3.5 text-[#006041]" strokeWidth={1.5} />
            <span>
              {isCompleted
                ? 'Status Pengantaran'
                : 'Estimasi Jarak Tersisa (Haversine)'}
            </span>
          </div>
          {isCompleted ? (
            <p className="text-sm font-semibold text-[#006041]">
              Pesanan telah sampai di tujuan
            </p>
          ) : (
            <div className="flex items-baseline gap-2">
              <span className="font-mono tabular-nums text-sm font-semibold text-[#111827]">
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
            <p className="text-[11px] text-[#4B5563]">Estimasi Tiba</p>
            <p className="font-mono tabular-nums text-sm font-semibold text-[#006041]">
              ~{etaMinutes} menit
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
