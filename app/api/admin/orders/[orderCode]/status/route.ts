import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/auth/verifyAdmin';
import { computeNextLoyaltyAfterCompletedOrder } from '@/lib/courier-utils';
import type { OrderStatus } from '@/types';

export const runtime = 'nodejs';

const ORDER_CODE_PATTERN = /^(CHES|CHS)-[A-Z0-9]{4,10}$/;

const ALLOWED_ADMIN_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'MENUNGGU',
  'DITERIMA',
  'DIBUAT',
  'DITERIMA_KURIR',
  'KURIR_JALAN',
  'SELESAI',
  'DIBATALKAN',
  'MENUNGGU_PEMBAYARAN',
  'PESANAN_MASUK',
  'LAGI_DIPACK',
  'SEDANG_DIRACIK',
  'DIANTAR_KURIR',
]);

function isSafeDeliveryProofPhoto(candidate: unknown): candidate is string {
  if (typeof candidate !== 'string') return false;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.length > 350000) return false;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ orderCode: string }> }
) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  const { orderCode } = await context.params;
  if (!orderCode || !ORDER_CODE_PATTERN.test(orderCode)) {
    return NextResponse.json(
      { error: 'Format kode pesanan tidak valid.' },
      { status: 400 }
    );
  }

  let body: { status?: unknown; deliveryProofPhoto?: unknown };
  try {
    body = (await req.json()) as {
      status?: unknown;
      deliveryProofPhoto?: unknown;
    };
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400 }
    );
  }

  const nextStatus =
    typeof body.status === 'string' ? (body.status as OrderStatus) : null;
  if (!nextStatus || !ALLOWED_ADMIN_STATUSES.has(nextStatus)) {
    return NextResponse.json(
      { error: 'Status pesanan tidak dikenali.' },
      { status: 400 }
    );
  }

  const safeProofPhoto = isSafeDeliveryProofPhoto(body.deliveryProofPhoto)
    ? body.deliveryProofPhoto.trim()
    : null;

  try {
    const ref = adminDb.collection('orders').doc(orderCode);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan.' },
        { status: 404 }
      );
    }

    const existing = snap.data() as Record<string, unknown>;
    const orderUpdate: Record<string, unknown> = {
      status: nextStatus,
      updated_at: FieldValue.serverTimestamp(),
    };
    const publicUpdate: Record<string, unknown> = {
      order_code: orderCode,
      status: nextStatus,
      updated_at: FieldValue.serverTimestamp(),
    };

    if (safeProofPhoto) {
      orderUpdate.deliveryProofPhoto = safeProofPhoto;
      publicUpdate.deliveryProofPhoto = safeProofPhoto;
    }

    let stampAwarded = false;
    if (nextStatus === 'SELESAI') {
      orderUpdate.completedAt = FieldValue.serverTimestamp();
      publicUpdate.completedAt = FieldValue.serverTimestamp();

      const buyerUid =
        typeof existing.user_id === 'string' && existing.user_id.trim()
          ? existing.user_id.trim()
          : typeof existing.customer_uid === 'string' &&
              existing.customer_uid !== 'guest'
            ? existing.customer_uid.trim()
            : null;

      if (buyerUid && !existing.loyalty_stamp_awarded) {
        try {
          const userRef = adminDb.collection('users').doc(buyerUid);
          await adminDb.runTransaction(async (tx) => {
            const userSnap = await tx.get(userRef);
            if (!userSnap.exists) return;
            const userData = userSnap.data() as {
              stamps?: number;
              freeDrinksAvailable?: number;
            };
            const nextLoyalty = computeNextLoyaltyAfterCompletedOrder(
              Number(userData.stamps ?? 0),
              Number(userData.freeDrinksAvailable ?? 0)
            );
            tx.update(userRef, {
              stamps: nextLoyalty.nextStamps,
              freeDrinksAvailable: nextLoyalty.nextFreeDrinksAvailable,
            });
          });
          orderUpdate.loyalty_stamp_awarded = true;
          stampAwarded = true;
        } catch (loyaltyErr) {
          console.warn(
            'Loyalty stamp auto-increment skipped:',
            loyaltyErr instanceof Error ? loyaltyErr.message : String(loyaltyErr)
          );
        }
      }
    }

    await ref.update(orderUpdate);
    await adminDb
      .collection('public_tracking')
      .doc(orderCode)
      .set(publicUpdate, { merge: true });

    return NextResponse.json({
      ok: true,
      order_code: orderCode,
      status: nextStatus,
      stamp_awarded: stampAwarded,
      updated_by: auth.admin.email,
    });
  } catch (error) {
    console.error('Admin update order status error:', error);
    return NextResponse.json(
      { error: 'Gagal memperbarui status pesanan di Firestore.' },
      { status: 500 }
    );
  }
}
