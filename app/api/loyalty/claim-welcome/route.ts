import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import {
  buildInitialUserProfileData,
  LOYALTY_STARTER_STAMPS,
} from '@/lib/loyalty';
import { canClaimWelcomeBonus } from '@/lib/order-hardening';
import {
  isValidIndonesianWhatsApp,
  normalizeIndonesianPhone,
} from '@/lib/shipping';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';

export const runtime = 'nodejs';

class ClaimConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ClaimConflictError';
  }
}

export async function POST(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit({
    key: `loyalty-claim:${clientIp}`,
    limit: 5,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Terlalu banyak percobaan klaim bonus. Coba lagi dalam ${rl.retryAfterSeconds} detik.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rl.retryAfterSeconds) },
      }
    );
  }

  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return NextResponse.json(
      { error: 'Silakan masuk akun terlebih dahulu untuk klaim bonus stempel.' },
      { status: 401 }
    );
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || !adminAuth || !adminDb) {
    return NextResponse.json(
      { error: 'Layanan autentikasi atau database belum tersedia.' },
      { status: 503 }
    );
  }

  let uid: string;
  let email: string | null = null;
  let displayName: string | null = null;
  let isEmailVerified = false;

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    const signInProvider = (
      decoded.firebase as { sign_in_provider?: string } | undefined
    )?.sign_in_provider;
    uid = decoded.uid;
    email = decoded.email ?? null;
    displayName = typeof decoded.name === 'string' ? decoded.name : null;
    isEmailVerified =
      decoded.email_verified === true || signInProvider === 'google.com';
  } catch {
    return NextResponse.json(
      { error: 'Sesi login tidak valid atau kedaluwarsa. Silakan login ulang.' },
      { status: 401 }
    );
  }

  let body: { phone?: unknown };
  try {
    body = (await req.json()) as { phone?: unknown };
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400 }
    );
  }

  const rawPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const phoneValid = isValidIndonesianWhatsApp(rawPhone);

  const preCheck = canClaimWelcomeBonus({
    isEmailVerified,
    welcomeBonusClaimed: false,
    phoneValid,
  });
  if (!preCheck.ok) {
    return NextResponse.json(
      { error: preCheck.error },
      { status: isEmailVerified ? 400 : 403 }
    );
  }

  const normalizedPhone = normalizeIndonesianPhone(rawPhone);
  const db = adminDb;

  try {
    const result = await db.runTransaction(async (tx) => {
      const phoneRef = db.collection('claimed_phones').doc(normalizedPhone);
      const userRef = db.collection('users').doc(uid);

      const [phoneSnap, userSnap] = await Promise.all([
        tx.get(phoneRef),
        tx.get(userRef),
      ]);

      if (phoneSnap.exists) {
        throw new ClaimConflictError(
          'Nomor WhatsApp ini sudah pernah digunakan untuk mengklaim bonus stempel gratis.'
        );
      }

      const existingUserData = userSnap.exists
        ? (userSnap.data() as Record<string, unknown>)
        : null;
      const existingStamps = Number(existingUserData?.stamps ?? 0);
      const alreadyClaimed =
        existingUserData?.welcomeBonusClaimed === true ||
        existingStamps >= LOYALTY_STARTER_STAMPS;

      if (alreadyClaimed) {
        throw new ClaimConflictError(
          'Akun ini sudah pernah mengklaim bonus stempel awal.'
        );
      }

      tx.set(phoneRef, {
        uid,
        phone: normalizedPhone,
        claimedAt: FieldValue.serverTimestamp(),
      });

      const nextStamps = Math.max(0, existingStamps) + LOYALTY_STARTER_STAMPS;
      const nowIso = new Date().toISOString();
      const welcomeEntry = {
        id: `welcome_${uid}`,
        delta: LOYALTY_STARTER_STAMPS,
        reason: 'Bonus Daftar Member Baru',
        orderCode: null,
        actor: 'system',
        createdAt: nowIso,
      };
      const existingHistory = Array.isArray(existingUserData?.stamp_history)
        ? (existingUserData.stamp_history as unknown[])
        : [];
      const nextHistory = [welcomeEntry, ...existingHistory].slice(0, 50);

      if (userSnap.exists) {
        tx.update(userRef, {
          stamps: nextStamps,
          welcomeBonusClaimed: true,
          phone: normalizedPhone,
          emailVerified: true,
          stamp_history: nextHistory,
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        const baseProfile = buildInitialUserProfileData({
          email,
          displayName,
          emailVerified: true,
        });
        tx.set(userRef, {
          ...baseProfile,
          stamps: LOYALTY_STARTER_STAMPS,
          welcomeBonusClaimed: true,
          phone: normalizedPhone,
          stamp_history: nextHistory,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      tx.set(userRef.collection('stamp_history').doc(welcomeEntry.id), {
        ...welcomeEntry,
        createdAtServer: FieldValue.serverTimestamp(),
      });

      return {
        stamps: nextStamps,
        welcomeBonusClaimed: true,
        phone: normalizedPhone,
      };
    });

    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (error) {
    if (error instanceof ClaimConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error('Claim welcome bonus error:', error);
    return NextResponse.json(
      { error: 'Gagal memproses klaim bonus stempel. Silakan coba lagi.' },
      { status: 500 }
    );
  }
}
