import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import { logAuditEvent } from '@/lib/auditLog';
import { sanitizeTextInput } from '@/lib/security';
import {
  isStoreOpenFromMode,
  parseStoreMode,
  type StoreMode,
} from '@/lib/store-mode';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
} as const;

export async function POST(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  let body: { storeMode?: unknown; isOpen?: unknown; closedMessage?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  let storeMode: StoreMode;
  if (body.storeMode !== undefined) {
    const parsed = parseStoreMode(body.storeMode);
    if (!parsed) {
      return NextResponse.json(
        { error: 'Mode toko harus OPEN, PICKUP_ONLY, atau CLOSED.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    storeMode = parsed;
  } else if (typeof body.isOpen === 'boolean') {
    storeMode = body.isOpen ? 'OPEN' : 'CLOSED';
  } else {
    return NextResponse.json(
      { error: 'Field storeMode atau isOpen wajib disertakan.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const isOpen = isStoreOpenFromMode(storeMode);
  const closedMessage =
    sanitizeTextInput(String(body.closedMessage ?? ''), 200) ||
    'Chescoffe sedang tutup sementara.';

  try {
    const storeRef = adminDb.collection('settings').doc('store');
    await storeRef.set(
      {
        storeMode,
        isOpen,
        closedMessage,
        updatedAt: FieldValue.serverTimestamp(),
        updated_by: auth.admin.uid,
      },
      { merge: true }
    );

    const mainRef = adminDb.collection('store_settings').doc('main');
    await mainRef
      .set(
        {
          store_mode: storeMode,
          is_open: isOpen,
          updated_at: FieldValue.serverTimestamp(),
        },
        { merge: true }
      )
      .catch(() => {});

    const auditAction =
      storeMode === 'OPEN'
        ? 'STORE_OPENED'
        : storeMode === 'PICKUP_ONLY'
          ? 'STORE_PICKUP_ONLY'
          : 'STORE_CLOSED';

    await logAuditEvent({
      category: 'ADMIN',
      action: auditAction,
      actor: auth.admin.email || auth.admin.uid,
      metadata: { storeMode, isOpen, closedMessage },
    });

    return NextResponse.json(
      { ok: true, storeMode, isOpen, closedMessage },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('POST /api/admin/store-status error:', error);
    return NextResponse.json(
      { error: 'Gagal memperbarui status toko di database.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
