import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { computeNextLoyaltyAfterCompletedOrder } from '@/lib/courier-utils';
import {
  aggregateProductQuantities,
  evaluateWebhookLatePayment,
  getEffectiveStock,
} from '@/lib/order-hardening';
import { resolveConfirmedQrisStatus } from '@/lib/qris-payment-state';
import { DEFAULT_PRODUCTS } from '@/lib/seed-data';
import { sendAdminPush } from '@/lib/sendAdminPush';
import { logAuditEvent } from '@/lib/auditLog';
import {
  buildOrderTrackingUrl,
  sendWhatsAppOrderWebhook,
} from '@/lib/whatsappWebhook';
import type { Product, StampHistoryEntry } from '@/types';

const DEFAULT_PRODUCTS_MAP = new Map<string, Product>(
  DEFAULT_PRODUCTS.map((p) => [p.id, p])
);

export type ConfirmQrisPaymentResult =
  | {
      kind: 'not_found';
    }
  | {
      kind: 'already_processed';
      orderCode: string;
      status: string;
      paymentStatus: string;
      stampAwarded: boolean;
    }
  | {
      kind: 'updated';
      orderCode: string;
      status: 'MENUNGGU' | 'PERLU_CEK_ADMIN' | 'STOK_HABIS_REFUND';
      paymentStatus: 'PAID';
      stampAwarded: boolean;
      grandTotal: number;
      customerName: string;
      customerPhone: string;
      itemCount: number;
      fulfillmentType: 'pickup' | 'delivery';
    };

/**
 * Atomically marks a QRIS order as PAID (`BELUM_BAYAR` -> `MENUNGGU` or late review),
 * syncs `public_tracking/{orderCode}`, awards +1 Loyalty Stamp idempotently if logged in,
 * logs `QRIS_LUNAS` to `audit_logs`, and pushes an FCM alert to admin devices.
 */
export async function confirmQrisOrderPayment(params: {
  orderCode: string;
  gatewayReference?: string | null;
  actor: string;
}): Promise<ConfirmQrisPaymentResult> {
  if (!adminDb) {
    throw new Error('Sambungan database Firebase sedang diputuskan.');
  }

  const db = adminDb;
  const orderCode = params.orderCode.trim().toUpperCase();
  let orderRef = db.collection('orders').doc(orderCode);
  const directCheck = await orderRef.get();
  if (!directCheck.exists) {
    const fallbackSnap = await db
      .collection('orders')
      .where('order_code', '==', orderCode)
      .limit(1)
      .get();
    if (fallbackSnap.empty) {
      return { kind: 'not_found' };
    }
    orderRef = fallbackSnap.docs[0].ref;
  }

  const publicTrackingRef = db.collection('public_tracking').doc(orderCode);
  const nowMs = Date.now();

  const txResult = await db.runTransaction(async (tx) => {
    const snapshot = await tx.get(orderRef);
    if (!snapshot.exists) {
      return { kind: 'not_found' as const };
    }

    const currentData = (snapshot.data() ?? {}) as Record<string, unknown>;
    const currentStatus =
      typeof currentData.status === 'string' ? currentData.status : '';
    const currentPayStatus =
      typeof currentData.payment_status === 'string'
        ? currentData.payment_status
        : typeof currentData.paymentStatus === 'string'
          ? currentData.paymentStatus
          : '';
    const stockLockedUntilMs =
      typeof currentData.stockLockedUntil === 'number'
        ? currentData.stockLockedUntil
        : null;

    const alreadyPaid =
      currentPayStatus.toUpperCase() === 'PAID' &&
      currentStatus !== 'BELUM_BAYAR' &&
      currentStatus !== 'MENUNGGU_PEMBAYARAN' &&
      currentStatus !== 'pending_payment';

    const buyerUid =
      typeof currentData.user_id === 'string' && currentData.user_id.trim()
        ? currentData.user_id.trim()
        : typeof currentData.customer_uid === 'string' &&
            currentData.customer_uid !== 'guest'
          ? currentData.customer_uid.trim()
          : null;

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
    const userRef = buyerUid ? db.collection('users').doc(buyerUid) : null;

    // All tx.get reads happen strictly before any writes
    const [userSnap, ...productSnaps] = await Promise.all([
      userRef ? tx.get(userRef) : Promise.resolve(null),
      ...productIds.map((pid) => tx.get(db.collection('products').doc(pid))),
    ]);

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
    const qtyByVariantKey = new Map<
      string,
      { productId: string; variantId: string | null; qty: number }
    >();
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

    for (const reqEntry of qtyByVariantKey.values()) {
      const prodData = productById.get(reqEntry.productId);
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
      if (reqEntry.variantId && rawVariants && rawVariants.length > 0) {
        const matchedVariant = rawVariants.find(
          (v) => v.id === reqEntry.variantId
        );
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
      nowMs,
      allItemsInStock,
    });

    if (alreadyPaid || !evaluation.shouldUpdate) {
      return {
        kind: 'already_processed' as const,
        orderCode,
        status: currentStatus,
        paymentStatus: alreadyPaid ? 'PAID' : currentPayStatus || 'PAID',
        stampAwarded: Boolean(
          currentData.loyalty_stamp_awarded ?? currentData.stampAwarded
        ),
      };
    }

    const nextStatus = resolveConfirmedQrisStatus(evaluation);

    const alreadyAwarded =
      currentData.loyalty_stamp_awarded === true ||
      currentData.stampAwarded === true;

    let stampAwardedNow = false;
    if (
      userRef &&
      userSnap &&
      userSnap.exists &&
      !alreadyAwarded &&
      nextStatus !== 'STOK_HABIS_REFUND'
    ) {
      const userData = userSnap.data() as {
        stamps?: number;
        freeDrinksAvailable?: number;
        stamp_history?: StampHistoryEntry[];
      };
      const nextLoyalty = computeNextLoyaltyAfterCompletedOrder(
        Number(userData.stamps ?? 0),
        Number(userData.freeDrinksAvailable ?? 0)
      );
      const stampEntry: StampHistoryEntry = {
        id: `ord_${orderCode}_${nowMs}`,
        delta: 1,
        reason: `+1 Stempel · Order #${orderCode}`,
        orderCode,
        actor: 'system',
        createdAt: new Date(nowMs).toISOString(),
      };
      const existingHistory = Array.isArray(userData.stamp_history)
        ? userData.stamp_history
        : [];
      const nextHistory = [stampEntry, ...existingHistory].slice(0, 50);

      tx.update(userRef, {
        stamps: nextLoyalty.nextStamps,
        freeDrinksAvailable: nextLoyalty.nextFreeDrinksAvailable,
        stamp_history: nextHistory,
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.set(userRef.collection('stamp_history').doc(stampEntry.id), {
        ...stampEntry,
        createdAtServer: FieldValue.serverTimestamp(),
      });
      stampAwardedNow = true;
    }

    tx.update(orderRef, {
      status: nextStatus,
      payment_status: 'PAID',
      paymentStatus: 'PAID',
      paid_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
      updatedAt: nowMs,
      stageTimestamp: nowMs,
      [`stageTimestamps.${nextStatus}`]: nowMs,
      ...(evaluation.needsAdminReview ? { late_payment: true } : {}),
      ...(params.gatewayReference
        ? { payment_reference: params.gatewayReference }
        : {}),
      ...(stampAwardedNow
        ? { loyalty_stamp_awarded: true, stampAwarded: true }
        : {}),
    });

    tx.set(
      publicTrackingRef,
      {
        order_code: orderCode,
        status: nextStatus,
        payment_status: 'PAID',
        qris_image_url: FieldValue.delete(),
        qris_string: FieldValue.delete(),
        updated_at: FieldValue.serverTimestamp(),
        updatedAt: nowMs,
        stageTimestamp: nowMs,
        [`stageTimestamps.${nextStatus}`]: nowMs,
      },
      { merge: true }
    );

    return {
      kind: 'updated' as const,
      orderCode,
      status: nextStatus,
      paymentStatus: 'PAID' as const,
      stampAwarded: stampAwardedNow || alreadyAwarded,
      grandTotal: Number(currentData.grand_total ?? 0),
      customerName:
        typeof currentData.customer_name === 'string'
          ? currentData.customer_name
          : 'Pelanggan',
      customerPhone:
        typeof currentData.customer_phone === 'string'
          ? currentData.customer_phone
          : '',
      itemCount: Number(currentData.item_count ?? 1),
      fulfillmentType:
        currentData.fulfillment_type === 'pickup'
          ? ('pickup' as const)
          : ('delivery' as const),
    };
  });

  if (txResult.kind !== 'updated') {
    return txResult;
  }

  void logAuditEvent({
    category: 'ORDER',
    action: 'QRIS_LUNAS',
    actor: params.actor,
    metadata: {
      orderCode: txResult.orderCode,
      nextStatus: txResult.status,
      stampAwarded: txResult.stampAwarded,
      gatewayReference: params.gatewayReference ?? null,
    },
  });

  try {
    await sendAdminPush({
      orderCode: txResult.orderCode,
      grandTotal: txResult.grandTotal,
      customerName: txResult.customerName,
      paymentMethod: 'qris',
      itemCount: txResult.itemCount,
      fulfillmentType: txResult.fulfillmentType,
    });
  } catch (pushErr) {
    console.warn('QRIS confirmation admin push warning:', pushErr);
  }

  if (txResult.status !== 'STOK_HABIS_REFUND') {
    void sendWhatsAppOrderWebhook({
      event: 'PAID',
      orderCode: txResult.orderCode,
      customerName: txResult.customerName,
      customerPhone: txResult.customerPhone,
      trackingUrl: buildOrderTrackingUrl(txResult.orderCode),
      totalAmount: txResult.grandTotal,
    });
  }

  return txResult;
}
