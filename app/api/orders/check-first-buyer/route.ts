import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { DEFAULT_STORE_SETTINGS } from '@/lib/seed-data';
import {
  isValidIndonesianWhatsApp,
  toIndonesianPhoneVariants,
} from '@/lib/shipping';
import {
  evaluateFirstBuyerPromo,
  NON_COUNTING_ORDER_STATUSES,
} from '@/lib/vouchers';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';
import type { StoreSettings } from '@/types';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit({
    key: `check-first-buyer:${clientIp}`,
    limit: 20,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Terlalu banyak permintaan pengecekan promo. Coba lagi dalam ${rl.retryAfterSeconds} detik.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rl.retryAfterSeconds) },
      }
    );
  }

  let body: { phone?: unknown; subtotal?: unknown } = {};
  try {
    body = (await req.json()) as { phone?: unknown; subtotal?: unknown };
  } catch {
    body = {};
  }

  const subtotal = Math.max(0, Math.round(Number(body.subtotal ?? 0) || 0));
  const rawPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const phoneVariants = isValidIndonesianWhatsApp(rawPhone)
    ? toIndonesianPhoneVariants(rawPhone)
    : [];

  let userId: string | null = null;
  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ') && adminAuth) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        userId = decoded.uid;
      } catch {
        // Invalid token falls back to guest/phone check
      }
    }
  }

  if (!adminDb || (!userId && phoneVariants.length === 0)) {
    return NextResponse.json({
      isFirstBuyer: false,
      active: false,
      discountAmount: 0,
      label: '',
    });
  }

  try {
    const settingsSnap = await adminDb
      .collection('store_settings')
      .doc('main')
      .get();
    const settings: Partial<StoreSettings> = settingsSnap.exists
      ? (settingsSnap.data() as Partial<StoreSettings>)
      : DEFAULT_STORE_SETTINGS;

    const priorOrderIds = new Set<string>();

    const [byUidSnap, byPhoneSnap] = await Promise.all([
      userId
        ? adminDb
            .collection('orders')
            .where('user_id', '==', userId)
            .limit(20)
            .get()
        : Promise.resolve(null),
      phoneVariants.length > 0
        ? adminDb
            .collection('orders')
            .where('customer_phone', 'in', phoneVariants)
            .limit(20)
            .get()
        : Promise.resolve(null),
    ]);

    for (const snap of [byUidSnap, byPhoneSnap]) {
      if (!snap) continue;
      for (const docSnap of snap.docs) {
        const status = String(docSnap.data()?.status ?? '');
        if (!NON_COUNTING_ORDER_STATUSES.has(status)) {
          priorOrderIds.add(docSnap.id);
        }
      }
    }

    const isFirstBuyer = priorOrderIds.size === 0;
    const promo = evaluateFirstBuyerPromo({
      settings,
      isFirstBuyer,
      subtotal,
    });

    return NextResponse.json({
      isFirstBuyer,
      active: promo.active,
      discountAmount: promo.discountAmount,
      label: promo.label,
    });
  } catch (error) {
    console.error('Check first buyer error:', error);
    return NextResponse.json({
      isFirstBuyer: false,
      active: false,
      discountAmount: 0,
      label: '',
    });
  }
}
