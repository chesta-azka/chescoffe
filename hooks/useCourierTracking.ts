'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  onDisconnect,
  ref as rtdbRef,
  remove as rtdbRemove,
  set as rtdbSet,
} from 'firebase/database';
import { rtdb } from '@/lib/firebase/client';
import {
  COURIER_THROTTLE_MS,
  roundCoordinate,
  shouldEmitLocationUpdate,
} from '@/lib/tracking';

export interface CourierGpsPoint {
  lat: number;
  lng: number;
  heading: number | null;
  updatedAt: number;
}

export interface UseCourierTrackingResult {
  isTracking: boolean;
  wakeLockSupported: boolean;
  wakeLockActive: boolean;
  onDisconnectArmed: boolean;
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
 * Streams high-accuracy courier GPS coordinates (rounded to 5 decimals)
 * to Firebase Realtime Database at `courier_locations/{orderCode}` throttled
 * every 4 seconds, with:
 * - Anti-Stalking / Orphan Data Guard (`onDisconnect(locationRef).remove()`)
 * - Screen Wake Lock API + automatic `visibilitychange` re-acquire
 * - Clean `stopTracking()` that halts watchPosition, releases Wake Lock, and removes the RTDB node.
 */
export function useCourierTracking(
  orderCode: string
): UseCourierTrackingResult {
  const wakeLockSupported = useSyncExternalStore(
    emptySubscribe,
    getWakeLockSupportClient,
    getWakeLockSupportServer
  );

  const [isTracking, setIsTracking] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [onDisconnectArmed, setOnDisconnectArmed] = useState(false);
  const [lastPosition, setLastPosition] = useState<CourierGpsPoint | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const lastEmitMsRef = useRef<number | null>(null);
  const isTrackingRef = useRef(false);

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
    const locationRef = rtdbRef(rtdb, `courier_locations/${orderCode}`);
    try {
      await onDisconnect(locationRef).cancel().catch(() => {});
      await rtdbRemove(locationRef);
    } catch (err) {
      console.error('Failed to clear RTDB courier_locations node:', err);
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
    await Promise.all([releaseWakeLock(), clearCourierLocation()]);
  }, [clearCourierLocation, releaseWakeLock]);

  const startTracking = useCallback(async (): Promise<boolean> => {
    setError(null);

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
    isTrackingRef.current = true;
    setIsTracking(true);

    await acquireWakeLock();

    const activeRtdb = rtdb;
    const locationRef = rtdbRef(activeRtdb, `courier_locations/${orderCode}`);

    // Anti-Stalking / Orphan Data Guard: automatically remove coordinates on unexpected disconnect
    try {
      await onDisconnect(locationRef).remove();
      setOnDisconnectArmed(true);
    } catch (err) {
      console.warn('Could not register RTDB onDisconnect guard:', err);
      setOnDisconnectArmed(false);
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const now = Date.now();
        const point: CourierGpsPoint = {
          lat: roundCoordinate(pos.coords.latitude, 5),
          lng: roundCoordinate(pos.coords.longitude, 5),
          heading:
            typeof pos.coords.heading === 'number' &&
            Number.isFinite(pos.coords.heading)
              ? Math.round(pos.coords.heading)
              : null,
          updatedAt: now,
        };

        // Throttle RTDB writes to once every 4 seconds
        if (
          !shouldEmitLocationUpdate(
            lastEmitMsRef.current,
            now,
            COURIER_THROTTLE_MS
          )
        ) {
          return;
        }

        lastEmitMsRef.current = now;
        setLastPosition(point);

        try {
          await rtdbSet(locationRef, {
            lat: point.lat,
            lng: point.lng,
            heading: point.heading,
            updatedAt: point.updatedAt,
          });
        } catch (err) {
          console.error('RTDB set courier_locations error:', err);
          setError(
            'Gagal mengirim titik GPS ke Firebase Realtime Database. Periksa koneksi & database.rules.json.'
          );
        }
      },
      (geoErr) => {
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
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 10000,
      }
    );

    return true;
  }, [acquireWakeLock, orderCode, stopTracking]);

  // Re-acquire Screen Wake Lock automatically when courier switches back from WhatsApp / Maps
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        isTrackingRef.current
      ) {
        void acquireWakeLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [acquireWakeLock]);

  // Clean up watchPosition and Wake Lock on unmount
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
  }, []);

  return {
    isTracking,
    wakeLockSupported,
    wakeLockActive,
    onDisconnectArmed,
    lastPosition,
    error,
    startTracking,
    stopTracking,
    clearCourierLocation,
  };
}
