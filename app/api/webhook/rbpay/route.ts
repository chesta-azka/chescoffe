import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import {
  getRbpayApiSecret,
  isPaidWebhookStatus,
  verifyRbpayWebhookSignature,
} from '@/lib/rbpay';
import {
  aggregateProductQuantities,
  evaluateWebhookLatePayment,
  getEffectiveStock,
} from '@/lib/order-hardening';
import { DEFAULT_PRODUCTS } from '@/lib/seed-data';
import { sendAdminPush } from '@/lib/sendAdminPush';
import { logAuditEvent } from '@/lib/auditLog';
import type { Product } from '@/types';

export const runtime = 'nodejs';

const ORDER_CODE_PATTERN = /^(CHES|CHS)-[A-Z0-9]{4,10}$/;
const DEFAULT_PRODUCTS_MAP = new Map<string, Product>(
  DEFAULT_PRODUCTS.map((p) => [p.id, p])
);

function extractStringField(
  obj: Record<string, unknown>,
  keys: string[]
): string | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  const webhookSecret = getRbpayApiSecret();
  if (!webhookSecret) {
    return NextResponse.json(
      { error: 'RBPay API Secret belum dikonfigurasi di server.' },
      { status: 503 }
    );
  }

  const rawBody = await req.text();
  if (!rawBody) {
    return NextResponse.json(
      { error: 'Payload webhook kosong.' },
      { status: 400 }
    );
  }

  const signature =
    req.headers.get('x-rbpay-signature') ||
    req.headers.get('x-callback-signature') ||
    req.headers.get('x-signature');

  const isValidSignature = verifyRbpayWebhookSignature(
    rawBody,
    signature,
    webhookSecret
  );

  if (!isValidSignature) {
    return NextResponse.json(
      { error: 'Signature webhook RBPay tidak valid.' },
      { status: 401 }
    );
  }

  let parsed: Record<string, unknown>;
  try {
    const json: unknown = JSON.parse(rawBody);
    if (typeof json !== 'object' || json === null || Array.isArray(json)) {
      throw new Error('Not an object');
    }
    parsed = json as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: 'Format JSON webhook tidak valid.' },
      { status: 400 }
    );
  }

  const nestedData =
    typeof parsed.data === 'object' &&
    parsed.data !== null &&
    !Array.isArray(parsed.data)
      ? (parsed.data as Record<string, unknown>)
      : parsed;

  const orderCode =
    extractStringField(nestedData, [
      'order_code',
      'order_id',
      'merchant_ref',
      'reference_id',
    ]) ||
    extractStringField(parsed, [
      'order_code',
      'order_id',
      'merchant_ref',
      'reference_id',
    ]);

  if (!orderCode || !ORDER_CODE_PATTERN.test(orderCode)) {
    return NextResponse.json(
      { error: 'Kode pesanan pada payload webhook tidak valid.' },
      { status: 400 }
    );
  }

  const paymentStatus =
    extractStringField(nestedData, [
      'status',
      'payment_status',
      'transaction_status',
    ]) ||
    extractStringField(parsed, [
      'status',
      'payment_status',
      'transaction_status',
    ]);

  const gatewayReference =
    extractStringField(nestedData, [
      'ref_id',
      'reference',
      'transaction_id',
      'id',
    ]) ||
    extractStringField(parsed, ['ref_id', 'reference', 'transaction_id', 'id']);

  if (!isPaidWebhookStatus(paymentStatus)) {
    void logAuditEvent({
      category: 'ORDER',
      action: 'QRIS_WEBHOOK_NON_PAID',
      actor: 'rbpay_webhook',
      metadata: {
        orderCode,
        paymentStatus: paymentStatus ?? 'UNKNOWN',
        gatewayReference,
      },
    });
    return NextResponse.json(
      {
        received: true,
        order_code: orderCode,
        updated: false,
        status: paymentStatus ?? 'UNKNOWN',
      },
      { status: 200 }
    );
  }

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  try {
    const db = adminDb;
    const orderRef = db.collection('orders').doc(orderCode);
    const publicTrackingRef = db.collection('public_tracking').doc(orderCode);

    const txResult = await db.runTransaction(async (tx) => {
      const snapshot = await tx.get(orderRef);

      if (!snapshot.exists) {
        return { kind: 'not_found' as const };
      }

      const currentData = snapshot.data() as Record<string, unknown> | undefined;
      const currentStatus =
        typeof currentData?.status === 'string' ? currentData.status : '';
      const stockLockedUntilMs =
        typeof currentData?.stockLockedUntil === 'number'
          ? currentData.stockLockedUntil
          : null;

      // Read order items' current product docs before deciding late-payment status
      const rawItems = Array.isArray(currentData?.items_summary)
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

      const qtyByVariantKey = new Map<string, { productId: string; variantId: string | null; qty: number }>();
      for (const item of rawItems) {
        if (!item || typeof item.product_id !== 'string') continue;
        const vid = typeof item.variant_id === 'string' ? item.variant_id : null;
        const key = `${item.product_id}::${vid ?? '*'}`;
        const existingEntry = qtyByVariantKey.get(key);
        const qty = Math.max(1, Math.floor(Number(item.quantity ?? 1)));
        qtyByVariantKey.set(key, {
          productId: item.product_id,
          variantId: vid,
          qty: (existingEntry?.qty ?? 0) + qty,
        });
      }

      const productIds = Array.from(qtyByProduct.keys());
      const productSnaps = await Promise.all(
        productIds.map((pid) => tx.get(db.collection('products').doc(pid)))
      );
      const productById = new Map<string, Record<string, unknown>>();
      productIds.forEach((pid, idx) => {
        const snap = productSnaps[idx];
        const fallback = DEFAULT_PRODUCTS_MAP.get(pid);
        const prodData = snap && snap.exists ? snap.data() : fallback;
        if (prodData) {
          productById.set(pid, prodData as Record<string, unknown>);
        }
      });

      let allItemsInStock = true;
      for (const reqEntry of qtyByVariantKey.values()) {
        const prodData = productById.get(reqEntry.productId);
        if (!prodData || prodData.is_available === false) {
          allItemsInStock = false;
          break;
        }
        const rawVariants = Array.isArray(prodData.variants)
          ? (prodData.variants as Array<{ id?: string; stock?: number; isAvailable?: boolean }>)
          : null;
        if (reqEntry.variantId && rawVariants && rawVariants.length > 0) {
          const matchedVariant = rawVariants.find((v) => v.id === reqEntry.variantId);
          if (
            !matchedVariant ||
            matchedVariant.isAvailable === false ||
            Number(matchedVariant.stock ?? 0) < reqEntry.qty
          ) {
            allItemsInStock = false;
            break;
          }
        } else if (getEffectiveStock(prodData) < reqEntry.qty) {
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

      // Atomic idempotent check: never regress or double-process already paid/completed orders
      if (!evaluation.shouldUpdate) {
        return {
          kind: 'already_processed' as const,
          status: currentStatus,
        };
      }

      tx.update(orderRef, {
        status: evaluation.nextStatus,
        paid_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
        ...(evaluation.needsAdminReview ? { late_payment: true } : {}),
        ...(gatewayReference ? { payment_reference: gatewayReference } : {}),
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

      return {
        kind: 'updated' as const,
        status: evaluation.nextStatus,
        grandTotal: Number(currentData?.grand_total ?? 0),
        customerName:
          typeof currentData?.customer_name === 'string'
            ? currentData.customer_name
            : '',
        itemCount: Number(currentData?.item_count ?? 1),
        fulfillmentType:
          currentData?.fulfillment_type === 'pickup'
            ? ('pickup' as const)
            : ('delivery' as const),
      };
    });

    if (txResult.kind === 'not_found') {
      return NextResponse.json(
        { error: `Pesanan ${orderCode} tidak ditemukan.` },
        { status: 404 }
      );
    }

    if (txResult.kind === 'already_processed') {
      return NextResponse.json(
        {
          received: true,
          order_code: orderCode,
          updated: false,
          status: txResult.status,
        },
        { status: 200 }
      );
    }

    // Fire-and-forget FCM lock-screen push to admin devices (never fails webhook response)
    try {
      await sendAdminPush({
        orderCode,
        grandTotal: txResult.grandTotal,
        customerName: txResult.customerName,
        paymentMethod: 'qris',
        itemCount: txResult.itemCount,
        fulfillmentType: txResult.fulfillmentType,
      });
    } catch (pushErr) {
      console.warn('RBPay webhook admin push warning:', pushErr);
    }

    return NextResponse.json(
      {
        received: true,
        order_code: orderCode,
        updated: true,
        status: txResult.status,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('RBPay webhook Firestore update failed:', error);
    return NextResponse.json(
      { error: 'Gagal memperbarui status pesanan di database.' },
      { status: 500 }
    );
  }
}
