/**
 * Chescoffe Admin Firebase Cloud Messaging (FCM) Background Service Worker.
 *
 * Security: Zero Firebase credentials are hardcoded in this file.
 * Public Firebase web configuration is passed dynamically via SW registration
 * query parameters by lib/fcm-client.ts.
 */

importScripts('https://www.gstatic.com/firebasejs/11.6.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.6.0/firebase-messaging-compat.js');

function readFirebaseConfigFromUrl() {
  try {
    const url = new URL(self.location.href);
    const apiKey = url.searchParams.get('apiKey') || '';
    const projectId = url.searchParams.get('projectId') || '';
    const messagingSenderId = url.searchParams.get('messagingSenderId') || '';
    const appId = url.searchParams.get('appId') || '';
    const authDomain = url.searchParams.get('authDomain') || '';
    const storageBucket = url.searchParams.get('storageBucket') || '';

    if (!apiKey || !projectId || !messagingSenderId || !appId) {
      return null;
    }

    return {
      apiKey,
      projectId,
      messagingSenderId,
      appId,
      ...(authDomain ? { authDomain } : {}),
      ...(storageBucket ? { storageBucket } : {}),
    };
  } catch {
    return null;
  }
}

function getSafeAdminUrl(rawUrl) {
  if (typeof rawUrl === 'string' && rawUrl.startsWith('/') && !rawUrl.startsWith('//')) {
    return rawUrl;
  }
  return '/admin';
}

const firebaseConfig = readFirebaseConfigFromUrl();

if (firebaseConfig && typeof firebase !== 'undefined') {
  try {
    if (!firebase.apps.length) {
      firebase.initializeApp(firebaseConfig);
    }

    const messaging = firebase.messaging();

    messaging.onBackgroundMessage((payload) => {
      const data = (payload && payload.data) || {};
      const notif = (payload && payload.notification) || {};

      const title =
        notif.title || data.title || 'Orderan Baru Chescoffe!';
      const body =
        notif.body ||
        data.body ||
        'Ada pesanan baru masuk di panel admin Chescoffe.';
      const targetUrl = getSafeAdminUrl(data.url || '/admin');
      const orderCode = data.orderCode || '';

      return self.registration.showNotification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: orderCode ? `chescoffe-order-${orderCode}` : 'chescoffe-admin-order',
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
    // Graceful no-op if SW booted before config query params were attached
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
