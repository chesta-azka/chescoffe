import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Dynamic Firebase Cloud Messaging Service Worker served at `/firebase-messaging-sw.js`.
 * Injects public NEXT_PUBLIC_FIREBASE_* values on the server and binds scope cleanly at `/`.
 */
export async function GET() {
  const config = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() || '',
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() || '',
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() || '',
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim() || '',
    messagingSenderId:
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim() || '',
  };

  const serializedConfig = JSON.stringify(config);

  const script = `
importScripts('https://www.gstatic.com/firebasejs/10.13.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.13.2/firebase-messaging-compat.js');

const firebaseConfig = ${serializedConfig};

function getSafeAdminUrl(rawUrl) {
  if (typeof rawUrl === 'string' && rawUrl.startsWith('/') && !rawUrl.startsWith('//')) {
    return rawUrl;
  }
  return '/admin';
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

if (firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.messagingSenderId && firebaseConfig.appId && typeof firebase !== 'undefined') {
  try {
    if (!firebase.apps.length) {
      firebase.initializeApp(firebaseConfig);
    }

    const messaging = firebase.messaging();

    messaging.onBackgroundMessage((payload) => {
      const data = (payload && payload.data) || {};
      const notif = (payload && payload.notification) || {};

      const title = notif.title || data.title || 'Orderan Baru Chescoffe!';
      const body = notif.body || data.body || 'Ada pesanan baru masuk di panel admin Chescoffe.';
      const targetUrl = getSafeAdminUrl(data.url || '/admin');
      const orderCode = data.orderCode || '';

      return self.registration.showNotification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: orderCode ? 'chescoffe-order-' + orderCode : 'chescoffe-admin-order',
        renotify: true,
        requireInteraction: true,
        vibrate: [200, 100, 200, 100, 250],
        data: {
          url: targetUrl,
          orderCode,
        },
      });
    });
  } catch (err) {
    console.warn('Chescoffe FCM SW init skipped:', err);
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const rawTarget =
    event.notification &&
    event.notification.data &&
    event.notification.data.url
      ? event.notification.data.url
      : '/admin';
  const targetPath = getSafeAdminUrl(rawTarget);

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          try {
            const clientUrl = new URL(client.url);
            if (
              clientUrl.origin === self.location.origin &&
              clientUrl.pathname.startsWith('/admin')
            ) {
              return client.focus();
            }
          } catch {
            // Continue searching clients
          }
        }
        return self.clients.openWindow(targetPath);
      })
  );
});
`.trimStart();

  return new NextResponse(script, {
    status: 200,
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      'Service-Worker-Allowed': '/',
    },
  });
}
