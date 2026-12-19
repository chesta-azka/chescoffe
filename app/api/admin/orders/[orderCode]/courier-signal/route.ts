import { FieldValue } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import { ORDER_CODE_PATTERN } from '@/lib/order-status-transition';
import { logAuditEvent } from '@/lib/auditLog';
import {
  buildOrderTrackingUrl,
  sendOrderWhatsappWebhook,
} from '@/lib/whatsappWebhook';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type CourierSignalAction = 'DELAY_5M' | 'ARRIVED_GATE';

export async function POST(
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

  const { orderCode: rawCode } = await context.params;
  const orderCode = decodeURIComponent(rawCode || '').trim().toUpperCase();
  if (!ORDER_CODE_PATTERN.test(orderCode)) {
    return NextResponse.json(
      { error: 'Format kode pesanan tidak valid.' },
      { status: 400 }
    );
  }

  let body: { action?: unknown };
  try {
    body = (await req.json()) as { action?: unknown };
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400 }
    );
  }

  const action =
    body.action === 'DELAY_5M' || body.action === 'ARRIVED_GATE'
      ? (body.action as CourierSignalAction)
      : null;
  if (!action) {
    return NextResponse.json(
      { error: 'Aksi kurir tidak dikenali.' },
      { status: 400 }
    );
  }

  try {
    let orderRef = adminDb.collection('orders').doc(orderCode);
    let snap = await orderRef.get();
    if (!snap.exists) {
      const fallback = await adminDb
        .collection('orders')
        .where('order_code', '==', orderCode)
        .limit(1)
        .get();
      if (!fallback.empty) {
        snap = fallback.docs[0];
        orderRef = snap.ref;
      }
    }

    if (!snap.exists) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan.' },
        { status: 404 }
      );
    }

    const existing = snap.data() ?? {};
    const statusUpper = String(existing.status ?? '').toUpperCase();
    if (
      statusUpper !== 'KURIR_JALAN' &&
      statusUpper !== 'DIANTAR_KURIR' &&
      statusUpper !== 'ON_DELIVERY'
    ) {
      return NextResponse.json(
        { error: 'Status cepat kurir hanya aktif saat pesanan sedang diantar.' },
        { status: 400 }
      );
    }

    const publicRef = adminDb.collection('public_tracking').doc(orderCode);
    const nowMs = Date.now();

    const updateFields: Record<string, unknown> = {
      updated_at: FieldValue.serverTimestamp(),
      updatedAt: nowMs,
    };

    if (action === 'DELAY_5M') {
      updateFields.courierNote = 'Hujan / Macet (+5 menit)';
      updateFields.courierDelayMinutes = 5;
      updateFields.courierNoteUpdatedAt = nowMs;
    } else {
      updateFields.arrivedAtGate = true;
      updateFields.courierArrivedAtGate = true;
      updateFields.courierArrivedAtGateAt = nowMs;
    }

    const batch = adminDb.batch();
    batch.update(orderRef, updateFields);
    batch.set(
      publicRef,
      {
        order_code: orderCode,
        ...updateFields,
      },
      { merge: true }
    );
    await batch.commit();

    if (action === 'ARRIVED_GATE') {
      void sendOrderWhatsappWebhook({
        event: 'KURIR_DEPAN',
        orderCode,
        customerName:
          typeof existing.customer_name === 'string' && existing.customer_name.trim()
            ? existing.customer_name.trim()
            : 'Pelanggan',
        customerPhone:
          typeof existing.customer_phone === 'string' ? existing.customer_phone : '',
        trackingUrl: buildOrderTrackingUrl(orderCode),
        totalAmount: Number(existing.grand_total ?? 0),
      });
    }

    void logAuditEvent({
      category: 'ORDER',
      action: 'COURIER_SIGNAL_UPDATED',
      actor: auth.admin.email,
      metadata: { orderCode, signalAction: action },
    });

    return NextResponse.json(
      {
        ok: true,
        orderCode,
        action,
        courierNote:
          action === 'DELAY_5M'
            ? 'Hujan / Macet (+5 menit)'
            : existing.courierNote ?? null,
        courierDelayMinutes:
          action === 'DELAY_5M' ? 5 : Number(existing.courierDelayMinutes ?? 0),
        arrivedAtGate:
          action === 'ARRIVED_GATE'
            ? true
            : Boolean(existing.arrivedAtGate ?? existing.courierArrivedAtGate),
        courierArrivedAtGate:
          action === 'ARRIVED_GATE'
            ? true
            : Boolean(existing.courierArrivedAtGate ?? existing.arrivedAtGate),
        updatedAt: nowMs,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Courier signal update error:', error);
    return NextResponse.json(
      { error: 'Gagal mengirim sinyal kurir ke pembeli.' },
      { status: 500 }
    );
  }
}
