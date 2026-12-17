import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { fetchRbpayTransactionStatus } from '@/lib/rbpay';
import { isValidOrderCodeFormat } from '@/lib/tracking';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';
import {
  aggregateProductQuantities,
  evaluateWebhookLatePayment,
  getEffectiveStock,
} from '@/lib/order-hardening';
import { DEFAULT_PRODUCTS } from '@/lib/seed-data';
import type { Product } from '@/types';

export const runtime = 'nodejs';

const DEFAULT_PRODUCTS_MAP = new Map<string, Product>(
  DEFAULT_PRODUCTS.map((p) => [p.id, p])
);

const ALREADY_PAID_ORDER_STATUSES = new Set([
  'DITERIMA',
  'PESANAN_MASUK',
  'DIBUAT',
  'SIAP_DIAMBIL',
  'LAGI_DIPACK',
  'SEDANG_DIRACIK',
  'DITERIMA_KURIR',
  'KURIR_JALAN',
  'DIANTAR_KURIR',
  'SELESAI',
  'PERLU_CEK_ADMIN',
  'STOK_HABIS_REFUND',
]);

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit({
    key: `checkout-status:${clientIp}`,
    limit: 30,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Terlalu banyak permintaan cek status. Coba lagi dalam ${rl.retryAfterSeconds} detik.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rl.retryAfterSeconds) },
      }
    );
  }

  const orderCode = (req.nextUrl.searchParams.get('order_code') ?? '')
    .trim()
    .toUpperCase();
  const clientFallbackRef = (req.nextUrl.searchParams.get('ref') ?? '').trim();

  if (!isValidOrderCodeFormat(orderCode)) {
    return NextResponse.json(
      { error: 'Format kode pesanan tidak valid.' },
      { status: 400 }
    );
  }

  let firestoreOrderExists = false;
  let firestoreOrderStatus: string | null = null;
  let firestorePaymentMethod: string | null = null;
  let authoritativeRef: string | null = null;

  if (adminDb) {
    try {
      const snap = await adminDb.collection('orders').doc(orderCode).get();
      if (snap.exists) {
        firestoreOrderExists = true;
        const data = snap.data() as Record<string, unknown>;
        if (typeof data.status === 'string') {
          firestoreOrderStatus = data.status;
        }
        if (typeof data.payment_method === 'string') {
          firestorePaymentMethod = data.payment_method;
        }
        if (
          typeof data.payment_reference === 'string' &&
          data.payment_reference.trim().length > 0
        ) {
          authoritativeRef = data.payment_reference.trim();
        }
      }
    } catch {
      return NextResponse.json(
        { error: 'Gagal memeriksa status pesanan saat ini. Coba lagi sebentar.' },
        { status: 503 }
      );
    }
  }

  if (
    firestoreOrderStatus &&
    ALREADY_PAID_ORDER_STATUSES.has(firestoreOrderStatus)
  ) {
    return NextResponse.json({
      order_code: orderCode,
      paid:
        firestoreOrderStatus !== 'PERLU_CEK_ADMIN' &&
        firestoreOrderStatus !== 'STOK_HABIS_REFUND',
      payment_status: 'PAID',
      order_status: firestoreOrderStatus,
    });
  }

  if (firestoreOrderExists && firestorePaymentMethod === 'cod') {
    return NextResponse.json({
      order_code: orderCode,
      paid: false,
      payment_status: 'COD',
      order_status: firestoreOrderStatus ?? 'MENUNGGU',
    });
  }

  // SECURITY: When Firestore is active, ONLY trust the server-stored payment_reference
  // bound to this exact orderCode. Never allow a client-supplied ?ref= query parameter
  // to mark an arbitrary Firestore order as paid.
  const refToCheck = adminDb
    ? firestoreOrderExists
      ? authoritativeRef
      : null
    : clientFallbackRef || null;

  if (!refToCheck) {
    return NextResponse.json({
      order_code: orderCode,
      paid: false,
      payment_status: 'PENDING',
      order_status: firestoreOrderStatus ?? 'MENUNGGU',
    });
  }

  try {
    const rbpayStatus = await fetchRbpayTransactionStatus(refToCheck);

    let resolvedOrderStatus = firestoreOrderStatus ?? 'MENUNGGU';

    if (rbpayStatus.paid && adminDb && firestoreOrderExists) {
      const db = adminDb;
      try {
        const txResult = await db.runTransaction(async (tx) => {
          const orderRef = db.collection('orders').doc(orderCode);
          const publicTrackingRef = db
            .collection('public_tracking')
            .doc(orderCode);
          const snap = await tx.get(orderRef);
          if (!snap.exists) {
            return { nextStatus: resolvedOrderStatus };
          }
          const currentData = snap.data() as Record<string, unknown>;
          const currentStatus =
            typeof currentData.status === 'string' ? currentData.status : '';
          const stockLockedUntilMs =
            typeof currentData.stockLockedUntil === 'number'
              ? currentData.stockLockedUntil
              : null;

          // Verify current variant/product stock in case payment arrived after 15m lock
          const rawItems = Array.isArray(currentData.items_summary)
            ? (currentData.items_summary as Array<{
                product_id?: string;
                variant_id?: string;
                quantity?: number;
              }>)
            : [];

          const qtyByProduct = aggregateProductQuantities(
            rawItems
              .filter(
                (i): i is { product_id: string; quantity: number } =>
                  typeof i?.product_id === 'string'
              )
              .map((i) => ({
                product_id: i.product_id,
                quantity: Number(i.quantity ?? 1),
              }))
          );

          const productIds = Array.from(qtyByProduct.keys());
          const productSnaps = await Promise.all(
            productIds.map((pid) => tx.get(db.collection('products').doc(pid)))
          );
          const productById = new Map<string, Record<string, unknown>>();
          productIds.forEach((pid, idx) => {
            const pSnap = productSnaps[idx];
            const fallback = DEFAULT_PRODUCTS_MAP.get(pid);
            const pData = pSnap && pSnap.exists ? pSnap.data() : fallback;
            if (pData) productById.set(pid, pData as Record<string, unknown>);
          });

          let allItemsInStock = true;
          for (const item of rawItems) {
            if (!item || typeof item.product_id !== 'string') continue;
            const prodData = productById.get(item.product_id);
            const qty = Math.max(1, Math.floor(Number(item.quantity ?? 1)));
            if (!prodData || prodData.is_available === false) {
              allItemsInStock = false;
              break;
            }
            const rawVariants = Array.isArray(prodData.variants)
              ? (prodData.variants as Array<{
                  id?: string;
                  stock?: number;
                  isAvailable?: boolean;
                }>)
              : null;
            if (item.variant_id && rawVariants && rawVariants.length > 0) {
              const matched = rawVariants.find((v) => v.id === item.variant_id);
              if (
                !matched ||
                matched.isAvailable === false ||
                Number(matched.stock ?? 0) < qty
              ) {
                allItemsInStock = false;
                break;
              }
            } else if (getEffectiveStock(prodData) < qty) {
              allItemsInStock = false;
              break;
            }
          }

          const evaluation = evaluateWebhookLatePayment({
            currentStatus,
            stockLockedUntilMs,
            nowMs: Date.now(),
            allItemsInStock,
          });

          if (!evaluation.shouldUpdate) {
            return { nextStatus: currentStatus || resolvedOrderStatus };
          }

          tx.update(orderRef, {
            status: evaluation.nextStatus,
            paid_at: FieldValue.serverTimestamp(),
            updated_at: FieldValue.serverTimestamp(),
            ...(evaluation.needsAdminReview ? { late_payment: true } : {}),
          });

          tx.set(
            publicTrackingRef,
            {
              order_code: orderCode,
              status: evaluation.nextStatus,
              updated_at: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );

          return { nextStatus: evaluation.nextStatus };
        });

        resolvedOrderStatus = txResult.nextStatus;
      } catch (txErr) {
        console.warn('Atomic checkout status sync warning:', txErr);
      }
    }

    return NextResponse.json({
      order_code: orderCode,
      reference: rbpayStatus.reference,
      mode: rbpayStatus.mode,
      paid: rbpayStatus.paid,
      payment_status: rbpayStatus.paid ? 'PAID' : rbpayStatus.raw_status,
      order_status: rbpayStatus.paid
        ? resolvedOrderStatus === 'MENUNGGU'
          ? 'DITERIMA'
          : resolvedOrderStatus
        : (firestoreOrderStatus ?? 'MENUNGGU'),
    });
  } catch (error) {
    console.warn(
      'RBPay status check failed:',
      error instanceof Error ? error.message : String(error)
    );
    return NextResponse.json({
      order_code: orderCode,
      paid: false,
      payment_status: 'PENDING',
      order_status: firestoreOrderStatus ?? 'MENUNGGU',
    });
  }
}
