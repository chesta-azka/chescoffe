'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  off,
  onDisconnect,
  onValue,
  ref as rtdbRef,
  remove as rtdbRemove,
  set as rtdbSet,
} from 'firebase/database';
import { rtdb } from '@/lib/firebase/client';
import { shouldEmitLocationUpdate } from '@/lib/tracking';
import {
  COURIER_REALTIME_MIN_MOVEMENT_METERS,
  COURIER_REALTIME_THROTTLE_MS,
  shouldAcceptCourierGpsPoint,
} from '@/lib/gps-filter';
import type { Coordinates } from '@/lib/shipping';

export interface CourierGpsPoint {
  lat: number;
  lng: number;
  heading: number | null;
  speed: number | null;
  accuracy: number | null;
  updatedAt: number;
}

export interface UseCourierTrackingOptions {
  throttleMs?: number;
  minMovementMeters?: number;
  paused?: boolean;
}

export interface UseCourierTrackingResult {
  isTracking: boolean;
  wakeLockSupported: boolean;
  wakeLockActive: boolean;
  onDisconnectArmed: boolean;
  rtdbConnected: boolean;
  latestAccuracy: number | null;
  lastPosition: CourierGpsPoint | null;
  error: string | null;
  startTracking: () => Promise<boolean>;
  stopTracking: () => Promise<void>;
  clearCourierLocation: () => Promise<void>;
}

const emptySubscribe = () => () => {};

function getWakeLockSupportClient(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    'wakeLock' in navigator && typeof navigator.wakeLock?.request === 'function'
  );
}

function getWakeLockSupportServer(): boolean {
  return true;
}

/**
 * Streams real device GPS coordinates (no hardcoded outlet origin fallback)
 * to Firebase Realtime Database at `courier_tracking/{orderCode}` (with legacy `courier_locations/{orderCode}` mirror),
 * protected by:
 * - Immediate `getCurrentPosition` + high-accuracy `watchPosition` (`maximumAge: 1000`, `timeout: 10000`)
 * - Jitter filter (`accuracy <= 40m` and movement `>= 2m` after initial point) + automatic bearing fallback
 * - Battery-safe RTDB throttle (`1800ms`, within 1.5–2s target)
 * - Live `.info/connected` RTDB connection monitor
 * - Anti-Stalking / Orphan Data Guard (`onDisconnect(...).remove()`)
 * - Screen Wake Lock API + automatic `visibilitychange` re-acquire
 */
export function useCourierTracking(
  orderCode: string,
  options?: UseCourierTrackingOptions
): UseCourierTrackingResult {
  const throttleMs = options?.throttleMs ?? COURIER_REALTIME_THROTTLE_MS;
  const minMovementMeters =
    options?.minMovementMeters ?? COURIER_REALTIME_MIN_MOVEMENT_METERS;
  const paused = Boolean(options?.paused);

  const wakeLockSupported = useSyncExternalStore(
    emptySubscribe,
    getWakeLockSupportClient,
    getWakeLockSupportServer
  );

  const [isTracking, setIsTracking] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [onDisconnectArmed, setOnDisconnectArmed] = useState(false);
  const [rtdbConnected, setRtdbConnected] = useState(false);
  const [latestAccuracy, setLatestAccuracy] = useState<number | null>(null);
  const [lastPosition, setLastPosition] = useState<CourierGpsPoint | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const lastEmitMsRef = useRef<number | null>(null);
  const lastAcceptedCoordsRef = useRef<Coordinates | null>(null);
  const isTrackingRef = useRef(false);
  const pausedRef = useRef(paused);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  // Monitor real Firebase Realtime Database connection status (`.info/connected`)
  useEffect(() => {
    if (!rtdb) {
      const timer = window.setTimeout(() => setRtdbConnected(false), 0);
      return () => window.clearTimeout(timer);
    }

    const connectedRef = rtdbRef(rtdb, '.info/connected');
    const unsub = onValue(
      connectedRef,
      (snap) => {
        setRtdbConnected(snap.val() === true);
      },
      () => {
        setRtdbConnected(false);
      }
    );

    return () => {
      unsub();
      off(connectedRef);
    };
  }, []);

  const releaseWakeLock = useCallback(async () => {
    const sentinel = wakeLockRef.current;
    wakeLockRef.current = null;
    if (sentinel && !sentinel.released) {
      try {
        await sentinel.release();
      } catch {
        // Ignore release errors when tab is already hidden
      }
    }
    setWakeLockActive(false);
  }, []);

  const acquireWakeLock = useCallback(async () => {
    if (typeof navigator === 'undefined') return;
    if (
      !('wakeLock' in navigator) ||
      typeof navigator.wakeLock?.request !== 'function'
    ) {
      setWakeLockActive(false);
      return;
    }

    try {
      const sentinel = await navigator.wakeLock.request('screen');
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
      sentinel.addEventListener('release', () => {
        setWakeLockActive(false);
      });
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  const clearCourierLocation = useCallback(async () => {
    if (!orderCode || !rtdb) return;
    const trackingNodeRef = rtdbRef(rtdb, `courier_tracking/${orderCode}`);
    const legacyLocationRef = rtdbRef(rtdb, `courier_locations/${orderCode}`);
    try {
      await Promise.all([
        onDisconnect(trackingNodeRef).cancel().catch(() => {}),
        onDisconnect(legacyLocationRef).cancel().catch(() => {}),
      ]);
      await Promise.all([
        rtdbRemove(trackingNodeRef).catch(() => {}),
        rtdbRemove(legacyLocationRef).catch(() => {}),
      ]);
    } catch (err) {
      console.error('Failed to clear RTDB courier tracking node:', err);
    } finally {
      setOnDisconnectArmed(false);
    }
  }, [orderCode]);

  const stopTracking = useCallback(async () => {
    isTrackingRef.current = false;
    setIsTracking(false);

    if (watchIdRef.current !== null && typeof navigator !== 'undefined') {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    lastEmitMsRef.current = null;
    lastAcceptedCoordsRef.current = null;
    await Promise.all([releaseWakeLock(), clearCourierLocation()]);
  }, [clearCourierLocation, releaseWakeLock]);

  const startTracking = useCallback(async (): Promise<boolean> => {
    setError(null);

    if (!orderCode) {
      setError('Pilih pesanan aktif terlebih dahulu sebelum menyalakan GPS.');
      return false;
    }

    if (!rtdb) {
      setError('Sambungan Firebase Realtime Database sedang diputuskan.');
      return false;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Perangkat atau browser ini tidak mendukung pelacakan GPS.');
      return false;
    }

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    lastEmitMsRef.current = null;
    lastAcceptedCoordsRef.current = null;
    isTrackingRef.current = true;
    setIsTracking(true);

    await acquireWakeLock();

    const activeRtdb = rtdb;
    const trackingNodeRef = rtdbRef(activeRtdb, `courier_tracking/${orderCode}`);
    const legacyLocationRef = rtdbRef(activeRtdb, `courier_locations/${orderCode}`);

    // Anti-Stalking / Orphan Data Guard: automatically remove coordinates on unexpected disconnect
    try {
      await Promise.all([
        onDisconnect(trackingNodeRef).remove(),
        onDisconnect(legacyLocationRef).remove(),
      ]);
      setOnDisconnectArmed(true);
    } catch (err) {
      console.warn('Could not register RTDB onDisconnect guard:', err);
      setOnDisconnectArmed(false);
    }

    const handleGpsSample = async (
      pos: GeolocationPosition,
      isInitialStart: boolean
    ) => {
      if (!isTrackingRef.current || pausedRef.current) return;
      const now = Date.now();

      if (
        typeof pos.coords.accuracy === 'number' &&
        Number.isFinite(pos.coords.accuracy)
      ) {
        setLatestAccuracy(Math.round(pos.coords.accuracy * 10) / 10);
      }

      const decision = shouldAcceptCourierGpsPoint(
        lastAcceptedCoordsRef.current,
        {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          heading: pos.coords.heading,
          speed: pos.coords.speed,
          accuracy: pos.coords.accuracy,
          updatedAt: now,
        },
        { minMovementMeters }
      );

      if (!decision.accepted) {
        return;
      }

      // Emit first fix immediately; throttle subsequent watch updates (1.5-2s)
      if (
        !isInitialStart &&
        !shouldEmitLocationUpdate(lastEmitMsRef.current, now, throttleMs)
      ) {
        return;
      }

      lastEmitMsRef.current = now;
      lastAcceptedCoordsRef.current = {
        lat: decision.point.lat,
        lng: decision.point.lng,
      };
      setLastPosition(decision.point);
      setError(null);

      const rtdbPayload = {
        lat: decision.point.lat,
        lng: decision.point.lng,
        heading: decision.point.heading,
        speed: decision.point.speed,
        accuracy: decision.point.accuracy,
        updatedAt: decision.point.updatedAt,
      };

      try {
        await Promise.all([
          rtdbSet(trackingNodeRef, rtdbPayload),
          rtdbSet(legacyLocationRef, {
            ...rtdbPayload,
            order_id: orderCode,
            updated_at: decision.point.updatedAt,
          }),
        ]);
      } catch (err) {
        console.error('RTDB set courier_tracking error:', err);
        setError(
          'Gagal mengirim titik GPS ke Firebase Realtime Database. Periksa koneksi & database.rules.json.'
        );
      }
    };

    const handleGpsError = (geoErr: GeolocationPositionError) => {
      if (geoErr.code === geoErr.PERMISSION_DENIED) {
        setError(
          'Izin lokasi ditolak. Aktifkan izin GPS pada browser agar lokasi kurir dapat dikirim.'
        );
        void stopTracking();
      } else if (geoErr.code === geoErr.POSITION_UNAVAILABLE) {
        setError('Sinyal GPS sedang lemah. Pastikan GPS perangkat aktif.');
      } else {
        setError('Menunggu sinyal GPS yang lebih stabil...');
      }
    };

    const geoOptions: PositionOptions = {
      enableHighAccuracy: true,
      maximumAge: 1000,
      timeout: 10000,
    };

    // 1. Capture real device starting point immediately from device GPS (zero outlet hardcoding)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void handleGpsSample(pos, true);
      },
      handleGpsError,
      geoOptions
    );

    // 2. Stream continuous movement via watchPosition with jitter & accuracy filtering
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        void handleGpsSample(pos, false);
      },
      handleGpsError,
      geoOptions
    );

    return true;
  }, [acquireWakeLock, minMovementMeters, orderCode, stopTracking, throttleMs]);

  // Re-acquire Screen Wake Lock automatically when courier switches back from WhatsApp / Maps
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        isTrackingRef.current &&
        !pausedRef.current
      ) {
        void acquireWakeLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [acquireWakeLock]);

  // Clean up watchPosition and Wake Lock on unmount or order change
  useEffect(() => {
    return () => {
      isTrackingRef.current = false;
      if (watchIdRef.current !== null && typeof navigator !== 'undefined') {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      const sentinel = wakeLockRef.current;
      wakeLockRef.current = null;
      if (sentinel && !sentinel.released) {
        void sentinel.release().catch(() => {});
      }
    };
  }, [orderCode]);

  return {
    isTracking,
    wakeLockSupported,
    wakeLockActive,
    onDisconnectArmed,
    rtdbConnected,
    latestAccuracy,
    lastPosition,
    error,
    startTracking,
    stopTracking,
    clearCourierLocation,
  };
}
