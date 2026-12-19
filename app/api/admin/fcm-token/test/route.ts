import { NextRequest, NextResponse } from 'next/server';
import { adminDb, adminMessaging } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import { extractInvalidFcmTokenDocIds, type TokenDocEntry } from '@/lib/sendAdminPush';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/fcm-token/test
 * Sends a test Web Push notification to all registered admin FCM devices.
 */
export async function POST(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb || !adminMessaging) {
    return NextResponse.json(
      { error: 'Firebase Admin Messaging belum terkonfigurasi.' },
      { status: 503 }
    );
  }

  try {
    const snap = await adminDb.collection('admin_fcm_tokens').get();
    const entries: TokenDocEntry[] = [];
    const seen = new Set<string>();

    for (const docSnap of snap.docs) {
      const data = docSnap.data() as { token?: unknown };
      const token = typeof data.token === 'string' ? data.token.trim() : '';
      if (token.length >= 20 && !seen.has(token)) {
        seen.add(token);
        entries.push({ docId: docSnap.id, token });
      }
    }

    if (entries.length === 0) {
      return NextResponse.json(
        { error: 'Belum ada perangkat admin yang mengaktifkan Notif HP.' },
        { status: 400 }
      );
    }

    const title = 'Tes Notif HP Chescoffe';
    const body = 'Notifikasi layar mati aktif! Orderan baru akan berbunyi di perangkat ini.';

    const appBaseUrl = (
      process.env.APP_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      ''
    )
      .trim()
      .replace(/\/$/, '');
    const clickLink = appBaseUrl ? `${appBaseUrl}/admin` : '/admin';

    const batchResponse = await adminMessaging.sendEachForMulticast({
      tokens: entries.map((e) => e.token),
      notification: { title, body },
      data: {
        title,
        body,
        url: '/admin',
        type: 'test_push',
      },
      webpush: {
        headers: {
          Urgency: 'high',
          TTL: '300',
        },
        notification: {
          title,
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: 'chescoffe-admin-test-notif',
          renotify: true,
        },
        fcmOptions: {
          link: clickLink,
        },
      },
    });

    if (batchResponse.failureCount > 0) {
      const invalidDocIds = extractInvalidFcmTokenDocIds(
        entries,
        batchResponse.responses
      );
      if (invalidDocIds.length > 0) {
        const batch = adminDb.batch();
        for (const docId of invalidDocIds) {
          batch.delete(adminDb.collection('admin_fcm_tokens').doc(docId));
        }
        await batch.commit().catch(() => {});
      }
    }

    return NextResponse.json(
      {
        ok: true,
        sent: batchResponse.successCount,
        failed: batchResponse.failureCount,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Admin test FCM push error:', error);
    return NextResponse.json(
      { error: 'Gagal mengirim tes notifikasi push.' },
      { status: 500 }
    );
  }
}
