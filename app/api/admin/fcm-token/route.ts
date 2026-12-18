import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import { sanitizeTextInput } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FCM_TOKEN_PATTERN = /^[A-Za-z0-9:_-]{20,512}$/;

function hashTokenDocId(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex').slice(0, 40);
}

/**
 * GET /api/admin/fcm-token
 * Returns registered admin push device count so /admin can show active status.
 */
export async function GET(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  try {
    const snap = await adminDb.collection('admin_fcm_tokens').get();
    return NextResponse.json(
      {
        ok: true,
        count: snap.size,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Admin GET fcm-token error:', error);
    return NextResponse.json(
      { error: 'Gagal memeriksa status notifikasi HP admin.' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/fcm-token
 * Registers or refreshes an admin device's FCM Web Push token in `admin_fcm_tokens`.
 */
export async function POST(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  let body: { token?: unknown; userAgent?: unknown };
  try {
    body = (await req.json()) as { token?: unknown; userAgent?: unknown };
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400 }
    );
  }

  const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
  if (!FCM_TOKEN_PATTERN.test(rawToken)) {
    return NextResponse.json(
      { error: 'Format FCM token tidak valid.' },
      { status: 400 }
    );
  }

  const userAgent = sanitizeTextInput(
    typeof body.userAgent === 'string'
      ? body.userAgent
      : req.headers.get('user-agent') || '',
    220
  );

  const docId = hashTokenDocId(rawToken);

  try {
    const ref = adminDb.collection('admin_fcm_tokens').doc(docId);
    const existing = await ref.get();

    await ref.set(
      {
        token: rawToken,
        adminEmail: auth.admin.email,
        adminUid: auth.admin.uid,
        userAgent,
        updatedAt: FieldValue.serverTimestamp(),
        ...(existing.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
      },
      { merge: true }
    );

    const totalSnap = await adminDb.collection('admin_fcm_tokens').get();

    return NextResponse.json(
      {
        ok: true,
        id: docId,
        count: totalSnap.size,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Admin POST fcm-token error:', error);
    return NextResponse.json(
      { error: 'Gagal menyimpan token notifikasi HP admin.' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/admin/fcm-token
 * Unregisters a specific device FCM token when the admin opts out on this device.
 */
export async function DELETE(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  let rawToken = '';
  try {
    const body = (await req.json()) as { token?: unknown };
    rawToken = typeof body.token === 'string' ? body.token.trim() : '';
  } catch {
    rawToken = '';
  }

  if (!FCM_TOKEN_PATTERN.test(rawToken)) {
    return NextResponse.json(
      { error: 'Format FCM token tidak valid.' },
      { status: 400 }
    );
  }

  try {
    const docId = hashTokenDocId(rawToken);
    await adminDb.collection('admin_fcm_tokens').doc(docId).delete();
    return NextResponse.json({ ok: true, id: docId });
  } catch (error) {
    console.error('Admin DELETE fcm-token error:', error);
    return NextResponse.json(
      { error: 'Gagal menghapus token notifikasi HP admin.' },
      { status: 500 }
    );
  }
}
