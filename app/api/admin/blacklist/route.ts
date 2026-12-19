import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import { logAuditEvent } from '@/lib/auditLog';
import { sanitizeTextInput } from '@/lib/security';
import {
  isValidIndonesianWhatsApp,
  normalizeIndonesianPhone,
  toIndonesianPhoneVariants,
} from '@/lib/shipping';
import type { Product, ProductVariant, ProductVariantId } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang tidak tersedia.' },
      { status: 503 }
    );
  }

  let body: {
    phone?: unknown;
    userId?: unknown;
    orderCode?: unknown;
    reason?: unknown;
    cancelOrder?: unknown;
  };

  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400 }
    );
  }

  const rawPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const userId =
    typeof body.userId === 'string' &&
    body.userId.trim() &&
    body.userId.trim() !== 'guest' &&
    body.userId.trim() !== 'manual_kasir'
      ? body.userId.trim()
      : null;

  if (!rawPhone && !userId) {
    return NextResponse.json(
      { error: 'Nomor WhatsApp atau ID akun pembeli wajib disertakan.' },
      { status: 400 }
    );
  }

  const normalizedPhone = rawPhone ? normalizeIndonesianPhone(rawPhone) : '';
  if (rawPhone && !isValidIndonesianWhatsApp(rawPhone)) {
    return NextResponse.json(
      { error: 'Format nomor WhatsApp pembeli tidak valid.' },
      { status: 400 }
    );
  }

  const reason =
    sanitizeTextInput(body.reason, 200) ||
    'Order COD fiktif — ditandai oleh admin.';
  const orderCode = sanitizeTextInput(body.orderCode, 32).toUpperCase() || null;
  const shouldCancelOrder = body.cancelOrder !== false && Boolean(orderCode);

  const db = adminDb;

  try {
    const nowMs = Date.now();
    const variants = normalizedPhone ? toIndonesianPhoneVariants(normalizedPhone) : [];
    const targets = variants.length > 0 ? variants : normalizedPhone ? [normalizedPhone] : [];

    // 1. If Tandai Fiktif is triggered from an order card, atomically cancel the order & restore stock
    let orderCancelled = false;
    if (shouldCancelOrder && orderCode) {
      await db.runTransaction(async (tx) => {
        let orderRef = db.collection('orders').doc(orderCode);
        let orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists) {
          const fallback = await db
            .collection('orders')
            .where('order_code', '==', orderCode)
            .limit(1)
            .get();
          if (!fallback.empty) {
            orderRef = fallback.docs[0].ref;
            orderSnap = await tx.get(orderRef);
          }
        }
        if (!orderSnap.exists) return;

        const orderData = orderSnap.data() as Record<string, unknown>;
        const currentStatus = String(orderData.status ?? '').toUpperCase();
        const alreadyTerminal =
          currentStatus === 'SELESAI' ||
          currentStatus === 'CANCELLED' ||
          currentStatus === 'DIBATALKAN' ||
          currentStatus === 'EXPIRED';

        if (!alreadyTerminal) {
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

          const entries = Array.from(restoreByProduct.entries());
          const prodSnaps = await Promise.all(
            entries.map(([pid]) => tx.get(db.collection('products').doc(pid)))
          );

          entries.forEach(([pid, vMap], idx) => {
            const pSnap = prodSnaps[idx];
            if (!pSnap || !pSnap.exists) return;
            const pData = pSnap.data() as Partial<Product>;
            const currentVariants = Array.isArray(pData.variants)
              ? (pData.variants as ProductVariant[])
              : [];
            const restoredVariants = currentVariants.map((v) => {
              const addBack = vMap.get(v.id) ?? 0;
              if (addBack <= 0) return v;
              const nextStock = Math.max(0, Number(v.stock ?? 0)) + addBack;
              return { ...v, stock: nextStock, isAvailable: nextStock > 0 };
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

          tx.update(orderRef, {
            status: 'CANCELLED',
            fiktifMarkedAt: nowMs,
            updated_at: FieldValue.serverTimestamp(),
            updatedAt: nowMs,
            stageTimestamp: nowMs,
            'stageTimestamps.CANCELLED': nowMs,
          });
          tx.set(
            db.collection('public_tracking').doc(orderCode),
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
          orderCancelled = true;
        }
      });
    }

    // 2. Write blacklist markers to cod_blacklist, blacklisted_phones, and matching users
    const batch = db.batch();

    for (const phoneKey of targets) {
      const payload = {
        phone: normalizedPhone,
        userId,
        orderCode,
        reason,
        isCodBlocked: true,
        blacklistedBy: auth.admin.email,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      batch.set(db.collection('cod_blacklist').doc(phoneKey), payload, {
        merge: true,
      });
      batch.set(db.collection('blacklisted_phones').doc(phoneKey), payload, {
        merge: true,
      });
    }

    if (userId) {
      const userRef = db.collection('users').doc(userId);
      const userSnap = await userRef.get();
      if (userSnap.exists) {
        batch.set(
          userRef,
          {
            isBlacklisted: true,
            isCodBlocked: true,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }
    }

    if (targets.length > 0) {
      const matchingUsers = await db
        .collection('users')
        .where('phone', 'in', targets.slice(0, 10))
        .limit(10)
        .get()
        .catch(() => null);
      if (matchingUsers) {
        for (const uDoc of matchingUsers.docs) {
          batch.set(
            uDoc.ref,
            {
              isBlacklisted: true,
              isCodBlocked: true,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }
      }
    }

    await batch.commit();

    void logAuditEvent({
      category: 'ADMIN',
      action: orderCancelled ? 'COD_ORDER_MARKED_FIKTIF' : 'COD_BLACKLIST_ADDED',
      actor: auth.admin.email,
      metadata: {
        phone: normalizedPhone || null,
        userId,
        orderCode,
        orderCancelled,
        reason,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        blacklistedPhone: normalizedPhone || null,
        blacklistedUserId: userId,
        orderCancelled,
        message: orderCancelled
          ? `Order #${orderCode} dibatalkan sebagai fiktif & nomor WA diblokir dari COD.`
          : 'Pembeli berhasil dimasukkan ke daftar Blacklist COD.',
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('POST /api/admin/blacklist error:', error);
    return NextResponse.json(
      { error: 'Gagal menyimpan data Blacklist COD.' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang tidak tersedia.' },
      { status: 503 }
    );
  }

  const rawPhone = req.nextUrl.searchParams.get('phone')?.trim() ?? '';
  const userId = req.nextUrl.searchParams.get('userId')?.trim() ?? '';

  if (!rawPhone && !userId) {
    return NextResponse.json(
      { error: 'Sertakan parameter phone atau userId.' },
      { status: 400 }
    );
  }

  const db = adminDb;

  try {
    const batch = db.batch();

    if (rawPhone) {
      const normalized = normalizeIndonesianPhone(rawPhone);
      const variants = toIndonesianPhoneVariants(normalized);
      for (const phoneKey of variants) {
        batch.delete(db.collection('cod_blacklist').doc(phoneKey));
        batch.delete(db.collection('blacklisted_phones').doc(phoneKey));
      }
      if (variants.length > 0) {
        const matchingUsers = await db
          .collection('users')
          .where('phone', 'in', variants.slice(0, 10))
          .limit(10)
          .get()
          .catch(() => null);
        if (matchingUsers) {
          for (const uDoc of matchingUsers.docs) {
            batch.set(
              uDoc.ref,
              {
                isBlacklisted: false,
                isCodBlocked: false,
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
          }
        }
      }
    }

    if (userId && userId !== 'guest') {
      const userRef = db.collection('users').doc(userId);
      const snap = await userRef.get();
      if (snap.exists) {
        batch.set(
          userRef,
          {
            isBlacklisted: false,
            isCodBlocked: false,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }
    }

    await batch.commit();

    void logAuditEvent({
      category: 'ADMIN',
      action: 'COD_BLACKLIST_REMOVED',
      actor: auth.admin.email,
      metadata: {
        phone: rawPhone || null,
        userId: userId || null,
      },
    });

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error('DELETE /api/admin/blacklist error:', error);
    return NextResponse.json(
      { error: 'Gagal menghapus dari daftar Blacklist COD.' },
      { status: 500 }
    );
  }
}
