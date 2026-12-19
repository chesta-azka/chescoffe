import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import { normalizeIndonesianPhone } from '@/lib/shipping';
import { buildOrderItemSummaryText } from '@/lib/order-history';
import { sanitizeTextInput } from '@/lib/security';
import type {
  AdminCustomerOrderSummary,
  AdminCustomerRecord,
  StampHistoryEntry,
} from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NON_LTV_STATUSES = new Set([
  'DIBATALKAN',
  'CANCELLED',
  'cancelled',
  'EXPIRED',
  'STOK_HABIS_REFUND',
]);

function toIsoString(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === 'string') return val;
  if (typeof val === 'number' && Number.isFinite(val)) {
    return new Date(val).toISOString();
  }
  if (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return null;
}

function toMillis(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  const iso = toIsoString(val);
  if (!iso) return null;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? null : parsed;
}

function parseStampHistory(raw: unknown): StampHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: StampHistoryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const delta = Number(obj.delta ?? 0);
    if (!Number.isFinite(delta) || delta === 0) continue;
    const createdAt =
      toIsoString(obj.createdAt) || new Date().toISOString();
    entries.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 64)
          : `${createdAt}_${entries.length}`,
      delta: Math.round(delta),
      reason: sanitizeTextInput(obj.reason, 160) || 'Penyesuaian Stempel',
      orderCode:
        typeof obj.orderCode === 'string' && obj.orderCode.trim()
          ? obj.orderCode.trim().slice(0, 32)
          : null,
      actor:
        typeof obj.actor === 'string' && obj.actor.trim()
          ? obj.actor.trim().slice(0, 80)
          : null,
      createdAt,
    });
  }
  return entries
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 50);
}

export async function GET(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang tidak tersedia.' },
      { status: 503 }
    );
  }

  try {
    const [usersSnap, ordersSnap, blacklistSnap, codBlacklistSnap] = await Promise.all([
      adminDb.collection('users').limit(250).get(),
      adminDb
        .collection('orders')
        .orderBy('createdAt', 'desc')
        .limit(500)
        .get()
        .catch(() => adminDb!.collection('orders').limit(500).get()),
      adminDb.collection('blacklisted_phones').limit(300).get(),
      adminDb.collection('cod_blacklist').limit(300).get(),
    ]);

    const blacklistedPhoneSet = new Set<string>();
    const blacklistedUidSet = new Set<string>();

    for (const docSnap of [...blacklistSnap.docs, ...codBlacklistSnap.docs]) {
      const data = docSnap.data() as Record<string, unknown>;
      const docPhone = normalizeIndonesianPhone(
        typeof data.phone === 'string' ? data.phone : docSnap.id
      );
      if (docPhone) blacklistedPhoneSet.add(docPhone);
      if (typeof data.userId === 'string' && data.userId.trim()) {
        blacklistedUidSet.add(data.userId.trim());
      }
    }

    const ordersByUid = new Map<
      string,
      {
        totalOrders: number;
        totalSpent: number;
        lastOrderMs: number | null;
        orders: AdminCustomerOrderSummary[];
      }
    >();

    for (const orderDoc of ordersSnap.docs) {
      const data = orderDoc.data() as Record<string, unknown>;
      const uid =
        typeof data.user_id === 'string' && data.user_id.trim()
          ? data.user_id.trim()
          : typeof data.customer_uid === 'string' &&
              data.customer_uid.trim() &&
              data.customer_uid !== 'guest'
            ? data.customer_uid.trim()
            : null;
      if (!uid) continue;

      const status = String(data.status ?? 'MENUNGGU');
      const grandTotal = Number(data.grand_total ?? data.grandTotal ?? 0);
      const safeTotal =
        Number.isFinite(grandTotal) && grandTotal > 0 ? Math.round(grandTotal) : 0;
      const createdAtIso =
        toIsoString(data.created_at) ??
        toIsoString(data.createdAt) ??
        new Date().toISOString();
      const createdMs = Date.parse(createdAtIso);

      const rawItems = Array.isArray(data.items)
        ? (data.items as Array<{ product_name?: string; quantity?: number }>)
        : [];
      const itemSummary = buildOrderItemSummaryText(
        rawItems.map((it) => ({
          product_name: String(it.product_name ?? 'Menu'),
          quantity: Math.max(1, Number(it.quantity ?? 1)),
        }))
      );

      const bucket = ordersByUid.get(uid) ?? {
        totalOrders: 0,
        totalSpent: 0,
        lastOrderMs: null,
        orders: [],
      };

      if (!NON_LTV_STATUSES.has(status)) {
        bucket.totalOrders += 1;
        bucket.totalSpent += safeTotal;
      }

      if (
        !Number.isNaN(createdMs) &&
        (bucket.lastOrderMs === null || createdMs > bucket.lastOrderMs)
      ) {
        bucket.lastOrderMs = createdMs;
      }

      if (bucket.orders.length < 25) {
        bucket.orders.push({
          orderCode: String(data.order_code ?? orderDoc.id),
          createdAt: createdAtIso,
          grandTotal: safeTotal,
          status,
          itemSummary,
          paymentMethod: String(data.payment_method ?? 'qris'),
        });
      }

      ordersByUid.set(uid, bucket);
    }

    const customers: AdminCustomerRecord[] = usersSnap.docs.map((userDoc) => {
      const data = userDoc.data() as Record<string, unknown>;
      const uid = userDoc.id;
      const phone = typeof data.phone === 'string' ? data.phone.trim() : '';
      const normalizedPhone = phone ? normalizeIndonesianPhone(phone) : '';
      const orderStats = ordersByUid.get(uid);

      const isBlacklisted =
        data.isBlacklisted === true ||
        data.isCodBlocked === true ||
        blacklistedUidSet.has(uid) ||
        (Boolean(normalizedPhone) && blacklistedPhoneSet.has(normalizedPhone));

      const lastSeenMs =
        toMillis(data.lastSeenMs) ??
        toMillis(data.lastSeen) ??
        toMillis(data.updatedAt) ??
        orderStats?.lastOrderMs ??
        toMillis(data.createdAt);

      const history = parseStampHistory(data.stamp_history);
      // Provide an informative starter entry if welcome bonus was claimed before stamp_history existed
      if (
        history.length === 0 &&
        (data.welcomeBonusClaimed === true || Number(data.stamps ?? 0) >= 2)
      ) {
        history.push({
          id: `welcome_${uid}`,
          delta: 2,
          reason: 'Bonus Daftar Member Baru',
          orderCode: null,
          actor: 'system',
          createdAt: toIsoString(data.createdAt) ?? new Date().toISOString(),
        });
      }

      return {
        uid,
        displayName:
          sanitizeTextInput(data.displayName, 80) ||
          sanitizeTextInput(
            typeof data.email === 'string' ? data.email.split('@')[0] : '',
            60
          ) ||
          'Member Chescoffe',
        email: typeof data.email === 'string' ? data.email.trim().toLowerCase() : '',
        phone,
        photoURL:
          typeof data.photoURL === 'string' && data.photoURL.trim()
            ? data.photoURL.trim()
            : null,
        stamps: Math.max(0, Math.floor(Number(data.stamps ?? 0) || 0)),
        freeDrinksAvailable: Math.max(
          0,
          Math.floor(Number(data.freeDrinksAvailable ?? 0) || 0)
        ),
        totalOrders: orderStats?.totalOrders ?? 0,
        totalSpent: orderStats?.totalSpent ?? 0,
        isBlacklisted,
        lastSeenMs,
        createdAt: toIsoString(data.createdAt),
        stampHistory: history,
        orders: orderStats?.orders ?? [],
      };
    });

    customers.sort(
      (a, b) =>
        b.totalSpent - a.totalSpent ||
        (b.lastSeenMs ?? 0) - (a.lastSeenMs ?? 0)
    );

    return NextResponse.json(
      { customers, count: customers.length },
      { status: 200 }
    );
  } catch (error) {
    console.error('GET /api/admin/customers error:', error);
    return NextResponse.json(
      { error: 'Gagal memuat data pelanggan CRM.' },
      { status: 500 }
    );
  }
}
