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

const FCM_SW_SCOPE = '/firebase-cloud-messaging-push-scope';
const FCM_TOKEN_STORAGE_KEY = 'chescoffe_admin_fcm_token';

export interface RegisterAdminPushResult {
  ok: boolean;
  token?: string;
  deviceCount?: number;
  error?: string;
}

function buildFcmServiceWorkerUrl(): string | null {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() || '';
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() || '';
  const messagingSenderId =
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim() || '';
  const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim() || '';

  if (!apiKey || !projectId || !messagingSenderId || !appId) {
    return null;
  }

  const params = new URLSearchParams({
    apiKey,
    projectId,
    messagingSenderId,
    appId,
  });

  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim();
  const storageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim();
  if (authDomain) params.set('authDomain', authDomain);
  if (storageBucket) params.set('storageBucket', storageBucket);

  return `/firebase-messaging-sw.js?${params.toString()}`;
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
  if (typeof window === 'undefined' || !('Notification' in window)) {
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

/**
 * Requests browser Notification permission, registers the isolated FCM service worker,
 * fetches the FCM Web Push token using NEXT_PUBLIC_FIREBASE_VAPID_KEY, and saves it
 * securely via verifyAdmin-protected POST /api/admin/fcm-token.
 */
export async function registerAdminFcmPush(): Promise<RegisterAdminPushResult> {
  if (typeof window === 'undefined') {
    return { ok: false, error: 'Hanya tersedia di browser.' };
  }

  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    return {
      ok: false,
      error:
        'Browser ini belum mendukung Web Push Notification. Gunakan Chrome/Edge atau install PWA di Home Screen.',
    };
  }

  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY?.trim() || '';
  if (!vapidKey) {
    return {
      ok: false,
      error:
        'NEXT_PUBLIC_FIREBASE_VAPID_KEY belum diisi di environment Vercel / Firebase Console (Cloud Messaging > Web Push certificates).',
    };
  }

  const swUrl = buildFcmServiceWorkerUrl();
  if (!swUrl) {
    return {
      ok: false,
      error: 'Konfigurasi Firebase Messaging client belum lengkap.',
    };
  }

  const messaging = await getSupportedMessaging();
  if (!messaging) {
    return {
      ok: false,
      error:
        'Firebase Cloud Messaging tidak didukung di mode/browser ini (pastikan HTTPS & bukan Incognito).',
    };
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return {
        ok: false,
        error:
          permission === 'denied'
            ? 'Izin notifikasi diblokir browser. Aktifkan izin Notifikasi untuk situs ini di pengaturan browser.'
            : 'Izin notifikasi belum disetujui.',
      };
    }

    const registration = await navigator.serviceWorker.register(swUrl, {
      scope: FCM_SW_SCOPE,
    });
    await navigator.serviceWorker.ready;

    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: registration,
    });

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
