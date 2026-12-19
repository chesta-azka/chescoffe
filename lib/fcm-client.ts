'use client';

import {
  getMessaging,
  getToken,
  isSupported,
  onMessage,
  type MessagePayload,
  type Messaging,
} from 'firebase/messaging';
import { firebaseApp } from '@/lib/firebase/client';
import { adminFetch } from '@/lib/adminFetch';

const LEGACY_FCM_SW_SCOPE_FRAGMENT = 'firebase-cloud-messaging-push-scope';
const FCM_TOKEN_STORAGE_KEY = 'chescoffe_admin_fcm_token';
const SW_READY_TIMEOUT_MS = 8000;
const GET_TOKEN_TIMEOUT_MS = 8000;

export interface RegisterAdminPushResult {
  ok: boolean;
  token?: string;
  deviceCount?: number;
  unsupported?: boolean;
  error?: string;
}

export function getSavedAdminFcmToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(FCM_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveAdminFcmToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.localStorage.setItem(FCM_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(FCM_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restriction
  }
}

export function getBrowserNotificationPermission():
  | NotificationPermission
  | 'unsupported' {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator)
  ) {
    return 'unsupported';
  }
  return Notification.permission;
}

async function getSupportedMessaging(): Promise<Messaging | null> {
  if (typeof window === 'undefined' || !firebaseApp) return null;
  try {
    const supported = await isSupported();
    if (!supported) return null;
    return getMessaging(firebaseApp);
  } catch {
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(message));
    }, timeoutMs);

    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function waitForActiveServiceWorker(
  registration: ServiceWorkerRegistration
): Promise<ServiceWorkerRegistration> {
  if (registration.active && registration.active.state === 'activated') {
    return registration;
  }

  const candidate = registration.installing || registration.waiting || registration.active;
  if (!candidate) {
    return withTimeout(
      navigator.serviceWorker.ready,
      SW_READY_TIMEOUT_MS,
      'Service Worker notifikasi tidak kunjung aktif (Timeout 8 detik).'
    );
  }

  if (candidate.state === 'activated') {
    return registration;
  }

  return withTimeout(
    new Promise<ServiceWorkerRegistration>((resolve, reject) => {
      const handleState = () => {
        if (candidate.state === 'activated') {
          candidate.removeEventListener('statechange', handleState);
          resolve(registration);
        } else if (candidate.state === 'redundant') {
          candidate.removeEventListener('statechange', handleState);
          reject(new Error('Service Worker gagal diaktifkan (redundant).'));
        }
      };
      candidate.addEventListener('statechange', handleState);
      if (registration.active?.state === 'activated') {
        candidate.removeEventListener('statechange', handleState);
        resolve(registration);
      }
    }),
    SW_READY_TIMEOUT_MS,
    'Service Worker notifikasi gagal aktif dalam 8 detik.'
  );
}

/**
 * Unregisters legacy isolated-scope FCM workers that prevented navigator.serviceWorker.ready
 * or conflicted with root `/firebase-messaging-sw.js`.
 */
async function unregisterLegacyFcmWorkers(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(
      regs
        .filter((reg) => reg.scope.includes(LEGACY_FCM_SW_SCOPE_FRAGMENT))
        .map((reg) => reg.unregister().catch(() => false))
    );
  } catch {
    // Non-blocking cleanup
  }
}

/**
 * Registers root `/firebase-messaging-sw.js`, obtains the FCM token with bounded 8s timeouts,
 * and saves the token securely via `POST /api/admin/fcm-token`.
 */
export async function registerAdminFcmPush(): Promise<RegisterAdminPushResult> {
  if (typeof window === 'undefined') {
    return { ok: false, error: 'Hanya tersedia di browser.' };
  }

  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    return {
      ok: false,
      unsupported: true,
      error:
        'Pasang dulu ke Layar Utama (Add to Home Screen) untuk mengaktifkan notifikasi.',
    };
  }

  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY?.trim() || '';
  if (!vapidKey) {
    return {
      ok: false,
      error: 'VAPID Key belum terpasang di Environment Variables Vercel.',
    };
  }

  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() || '';
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() || '';
  const senderId = process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim() || '';
  const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim() || '';
  if (!apiKey || !projectId || !senderId || !appId) {
    return {
      ok: false,
      error: 'Konfigurasi Firebase Messaging client belum lengkap.',
    };
  }

  const messaging = await getSupportedMessaging();
  if (!messaging) {
    return {
      ok: false,
      unsupported: true,
      error:
        'Pasang dulu ke Layar Utama (Add to Home Screen) atau gunakan Chrome/Edge non-Incognito untuk mengaktifkan notifikasi.',
    };
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return {
        ok: false,
        error:
          permission === 'denied'
            ? 'Izin notifikasi ditolak. Aktifkan izin notifikasi di pengaturan browser.'
            : 'Izin notifikasi belum disetujui.',
      };
    }

    await unregisterLegacyFcmWorkers();

    const registration = await withTimeout(
      navigator.serviceWorker.register('/firebase-messaging-sw.js', {
        scope: '/',
        updateViaCache: 'none',
      }),
      SW_READY_TIMEOUT_MS,
      'Pendaftaran Service Worker notifikasi timeout (8 detik).'
    );

    await registration.update().catch(() => {});
    const activeReg = await waitForActiveServiceWorker(registration);

    const token = await withTimeout(
      getToken(messaging, {
        vapidKey,
        serviceWorkerRegistration: activeReg,
      }),
      GET_TOKEN_TIMEOUT_MS,
      'Waktu koneksi FCM habis (Timeout 8 detik). Pastikan koneksi stabil lalu coba lagi.'
    );

    if (!token) {
      return {
        ok: false,
        error: 'Gagal mendapatkan token FCM dari perangkat ini.',
      };
    }

    const response = await adminFetch<{ ok?: boolean; count?: number }>(
      '/api/admin/fcm-token',
      {
        method: 'POST',
        body: {
          token,
          userAgent: navigator.userAgent.slice(0, 220),
        },
      }
    );

    saveAdminFcmToken(token);

    return {
      ok: true,
      token,
      deviceCount: typeof response.count === 'number' ? response.count : undefined,
    };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Gagal mengaktifkan notifikasi HP (layar mati).';
    return { ok: false, error: msg };
  }
}

export async function sendAdminTestPush(): Promise<{
  ok: boolean;
  sent?: number;
  error?: string;
}> {
  try {
    const res = await adminFetch<{
      ok?: boolean;
      sent?: number;
      error?: string;
    }>('/api/admin/fcm-token/test', { method: 'POST' });
    return { ok: Boolean(res.ok), sent: res.sent ?? 0 };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal mengirim tes notifikasi.',
    };
  }
}

/**
 * Subscribes to foreground FCM messages while /admin is currently open.
 */
export async function subscribeForegroundAdminPush(
  handler: (payload: MessagePayload) => void
): Promise<() => void> {
  const messaging = await getSupportedMessaging();
  if (!messaging) return () => {};
  return onMessage(messaging, handler);
}
