import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import {
  buildInitialUserProfileData,
  normalizeLoyaltyProfile,
} from '@/lib/loyalty';
import { sanitizeProfileUpdatePayload } from '@/lib/profile-update';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function extractBearerToken(req: NextRequest): string | null {
  const authHeader = req.headers.get('authorization')?.trim() || '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length >= 20 ? token : null;
}

/**
 * GET /api/profile/update
 * Returns the authenticated buyer's canonical profile document via firebase-admin.
 * Safely initializes `users/{uid}` on first login without relying on client-side Firestore writes.
 */
export async function GET(req: NextRequest) {
  const idToken = extractBearerToken(req);
  if (!idToken) {
    return NextResponse.json(
      { error: 'Sesi login diperlukan untuk mengakses profil.' },
      { status: 401 }
    );
  }

  if (!adminAuth || !adminDb) {
    return NextResponse.json(
      { error: 'Layanan profil belum tersedia saat ini.' },
      { status: 503 }
    );
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    const uid = decoded.uid;
    const emailVerified =
      decoded.email_verified === true ||
      decoded.firebase?.sign_in_provider === 'google.com';

    const userRef = adminDb.collection('users').doc(uid);
    const snap = await userRef.get();

    if (snap.exists) {
      const profile = normalizeLoyaltyProfile(
        uid,
        snap.data() as Record<string, unknown>,
        {
          email: decoded.email ?? null,
          displayName: decoded.name ?? null,
          emailVerified,
          photoURL: decoded.picture ?? null,
        }
      );
      return NextResponse.json({ ok: true, profile });
    }

    const initialData = buildInitialUserProfileData({
      email: decoded.email ?? null,
      displayName: decoded.name ?? null,
      emailVerified,
    });

    await userRef.set(
      {
        ...initialData,
        ...(decoded.picture ? { photoURL: decoded.picture } : {}),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    const profile = normalizeLoyaltyProfile(uid, initialData, {
      email: decoded.email ?? null,
      displayName: decoded.name ?? null,
      emailVerified,
      photoURL: decoded.picture ?? null,
    });

    return NextResponse.json({ ok: true, profile });
  } catch {
    return NextResponse.json(
      { error: 'Sesi login tidak valid atau telah berakhir.' },
      { status: 401 }
    );
  }
}

/**
 * POST /api/profile/update
 * Authenticated server-side profile updater using `firebase-admin`.
 * Strictly allowlists ONLY buyer-editable fields (`displayName`, `phone`, `photoURL`,
 * `address`, `landmark`, `addressDetail`, `savedLat`, `savedLng`) and NEVER alters
 * `stamps`, `freeDrinksAvailable`, `welcomeBonusClaimed`, or `isBlacklisted`.
 */
export async function POST(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit({
    key: `profile-update:${clientIp}`,
    limit: 25,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Terlalu banyak percobaan simpan profil. Coba sebentar lagi.' },
      { status: 429 }
    );
  }

  const idToken = extractBearerToken(req);
  if (!idToken) {
    return NextResponse.json(
      { error: 'Silakan masuk terlebih dahulu untuk memperbarui profil.' },
      { status: 401 }
    );
  }

  if (!adminAuth || !adminDb) {
    return NextResponse.json(
      { error: 'Layanan penyimpanan profil belum aktif di server.' },
      { status: 503 }
    );
  }

  let decoded: Awaited<ReturnType<typeof adminAuth.verifyIdToken>>;
  try {
    decoded = await adminAuth.verifyIdToken(idToken);
  } catch {
    return NextResponse.json(
      { error: 'Sesi login tidak valid. Silakan masuk ulang.' },
      { status: 401 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Data profil tidak dapat dibaca.' },
      { status: 400 }
    );
  }

  const parsed = sanitizeProfileUpdatePayload(rawBody);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const uid = decoded.uid;
  const emailVerified =
    decoded.email_verified === true ||
    decoded.firebase?.sign_in_provider === 'google.com';

  try {
    const userRef = adminDb.collection('users').doc(uid);

    const updatedRaw = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(userRef);
      const allowedFields: Record<string, unknown> = {
        ...parsed.data,
        updatedAt: FieldValue.serverTimestamp(),
      };

      if (!snap.exists) {
        const initial = buildInitialUserProfileData({
          email: decoded.email ?? null,
          displayName: parsed.data.displayName || decoded.name || null,
          emailVerified,
        });
        const newDoc: Record<string, unknown> = {
          ...initial,
          ...allowedFields,
          createdAt: FieldValue.serverTimestamp(),
        };
        tx.set(userRef, newDoc);
        return {
          ...initial,
          ...parsed.data,
          emailVerified,
        };
      }

      const existing = snap.data() as Record<string, unknown>;
      // Only update allowlisted user-editable profile fields; loyalty & security fields remain untouched
      tx.update(userRef, allowedFields);

      return {
        ...existing,
        ...parsed.data,
      };
    });

    const profile = normalizeLoyaltyProfile(
      uid,
      updatedRaw as Record<string, unknown>,
      {
        email: decoded.email ?? null,
        displayName: parsed.data.displayName || decoded.name || null,
        emailVerified,
        photoURL: decoded.picture ?? null,
      }
    );

    return NextResponse.json({
      ok: true,
      profile,
    });
  } catch (error) {
    console.error('POST /api/profile/update failed:', error);
    return NextResponse.json(
      { error: 'Gagal menyimpan perubahan profil. Silakan coba lagi.' },
      { status: 500 }
    );
  }
}
