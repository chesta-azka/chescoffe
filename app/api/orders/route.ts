import { NextRequest, NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import {
  buildOrderItemSummaryText,
  MAX_ORDER_HISTORY_ITEMS,
  type LocalOrderHistoryEntry,
} from '@/lib/order-history';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

function toIsoDate(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (
    value &&
    typeof value === 'object' &&
    'seconds' in value &&
    typeof (value as { seconds: unknown }).seconds === 'number'
  ) {
    return new Date((value as { seconds: number }).seconds * 1000).toISOString();
  }
  if (typeof value === 'string' && !Number.isNaN(Date.parse(value))) {
    return new Date(value).toISOString();
  }
  return new Date().toISOString();
}

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return NextResponse.json(
      { error: 'Silakan masuk terlebih dahulu untuk melihat riwayat pesanan akun.' },
      { status: 401 }
    );
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    return NextResponse.json(
      { error: 'Token autentikasi kosong.' },
      { status: 401 }
    );
  }

  if (!adminAuth || !adminDb) {
    return NextResponse.json({ orders: [] }, { status: 200 });
  }

  let uid: string;
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    uid = decoded.uid;
  } catch {
    return NextResponse.json(
      { error: 'Sesi login tidak valid atau telah kedaluwarsa.' },
      { status: 401 }
    );
  }

  try {
    const [byUserIdSnap, byCustomerUidSnap] = await Promise.all([
      adminDb
        .collection('orders')
        .where('user_id', '==', uid)
        .limit(MAX_ORDER_HISTORY_ITEMS)
        .get(),
      adminDb
        .collection('orders')
        .where('customer_uid', '==', uid)
        .limit(MAX_ORDER_HISTORY_ITEMS)
        .get(),
    ]);

    const byOrderCode = new Map<string, LocalOrderHistoryEntry>();

    for (const snap of [...byUserIdSnap.docs, ...byCustomerUidSnap.docs]) {
      const data = snap.data() as Record<string, unknown>;
      const orderCode =
        typeof data.order_code === 'string' && data.order_code.trim()
          ? data.order_code.trim().toUpperCase()
          : snap.id;

      const itemsSummary = Array.isArray(data.items_summary)
        ? (data.items_summary as Array<{ product_name: string; quantity: number }>)
        : [];

      byOrderCode.set(orderCode, {
        orderCode,
        createdAt: toIsoDate(data.created_at ?? data.updated_at),
        totalAmount: Number(data.grand_total ?? 0),
        itemSummary: buildOrderItemSummaryText(itemsSummary),
        paymentMethod:
          typeof data.payment_method === 'string' ? data.payment_method : 'qris',
        paymentStatus:
          typeof data.payment_status === 'string'
            ? data.payment_status
            : typeof data.paymentStatus === 'string'
              ? data.paymentStatus
              : undefined,
        status: typeof data.status === 'string' ? data.status : 'MENUNGGU',
      });
    }

    const orders = Array.from(byOrderCode.values())
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, MAX_ORDER_HISTORY_ITEMS);

    return NextResponse.json(
      { orders },
      { status: 200, headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.warn('GET /api/orders lookup failed:', error);
    return NextResponse.json(
      { orders: [] },
      { status: 200, headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }
}
