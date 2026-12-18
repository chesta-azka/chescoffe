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

export const runtime = 'nodejs';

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
    body.userId.trim() !== 'guest'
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
    'Order COD fiktif / dibatalkan sepihak oleh admin.';
  const orderCode = sanitizeTextInput(body.orderCode, 32) || null;

  try {
    const batch = adminDb.batch();

    if (normalizedPhone) {
      const variants = toIndonesianPhoneVariants(normalizedPhone);
      const targets = variants.length > 0 ? variants : [normalizedPhone];
      for (const phoneKey of targets) {
        const ref = adminDb.collection('blacklisted_phones').doc(phoneKey);
        batch.set(
          ref,
          {
            phone: normalizedPhone,
            userId,
            orderCode,
            reason,
            blacklistedBy: auth.admin.email,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }
    }

    if (userId) {
      const userRef = adminDb.collection('users').doc(userId);
      const userSnap = await userRef.get();
      if (userSnap.exists) {
        batch.set(
          userRef,
          {
            isBlacklisted: true,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }
    }

    await batch.commit();

    void logAuditEvent({
      category: 'ADMIN',
      action: 'COD_BLACKLIST_ADDED',
      actor: auth.admin.email,
      metadata: {
        phone: normalizedPhone || null,
        userId,
        orderCode,
        reason,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        blacklistedPhone: normalizedPhone || null,
        blacklistedUserId: userId,
        message: 'Pembeli berhasil dimasukkan ke daftar Blacklist COD.',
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

  try {
    const batch = adminDb.batch();

    if (rawPhone) {
      const normalized = normalizeIndonesianPhone(rawPhone);
      const variants = toIndonesianPhoneVariants(normalized);
      for (const phoneKey of variants) {
        batch.delete(adminDb.collection('blacklisted_phones').doc(phoneKey));
      }
    }

    if (userId && userId !== 'guest') {
      const userRef = adminDb.collection('users').doc(userId);
      const snap = await userRef.get();
      if (snap.exists) {
        batch.set(
          userRef,
          { isBlacklisted: false, updatedAt: FieldValue.serverTimestamp() },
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
