import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import {
  isUnpaidQrisOrder,
  mapRawOrderToAdminRecord,
  type AdminOrderRecord,
} from '@/lib/admin-utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

/**
 * GET /api/admin/orders
 * Protected by verifyAdminRequest (Firebase Admin SDK) so the Admin Panel
 * can ALWAYS fetch up-to-date orders even if client-side Firestore Rules
 * block or drop onSnapshot subscriptions.
 */
export async function GET(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  const rawLimit = Number(req.nextUrl.searchParams.get('limit'));
  const limitCount =
    Number.isFinite(rawLimit) && rawLimit >= 1
      ? Math.min(MAX_LIMIT, Math.round(rawLimit))
      : DEFAULT_LIMIT;

  try {
    let docs: Array<{ id: string; data: Record<string, unknown> }> = [];

    try {
      const snap = await adminDb
        .collection('orders')
        .orderBy('created_at', 'desc')
        .limit(limitCount)
        .get();
      docs = snap.docs.map((d) => ({
        id: d.id,
        data: d.data() as Record<string, unknown>,
      }));
    } catch {
      // Fallback if index or mixed timestamp field names exist
      const fallbackSnap = await adminDb
        .collection('orders')
        .limit(MAX_LIMIT)
        .get();
      docs = fallbackSnap.docs.map((d) => ({
        id: d.id,
        data: d.data() as Record<string, unknown>,
      }));
    }

    // Also safeguard: if orderBy('created_at') returned empty, check unfiltered once
    // in case legacy docs used `createdAt` instead of `created_at`
    if (docs.length === 0) {
      const legacySnap = await adminDb
        .collection('orders')
        .limit(limitCount)
        .get();
      docs = legacySnap.docs.map((d) => ({
        id: d.id,
        data: d.data() as Record<string, unknown>,
      }));
    }

    const orders: AdminOrderRecord[] = docs
      .map((entry) => mapRawOrderToAdminRecord(entry.id, entry.data))
      .filter((order) => !isUnpaidQrisOrder(order))
      .sort((a, b) => b.created_at_ms - a.created_at_ms)
      .slice(0, limitCount);

    return NextResponse.json(
      {
        orders,
        count: orders.length,
        synced_at_ms: Date.now(),
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (error) {
    console.error('Admin GET orders error:', error);
    return NextResponse.json(
      { error: 'Gagal memuat daftar pesanan dari Firestore.' },
      { status: 500 }
    );
  }
}
