import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import { logAuditEvent } from '@/lib/auditLog';
import { sanitizeTextInput } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  let body: { isOpen?: unknown; closedMessage?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400 }
    );
  }

  const isOpen = Boolean(body.isOpen);
  const closedMessage =
    sanitizeTextInput(String(body.closedMessage ?? ''), 200) ||
    'Chescoffe sedang tutup sementara.';

  try {
    const storeRef = adminDb.collection('settings').doc('store');
    await storeRef.set(
      {
        isOpen,
        is_open: isOpen,
        closedMessage,
        closed_message: closedMessage,
        updatedAt: FieldValue.serverTimestamp(),
        updated_by: auth.admin.uid,
      },
      { merge: true }
    );

    const mainRef = adminDb.collection('store_settings').doc('main');
    await mainRef.set(
      {
        is_open: isOpen,
        updated_at: FieldValue.serverTimestamp(),
      },
      { merge: true }
    ).catch(() => {});

    await logAuditEvent({
      category: 'ADMIN',
      action: isOpen ? 'STORE_OPENED' : 'STORE_CLOSED',
      actor: auth.admin.email || auth.admin.uid,
      metadata: { isOpen, closedMessage },
    });

    return NextResponse.json({ ok: true, isOpen, closedMessage }, { status: 200 });
  } catch (error) {
    console.error('POST /api/admin/store-status error:', error);
    return NextResponse.json(
      { error: 'Gagal memperbarui status toko di database.' },
      { status: 500 }
    );
  }
}
