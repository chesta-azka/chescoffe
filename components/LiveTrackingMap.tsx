'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { AnimatePresence, motion } from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import {
  AlertTriangle,
  BellRing,
  Bike,
  CheckCircle2,
  Clock,
  CloudRain,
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
  estimateCourierEtaMinutes,
  formatShortClock,
} from '@/lib/tracking';
import { evaluateNearbyAlarmRadius } from '@/lib/gps-filter';
import { computeSafeEtaRange } from '@/lib/eta';
import { POP_LAYOUT_EXIT, REDUCED_EXIT, RESPONSIVE_SPRING } from '@/lib/motion';
import { SkeletonBlock } from '@/components/ui/SkeletonShimmer';
import { RollingNumber } from '@/components/ui/RollingNumber';
import type { LiveActivityPhase } from '@/lib/tracking-phases';

const STALE_GPS_THRESHOLD_MS = 120_000;

const LiveTrackingMapCanvas = dynamic(
  () => import('@/components/LiveTrackingMapCanvas'),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-[360px] lg:h-[460px] rounded-[24px] border border-black/8 bg-[#EEF2EF] p-4 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-3">
          <SkeletonBlock className="h-8 w-40 rounded-full" />
          <SkeletonBlock className="h-8 w-24 rounded-full" />
        </div>
        <div className="flex items-center justify-center">
          <div className="w-12 h-12 rounded-full bg-white/80 border border-black/5 flex items-center justify-center shadow-xs">
            <Bike className="w-5 h-5 text-[#003D29] animate-pulse" strokeWidth={1.75} />
          </div>
        </div>
        <SkeletonBlock className="h-6 w-32 rounded-full" />
      </div>
    ),
  }
);

export interface LiveTrackingTelemetry {
  remainingKm: number;
  initialKm: number;
  distanceProgressPercent: number;
  etaMinutes: number;
  etaLabel: string;
  etaShortLabel: string;
  isSignalStale: boolean;
  staleMinutes: number;
  nearbyMeters: number | null;
  within200m: boolean;
  lastUpdatedAt: number | null;
}

interface LiveTrackingMapProps {
  orderCode: string;
  customerLat: number | null;
  customerLng: number | null;
  /** RTDB listener is ONLY activated when isLiveActive === true (status === KURIR_JALAN). */
  isLiveActive: boolean;
  isCompleted?: boolean;
  phase?: LiveActivityPhase;
  adminWhatsapp?: string;
  delayMinutes?: number;
  courierNote?: string | null;
  courierArrivedAtGate?: boolean;
  /** When true, renders dominant map hero only (cards live in Draggable Bottom Sheet) */
  immersiveHero?: boolean;
  heightClassName?: string;
  onTelemetryChange?: (telemetry: LiveTrackingTelemetry) => void;
}

interface LiveCourierState {
  coords: Coordinates;
  heading: number | null;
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
  delayMinutes = 0,
  courierNote = null,
  courierArrivedAtGate = false,
  immersiveHero = false,
  heightClassName,
  onTelemetryChange,
}: LiveTrackingMapProps) {
  const prefersReducedMotion = useSafeReducedMotion();
  const [courierState, setCourierState] = useState<LiveCourierState | null>(
    null
  );
  const [nowMs, setNowMs] = useState<number>(0);
  const nearbyVibratedRef = useRef(false);
  const onTelemetryChangeRef = useRef(onTelemetryChange);

  useEffect(() => {
    onTelemetryChangeRef.current = onTelemetryChange;
  }, [onTelemetryChange]);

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

  // Strict Anti-Stalking RTDB lifecycle: ONLY subscribe when status === KURIR_JALAN
  useEffect(() => {
    if (!rtdb || !isLiveActive) {
      return;
    }

    const trackingRef = rtdbRef(rtdb, `courier_tracking/${orderCode}`);
    const legacyRef = rtdbRef(rtdb, `courier_locations/${orderCode}`);

    const parseSnapshotVal = (raw: unknown): LiveCourierState | null => {
      if (!raw || typeof raw !== 'object') return null;
      const val = raw as {
        lat?: unknown;
        lng?: unknown;
        heading?: unknown;
        updatedAt?: unknown;
        updated_at?: unknown;
      };
      const lat = Number(val.lat);
      const lng = Number(val.lng);
      if (!isValidCoordinate(lat, lng)) return null;
      const updatedAtRaw = Number(val.updatedAt ?? val.updated_at);
      const updatedAt =
        Number.isFinite(updatedAtRaw) && updatedAtRaw > 0
          ? updatedAtRaw
          : Date.now();
      const heading =
        typeof val.heading === 'number' && Number.isFinite(val.heading)
          ? val.heading
          : null;
      return {
        coords: { lat, lng },
        heading,
        updatedAt,
      };
    };

    let primaryPoint: LiveCourierState | null = null;
    let legacyPoint: LiveCourierState | null = null;

    const commitNewest = () => {
      const chosen =
        primaryPoint && legacyPoint
          ? primaryPoint.updatedAt >= legacyPoint.updatedAt
            ? primaryPoint
            : legacyPoint
          : primaryPoint ?? legacyPoint;
      setCourierState(chosen);
      if (chosen) {
        setNowMs(Date.now());
      }
    };

    const unsubPrimary = onValue(
      trackingRef,
      (snapshot) => {
        primaryPoint = parseSnapshotVal(snapshot.val());
        commitNewest();
      },
      () => {}
    );

    const unsubLegacy = onValue(
      legacyRef,
      (snapshot) => {
        legacyPoint = parseSnapshotVal(snapshot.val());
        commitNewest();
      },
      () => {}
    );

    return () => {
      unsubPrimary();
      unsubLegacy();
      off(trackingRef);
      off(legacyRef);
    };
  }, [orderCode, isLiveActive]);

  const effectiveCourierState = isLiveActive ? courierState : null;
  const activeCourier = effectiveCourierState?.coords ?? {
    lat: OUTLET_LAT,
    lng: OUTLET_LNG,
  };
  const initialKm = Math.max(
    0.2,
    calculateRemainingDistanceKm(
      { lat: OUTLET_LAT, lng: OUTLET_LNG },
      customerCoords
    )
  );
  const remainingKm = calculateRemainingDistanceKm(
    activeCourier,
    customerCoords
  );
  const safeEta = computeSafeEtaRange({
    fulfillmentType: 'delivery',
    status: isLiveActive ? 'KURIR_JALAN' : 'DIBUAT',
    distanceKm: remainingKm,
    extraDelayMinutes: delayMinutes,
  });

  const liveEtaMinutes = isCompleted
    ? 0
    : isLiveActive
      ? Math.max(1, estimateCourierEtaMinutes(remainingKm) + delayMinutes)
      : safeEta.minMinutes;

  const distanceProgressPercent = isCompleted
    ? 100
    : isLiveActive
      ? Math.max(
          15,
          Math.min(96, Math.round((1 - remainingKm / Math.max(initialKm, remainingKm)) * 100))
        )
      : phase === 1
        ? 45
        : 22;

  // 200m Proximity Alarm (triggers gentle vibration once per order + Glass Notification Pill)
  const nearbyEval =
    isLiveActive && effectiveCourierState
      ? evaluateNearbyAlarmRadius(
          effectiveCourierState.coords,
          customerCoords,
          200
        )
      : { withinRadius: false, distanceMeters: null };

  useEffect(() => {
    if (!nearbyEval.withinRadius || nearbyVibratedRef.current) return;
    nearbyVibratedRef.current = true;
    const storageKey = `chescoffe_nearby_alarm_${orderCode}`;
    try {
      if (window.sessionStorage.getItem(storageKey) === '1') {
        return;
      }
      window.sessionStorage.setItem(storageKey, '1');
    } catch {
      // ignore sessionStorage restrictions
    }
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      navigator.vibrate([100, 50, 100]);
    }
  }, [nearbyEval.withinRadius, orderCode]);

  const staleDurationMs =
    isLiveActive && effectiveCourierState && nowMs > 0
      ? Math.max(0, nowMs - effectiveCourierState.updatedAt)
      : 0;
  const isSignalStale = staleDurationMs > STALE_GPS_THRESHOLD_MS;
  const staleMinutes = Math.max(2, Math.floor(staleDurationMs / 60_000));

  useEffect(() => {
    onTelemetryChangeRef.current?.({
      remainingKm,
      initialKm,
      distanceProgressPercent,
      etaMinutes: liveEtaMinutes,
      etaLabel: safeEta.label,
      etaShortLabel: safeEta.shortLabel,
      isSignalStale,
      staleMinutes,
      nearbyMeters: nearbyEval.distanceMeters,
      within200m: nearbyEval.withinRadius,
      lastUpdatedAt: effectiveCourierState?.updatedAt ?? null,
    });
  }, [
    remainingKm,
    initialKm,
    distanceProgressPercent,
    liveEtaMinutes,
    safeEta.label,
    safeEta.shortLabel,
    isSignalStale,
    staleMinutes,
    nearbyEval.distanceMeters,
    nearbyEval.withinRadius,
    effectiveCourierState?.updatedAt,
  ]);

  const courierChatWaUrl = buildAdminSupportWhatsAppLink(
    adminWhatsapp,
    orderCode
  );
  const courierPhoneHref = buildCourierPhoneHref(adminWhatsapp);
  const resolvedHeight =
    heightClassName ??
    (immersiveHero ? 'h-[360px] sm:h-[440px] lg:h-[520px]' : 'h-[300px] lg:h-[460px]');

  return (
    <section aria-labelledby="live-tracking-map-heading" className="space-y-3">
      {/* Clean Mapbox Day/Night 3D Map Container with Overlaid Floating Glass-Light ETA Pill */}
      <div className="relative rounded-[28px] overflow-hidden border border-black/8 shadow-[0_16px_38px_rgba(0,61,41,0.12)] bg-white">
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
              {isCompleted ? (
                'Pesanan Sampai'
              ) : isLiveActive ? (
                <>
                  Tiba dalam <RollingNumber value={liveEtaMinutes} suffix=" mnt" />
                </>
              ) : (
                safeEta.label
              )}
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
          courierHeading={effectiveCourierState?.heading ?? null}
          showCourierMarker={isLiveActive}
          phase={phase}
          heightClassName={resolvedHeight}
        />
      </div>

      {/* In standalone mode, render alerts & courier card below the map */}
      {!immersiveHero && (
        <AnimatePresence mode="popLayout">
          {nearbyEval.withinRadius && !isCompleted && (
            <motion.div
              key="nearby-alarm-standalone"
              layout
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? REDUCED_EXIT : POP_LAYOUT_EXIT}
              transition={RESPONSIVE_SPRING}
              role="status"
              data-testid="nearby-courier-alarm-pill"
              className="glass-light rounded-2xl border border-[#003D29]/25 p-4 flex items-center gap-3 shadow-[0_8px_24px_rgba(0,61,41,0.1)]"
            >
              <span className="w-9 h-9 rounded-full bg-[#003D29] text-white flex items-center justify-center shrink-0">
                <Navigation className="w-4 h-4" strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#003D29]">
                  Kurir Chescoffe sudah dekat (~1 menit lagi), yuk siap-siap di depan.
                </p>
                {nearbyEval.distanceMeters !== null && (
                  <p className="text-xs font-medium tracking-wide text-neutral-500 font-mono tabular-nums mt-0.5">
                    Jarak sekitar{' '}
                    <RollingNumber value={nearbyEval.distanceMeters} suffix=" m" />{' '}
                    dari pin tujuan
                  </p>
                )}
              </div>
            </motion.div>
          )}

          {courierArrivedAtGate && !isCompleted && (
            <motion.div
              key="gate-banner-standalone"
              layout
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? REDUCED_EXIT : POP_LAYOUT_EXIT}
              transition={RESPONSIVE_SPRING}
              role="status"
              data-testid="courier-arrived-gate-banner"
              className="glass-light rounded-2xl border border-[#003D29]/30 p-4 flex items-center gap-3 shadow-[0_8px_24px_rgba(0,61,41,0.1)]"
            >
              <span className="w-9 h-9 rounded-full bg-[#003D29] text-white flex items-center justify-center shrink-0">
                <BellRing className="w-4 h-4" strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#003D29]">
                  Kurir sudah tiba di depan gerbang / lokasi Anda
                </p>
                <p className="text-xs font-medium text-neutral-500 mt-0.5">
                  Silakan terima pesanan Chescoffe Anda dari kurir kami.
                </p>
              </div>
            </motion.div>
          )}

          {courierNote && !isCompleted && (
            <motion.div
              key="delay-banner-standalone"
              layout
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? REDUCED_EXIT : POP_LAYOUT_EXIT}
              transition={RESPONSIVE_SPRING}
              role="status"
              data-testid="courier-delay-note-banner"
              className="glass-light rounded-2xl border border-[#B45309]/30 bg-amber-50/85 p-4 flex items-center gap-3"
            >
              <span className="w-8 h-8 rounded-full bg-[#B45309]/15 text-[#B45309] flex items-center justify-center shrink-0">
                <CloudRain className="w-4 h-4" strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#92400E]">
                  Kabar dari Kurir: {courierNote}
                </p>
                <p className="text-xs font-medium text-[#78350F] mt-0.5">
                  Estimasi tiba sudah otomatis disesuaikan agar tetap aman.
                </p>
              </div>
            </motion.div>
          )}

          {isSignalStale && (
            <motion.div
              key="stale-gps-standalone"
              layout
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? REDUCED_EXIT : POP_LAYOUT_EXIT}
              transition={RESPONSIVE_SPRING}
              role="status"
              data-testid="stale-gps-banner"
              className="rounded-[20px] bg-amber-50 border border-[#B45309]/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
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
                <MessageCircle className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Chat Kurir</span>
              </a>
            </motion.div>
          )}
        </AnimatePresence>
      )}

      {!immersiveHero && (
        <div
          data-testid="glass-forest-courier-card"
          className="rounded-[24px] glass-forest text-white p-4 sm:p-5 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="relative w-12 h-12 rounded-full bg-white/15 border-2 border-white/30 flex items-center justify-center shrink-0">
                <Bike className="w-5 h-5 text-[#E6F2EE]" strokeWidth={1.75} />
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
                    : courierArrivedAtGate
                      ? 'Kurir Sudah di Depan Gerbang'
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

          <div className="grid grid-cols-2 gap-3">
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
      )}
    </section>
  );
}
