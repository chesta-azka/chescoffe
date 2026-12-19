import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { computeNextLoyaltyAfterCompletedOrder } from '@/lib/courier-utils';
import { logAuditEvent } from '@/lib/auditLog';
import {
  isSafeDeliveryProofPhoto,
  ORDER_CODE_PATTERN,
  validateAdminStatusTransition,
} from '@/lib/order-status-transition';
import {
  buildOrderTrackingUrl,
  sendWhatsAppOrderWebhook,
} from '@/lib/whatsappWebhook';
import type { OrderStatus, StampHistoryEntry } from '@/types';

export interface AtomicStatusUpdateInput {
  orderCode: string;
  nextStatus: OrderStatus;
  deliveryProofPhoto?: unknown;
  adminEmail: string;
}

export type AtomicStatusUpdateResult =
  | {
      ok: true;
      orderCode: string;
      status: OrderStatus;
      stageTimestamp: number;
      stampAwarded: boolean;
      updatedBy: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

/**
 * Atomically updates BOTH `orders/{orderCode}` and `public_tracking/{orderCode}`
 * in a single Firestore WriteBatch (`batch.commit()`), writing `updatedAt` and
 * `stageTimestamp` so buyer `/track/[orderCode]` transitions instantaneously.
 *
 * When transitioning to `SELESAI`, also awards the buyer loyalty stamp atomically
 * via an idempotent Firestore transaction (`loyalty_stamp_awarded !== true`).
 */
export async function updateAdminOrderStatusAtomically(
  input: AtomicStatusUpdateInput
): Promise<AtomicStatusUpdateResult> {
  if (!adminDb) {
    return {
      ok: false,
      status: 503,
      error: 'Sambungan database Firebase sedang diputuskan.',
    };
  }

  const orderCode = input.orderCode.trim().toUpperCase();
  if (!orderCode || !ORDER_CODE_PATTERN.test(orderCode)) {
    return {
      ok: false,
      status: 400,
      error: 'Format kode pesanan tidak valid.',
    };
  }

  const db = adminDb;
  let orderRef = db.collection('orders').doc(orderCode);
  const publicRef = db.collection('public_tracking').doc(orderCode);

  let existingSnap = await orderRef.get();
  if (!existingSnap.exists) {
    const fallbackSnap = await db
      .collection('orders')
      .where('order_code', '==', orderCode)
      .limit(1)
      .get();
    if (!fallbackSnap.empty) {
      existingSnap = fallbackSnap.docs[0];
      orderRef = existingSnap.ref;
    }
  }

  if (!existingSnap.exists) {
    return {
      ok: false,
      status: 404,
      error: 'Pesanan tidak ditemukan.',
    };
  }

  const existing = existingSnap.data() as Record<string, unknown>;
  const currentStatus = String(existing.status ?? 'MENUNGGU');
  const validation = validateAdminStatusTransition(
    currentStatus,
    input.nextStatus
  );
  if (!validation.valid) {
    return {
      ok: false,
      status: 400,
      error: validation.reason || 'Transisi status pesanan tidak diizinkan.',
    };
  }

  const safeProofPhoto = isSafeDeliveryProofPhoto(input.deliveryProofPhoto)
    ? input.deliveryProofPhoto.trim()
    : null;

  const nowMs = Date.now();
  const orderUpdate: Record<string, unknown> = {
    status: input.nextStatus,
    updated_at: FieldValue.serverTimestamp(),
    updatedAt: nowMs,
    stageTimestamp: nowMs,
    [`stageTimestamps.${input.nextStatus}`]: nowMs,
  };

  const publicUpdate: Record<string, unknown> = {
    order_code: orderCode,
    status: input.nextStatus,
    updated_at: FieldValue.serverTimestamp(),
    updatedAt: nowMs,
    stageTimestamp: nowMs,
    [`stageTimestamps.${input.nextStatus}`]: nowMs,
  };

  if (safeProofPhoto) {
    orderUpdate.deliveryProofPhoto = safeProofPhoto;
    publicUpdate.deliveryProofPhoto = safeProofPhoto;
  }

  if (input.nextStatus === 'SELESAI') {
    orderUpdate.completedAt = FieldValue.serverTimestamp();
    orderUpdate.completed_at_ms = nowMs;
    publicUpdate.completedAt = FieldValue.serverTimestamp();
    publicUpdate.completed_at_ms = nowMs;
  }

  // Atomic batch commit: orders + public_tracking update together
  const batch = db.batch();
  batch.update(orderRef, orderUpdate);
  batch.set(publicRef, publicUpdate, { merge: true });
  await batch.commit();

  // Award buyer loyalty stamp idempotently when transitioning to SELESAI
  let stampAwarded = false;
  if (input.nextStatus === 'SELESAI') {
    const buyerUid =
      typeof existing.user_id === 'string' && existing.user_id.trim()
        ? existing.user_id.trim()
        : typeof existing.customer_uid === 'string' &&
            existing.customer_uid !== 'guest'
          ? existing.customer_uid.trim()
          : null;

    const alreadyAwarded =
      existing.loyalty_stamp_awarded === true || existing.stampAwarded === true;

    if (buyerUid && !alreadyAwarded) {
      try {
        stampAwarded = await db.runTransaction(async (tx) => {
          // Execute all tx.get calls strictly before tx.update/tx.set
          const [freshOrder, userSnap] = await Promise.all([
            tx.get(orderRef),
            tx.get(db.collection('users').doc(buyerUid)),
          ]);
          const freshData = freshOrder.data();
          if (
            !freshOrder.exists ||
            freshData?.loyalty_stamp_awarded === true ||
            freshData?.stampAwarded === true ||
            !userSnap.exists
          ) {
            return false;
          }

          const userRef = db.collection('users').doc(buyerUid);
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
          tx.update(orderRef, {
            loyalty_stamp_awarded: true,
            stampAwarded: true,
          });
          return true;
        });
      } catch (stampErr) {
        console.warn('Non-blocking loyalty stamp award warning:', stampErr);
      }
    }
  }

  void logAuditEvent({
    category: 'ORDER',
    action: 'ORDER_STATUS_UPDATED',
    actor: input.adminEmail,
    metadata: {
      orderCode,
      fromStatus: currentStatus,
      toStatus: input.nextStatus,
      stampAwarded,
    },
  });

  if (input.nextStatus === 'KURIR_JALAN' || input.nextStatus === 'SELESAI') {
    void sendWhatsAppOrderWebhook({
      event: input.nextStatus,
      orderCode,
      customerName:
        typeof existing.customer_name === 'string' && existing.customer_name.trim()
          ? existing.customer_name.trim()
          : 'Pelanggan',
      customerPhone:
        typeof existing.customer_phone === 'string'
          ? existing.customer_phone
          : '',
      trackingUrl: buildOrderTrackingUrl(orderCode),
      totalAmount: Number(existing.grand_total ?? 0),
    });
  }

  return {
    ok: true,
    orderCode,
    status: input.nextStatus,
    stageTimestamp: nowMs,
    stampAwarded,
    updatedBy: input.adminEmail,
  };
}
