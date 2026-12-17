import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { fetchRbpayTransactionStatus } from '@/lib/rbpay';
import { isValidOrderCodeFormat } from '@/lib/tracking';

export const runtime = 'nodejs';

const ALREADY_PAID_ORDER_STATUSES = new Set([
  'DITERIMA',
  'PESANAN_MASUK',
  'DIBUAT',
  'LAGI_DIPACK',
  'SEDANG_DIRACIK',
  'DITERIMA_KURIR',
  'KURIR_JALAN',
  'DIANTAR_KURIR',
  'SELESAI',
]);

export async function GET(req: NextRequest) {
  const orderCode = (req.nextUrl.searchParams.get('order_code') ?? '')
    .trim()
    .toUpperCase();
  const ref = (req.nextUrl.searchParams.get('ref') ?? '').trim();

  if (!isValidOrderCodeFormat(orderCode)) {
    return NextResponse.json(
      { error: 'Format kode pesanan tidak valid.' },
      { status: 400 }
    );
  }

  let firestoreOrderStatus: string | null = null;
  let storedRef = ref;

  if (adminDb) {
    try {
      const snap = await adminDb.collection('orders').doc(orderCode).get();
      if (snap.exists) {
        const data = snap.data() as Record<string, unknown>;
        if (typeof data.status === 'string') {
          firestoreOrderStatus = data.status;
        }
        if (!storedRef && typeof data.payment_reference === 'string') {
          storedRef = data.payment_reference;
        }
      }
    } catch {
      // Gracefully continue to RBPay live status check
    }
  }

  if (firestoreOrderStatus && ALREADY_PAID_ORDER_STATUSES.has(firestoreOrderStatus)) {
    return NextResponse.json({
      order_code: orderCode,
      paid: true,
      payment_status: 'PAID',
      order_status: firestoreOrderStatus,
    });
  }

  if (!storedRef) {
    return NextResponse.json({
      order_code: orderCode,
      paid: false,
      payment_status: 'PENDING',
      order_status: firestoreOrderStatus ?? 'MENUNGGU',
    });
  }

  try {
    const rbpayStatus = await fetchRbpayTransactionStatus(storedRef);

    if (rbpayStatus.paid && adminDb) {
      try {
        await adminDb.collection('orders').doc(orderCode).update({
          status: 'DITERIMA',
          paid_at: FieldValue.serverTimestamp(),
          updated_at: FieldValue.serverTimestamp(),
        });
        await adminDb
          .collection('public_tracking')
          .doc(orderCode)
          .set(
            {
              order_code: orderCode,
              status: 'DITERIMA',
              updated_at: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
      } catch {
        // Ignore if server Firestore credentials are unavailable
      }
    }

    return NextResponse.json({
      order_code: orderCode,
      reference: rbpayStatus.reference,
      mode: rbpayStatus.mode,
      paid: rbpayStatus.paid,
      payment_status: rbpayStatus.paid ? 'PAID' : rbpayStatus.raw_status,
      order_status: rbpayStatus.paid
        ? 'DITERIMA'
        : (firestoreOrderStatus ?? 'MENUNGGU'),
    });
  } catch (error) {
    console.warn(
      'RBPay status check failed:',
      error instanceof Error ? error.message : String(error)
    );
    return NextResponse.json({
      order_code: orderCode,
      paid: false,
      payment_status: 'PENDING',
      order_status: firestoreOrderStatus ?? 'MENUNGGU',
    });
  }
}
