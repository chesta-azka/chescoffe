import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';
import { ORDER_CODE_PATTERN } from '@/lib/order-status-transition';
import {
  isMatchingOrderPhone,
  timingSafeCompareSecret,
} from '@/lib/cod-anti-fiktif';
import { logAuditEvent } from '@/lib/auditLog';
import { sendAdminPush } from '@/lib/sendAdminPush';
import type { Product, ProductVariant, ProductVariantId } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit({
    key: `webhook-wa-cod:${clientIp}`,
    limit: 60,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Terlalu banyak permintaan webhook.' },
      {
        status: 429,
        headers: { 'Retry-After': String(rl.retryAfterSeconds) },
      }
    );
  }

  const expectedSecret = (process.env.WHATSAPP_WEBHOOK_SECRET ?? '').trim();
  if (!expectedSecret) {
    return NextResponse.json(
      { error: 'WHATSAPP_WEBHOOK_SECRET belum dikonfigurasi.' },
      { status: 503 }
    );
  }

  const providedSecret = req.headers.get('x-webhook-secret');
  if (!timingSafeCompareSecret(providedSecret, expectedSecret)) {
    void logAuditEvent({
      category: 'SECURITY',
      action: 'WA_COD_WEBHOOK_UNAUTHORIZED',
      actor: clientIp,
      metadata: { reason: 'invalid_webhook_secret' },
    });
    return NextResponse.json(
      { error: 'Signature webhook tidak valid.' },
      { status: 401 }
    );
  }

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang tidak tersedia.' },
      { status: 503 }
    );
  }

  let body: { orderCode?: unknown; action?: unknown; phone?: unknown };
  try {
    body = (await req.json()) as {
      orderCode?: unknown;
      action?: unknown;
      phone?: unknown;
    };
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400 }
    );
  }

  const orderCode =
    typeof body.orderCode === 'string'
      ? body.orderCode.trim().toUpperCase()
      : '';
  if (!ORDER_CODE_PATTERN.test(orderCode)) {
    return NextResponse.json(
      { error: 'Format orderCode tidak valid.' },
      { status: 400 }
    );
  }

  const rawAction =
    typeof body.action === 'string' ? body.action.trim().toUpperCase() : '';
  if (rawAction !== 'CONFIRM' && rawAction !== 'CANCEL') {
    return NextResponse.json(
      { error: 'Action harus CONFIRM atau CANCEL.' },
      { status: 400 }
    );
  }
  const action = rawAction as 'CONFIRM' | 'CANCEL';
  const incomingPhone = typeof body.phone === 'string' ? body.phone.trim() : '';

  const db = adminDb;

  try {
    let orderRef = db.collection('orders').doc(orderCode);
    const initialSnap = await orderRef.get();
    if (!initialSnap.exists) {
      const fallbackSnap = await db
        .collection('orders')
        .where('order_code', '==', orderCode)
        .limit(1)
        .get();
      if (!fallbackSnap.empty) {
        orderRef = fallbackSnap.docs[0].ref;
      }
    }

    const publicRef = db.collection('public_tracking').doc(orderCode);

    const txResult = await db.runTransaction(async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) {
        return { kind: 'not_found' as const };
      }

      const orderData = orderSnap.data() as Record<string, unknown>;
      const storedPhone = String(orderData.customer_phone ?? '');
      if (incomingPhone && storedPhone && !isMatchingOrderPhone(storedPhone, incomingPhone)) {
        return { kind: 'phone_mismatch' as const };
      }

      const currentStatus = String(orderData.status ?? '').toUpperCase();
      const paymentMethod = String(orderData.payment_method ?? '').toLowerCase();
      if (paymentMethod !== 'cod') {
        return {
          kind: 'invalid_state' as const,
          error: 'Pesanan ini bukan metode pembayaran COD.',
        };
      }

      const nowMs = Date.now();

      if (action === 'CONFIRM') {
        if (
          currentStatus === 'CONFIRMED_COD' ||
          currentStatus === 'DITERIMA' ||
          currentStatus === 'DIBUAT' ||
          currentStatus === 'SIAP_ANTAR' ||
          currentStatus === 'KURIR_JALAN' ||
          currentStatus === 'SELESAI'
        ) {
          return {
            kind: 'idempotent' as const,
            status: currentStatus,
          };
        }

        if (currentStatus !== 'PENDING_COD' && currentStatus !== 'MENUNGGU') {
          return {
            kind: 'invalid_state' as const,
            error: `Pesanan berstatus ${currentStatus} tidak dapat dikonfirmasi COD.`,
          };
        }

        const codExpiresAt =
          typeof orderData.codExpiresAt === 'number' ? orderData.codExpiresAt : null;
        if (codExpiresAt && nowMs > codExpiresAt) {
          return {
            kind: 'expired' as const,
            error: 'Batas waktu konfirmasi COD 15 menit sudah berakhir.',
          };
        }

        tx.update(orderRef, {
          status: 'CONFIRMED_COD',
          updated_at: FieldValue.serverTimestamp(),
          updatedAt: nowMs,
          stageTimestamp: nowMs,
          'stageTimestamps.CONFIRMED_COD': nowMs,
        });
        tx.set(
          publicRef,
          {
            order_code: orderCode,
            status: 'CONFIRMED_COD',
            updated_at: FieldValue.serverTimestamp(),
            updatedAt: nowMs,
            stageTimestamp: nowMs,
            'stageTimestamps.CONFIRMED_COD': nowMs,
          },
          { merge: true }
        );

        return {
          kind: 'confirmed' as const,
          customerName: String(orderData.customer_name ?? 'Pelanggan'),
          grandTotal: Number(orderData.grand_total ?? 0),
          itemCount: Number(orderData.item_count ?? 1),
          fulfillmentType:
            orderData.fulfillment_type === 'pickup'
              ? ('pickup' as const)
              : ('delivery' as const),
        };
      }

      // action === 'CANCEL'
      if (currentStatus === 'CANCELLED' || currentStatus === 'DIBATALKAN') {
        return { kind: 'idempotent' as const, status: 'CANCELLED' };
      }

      if (currentStatus !== 'PENDING_COD' && currentStatus !== 'CONFIRMED_COD' && currentStatus !== 'MENUNGGU') {
        return {
          kind: 'invalid_state' as const,
          error: `Pesanan berstatus ${currentStatus} tidak dapat dibatalkan lewat webhook COD.`,
        };
      }

      const itemsSummary = Array.isArray(orderData.items_summary)
        ? (orderData.items_summary as Array<{
            product_id?: string;
            variant_id?: ProductVariantId;
            quantity?: number;
          }>)
        : [];

      const restoreByProduct = new Map<string, Map<ProductVariantId, number>>();
      for (const item of itemsSummary) {
        const pid = typeof item.product_id === 'string' ? item.product_id.trim() : '';
        const qty = Math.max(0, Math.round(Number(item.quantity ?? 0)));
        if (!pid || qty <= 0) continue;
        const vid: ProductVariantId =
          item.variant_id === '250ml' || item.variant_id === '1liter'
            ? item.variant_id
            : 'cup';
        const vMap = restoreByProduct.get(pid) ?? new Map<ProductVariantId, number>();
        vMap.set(vid, (vMap.get(vid) ?? 0) + qty);
        restoreByProduct.set(pid, vMap);
      }

      const productEntries = Array.from(restoreByProduct.entries());
      const productSnaps = await Promise.all(
        productEntries.map(([pid]) => tx.get(db.collection('products').doc(pid)))
      );

      productEntries.forEach(([pid, vMap], idx) => {
        const pSnap = productSnaps[idx];
        if (!pSnap || !pSnap.exists) return;
        const pData = pSnap.data() as Partial<Product>;
        const currentVariants = Array.isArray(pData.variants)
          ? (pData.variants as ProductVariant[])
          : [];
        const restoredVariants = currentVariants.map((v) => {
          const addBack = vMap.get(v.id) ?? 0;
          if (addBack <= 0) return v;
          const nextStock = Math.max(0, Number(v.stock ?? 0)) + addBack;
          return {
            ...v,
            stock: nextStock,
            isAvailable: nextStock > 0,
          };
        });
        const totalAdded = Array.from(vMap.values()).reduce((s, n) => s + n, 0);
        const nextTotalStock =
          restoredVariants.length > 0
            ? restoredVariants.reduce((s, v) => s + v.stock, 0)
            : Math.max(0, Number(pData.stock ?? 0)) + totalAdded;

        tx.update(db.collection('products').doc(pid), {
          ...(restoredVariants.length > 0 ? { variants: restoredVariants } : {}),
          stock: nextTotalStock,
          is_available: nextTotalStock > 0,
          updated_at: FieldValue.serverTimestamp(),
        });
      });

      const voucherCode =
        typeof orderData.voucher_code === 'string' && orderData.voucher_code.trim()
          ? orderData.voucher_code.trim()
          : null;
      if (voucherCode) {
        tx.update(db.collection('vouchers').doc(voucherCode), {
          usedCount: FieldValue.increment(-1),
          updated_at: FieldValue.serverTimestamp(),
        });
      }

      const usedFreeDrink = orderData.used_free_drink === true;
      const buyerUid =
        typeof orderData.user_id === 'string' && orderData.user_id.trim()
          ? orderData.user_id.trim()
          : null;
      if (usedFreeDrink && buyerUid) {
        tx.update(db.collection('users').doc(buyerUid), {
          freeDrinksAvailable: FieldValue.increment(1),
        });
      }

      tx.update(orderRef, {
        status: 'CANCELLED',
        updated_at: FieldValue.serverTimestamp(),
        updatedAt: nowMs,
        stageTimestamp: nowMs,
        'stageTimestamps.CANCELLED': nowMs,
      });
      tx.set(
        publicRef,
        {
          order_code: orderCode,
          status: 'CANCELLED',
          updated_at: FieldValue.serverTimestamp(),
          updatedAt: nowMs,
          stageTimestamp: nowMs,
          'stageTimestamps.CANCELLED': nowMs,
        },
        { merge: true }
      );

      return { kind: 'cancelled' as const };
    });

    if (txResult.kind === 'not_found') {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan.' },
        { status: 404 }
      );
    }
    if (txResult.kind === 'phone_mismatch') {
      return NextResponse.json(
        { error: 'Nomor WhatsApp tidak cocok dengan pesanan.' },
        { status: 403 }
      );
    }
    if (txResult.kind === 'expired') {
      return NextResponse.json({ error: txResult.error }, { status: 410 });
    }
    if (txResult.kind === 'invalid_state') {
      return NextResponse.json({ error: txResult.error }, { status: 400 });
    }
    if (txResult.kind === 'idempotent') {
      return NextResponse.json(
        { ok: true, idempotent: true, orderCode, status: txResult.status },
        { status: 200 }
      );
    }

    if (txResult.kind === 'confirmed') {
      void logAuditEvent({
        category: 'ORDER',
        action: 'WA_COD_CONFIRMED',
        actor: incomingPhone || 'wa-bot',
        metadata: { orderCode, grandTotal: txResult.grandTotal },
      });
      try {
        await sendAdminPush({
          orderCode,
          grandTotal: txResult.grandTotal,
          customerName: txResult.customerName,
          paymentMethod: 'cod',
          itemCount: txResult.itemCount,
          fulfillmentType: txResult.fulfillmentType,
        });
      } catch (pushErr) {
        console.warn('WA COD confirmed admin push warning:', pushErr);
      }
      return NextResponse.json(
        { ok: true, orderCode, status: 'CONFIRMED_COD' },
        { status: 200 }
      );
    }

    void logAuditEvent({
      category: 'ORDER',
      action: 'WA_COD_CANCELLED',
      actor: incomingPhone || 'wa-bot',
      metadata: { orderCode },
    });
    return NextResponse.json(
      { ok: true, orderCode, status: 'CANCELLED' },
      { status: 200 }
    );
  } catch (error) {
    console.error('POST /api/webhooks/wa-cod error:', error);
    return NextResponse.json(
      { error: 'Gagal memproses webhook konfirmasi COD.' },
      { status: 500 }
    );
  }
}
