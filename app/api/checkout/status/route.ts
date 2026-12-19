import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { fetchRbpayTransactionStatus } from '@/lib/rbpay';
import { isValidOrderCodeFormat } from '@/lib/tracking';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';
import { confirmQrisOrderPayment } from '@/lib/qris-payment-confirm';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALREADY_PAID_ORDER_STATUSES = new Set([
  'DITERIMA',
  'PESANAN_MASUK',
  'DIBUAT',
  'SIAP_DIAMBIL',
  'LAGI_DIPACK',
  'SEDANG_DIRACIK',
  'DITERIMA_KURIR',
  'KURIR_JALAN',
  'DIANTAR_KURIR',
  'SELESAI',
  'PERLU_CEK_ADMIN',
  'STOK_HABIS_REFUND',
]);

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit({
    key: `checkout-status:${clientIp}`,
    limit: 30,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Terlalu banyak permintaan cek status. Coba lagi dalam ${rl.retryAfterSeconds} detik.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rl.retryAfterSeconds) },
      }
    );
  }

  const orderCode = (req.nextUrl.searchParams.get('order_code') ?? '')
    .trim()
    .toUpperCase();
  const clientFallbackRef = (req.nextUrl.searchParams.get('ref') ?? '').trim();

  if (!isValidOrderCodeFormat(orderCode)) {
    return NextResponse.json(
      { error: 'Format kode pesanan tidak valid.' },
      { status: 400 }
    );
  }

  let firestoreOrderExists = false;
  let firestoreOrderStatus: string | null = null;
  let firestorePaymentStatus: string | null = null;
  let firestorePaymentMethod: string | null = null;
  let authoritativeRef: string | null = null;

  if (adminDb) {
    try {
      let snap = await adminDb.collection('orders').doc(orderCode).get();
      if (!snap.exists) {
        const fallbackSnap = await adminDb
          .collection('orders')
          .where('order_code', '==', orderCode)
          .limit(1)
          .get();
        if (!fallbackSnap.empty) {
          snap = fallbackSnap.docs[0];
        }
      }
      if (snap.exists) {
        firestoreOrderExists = true;
        const data = snap.data() as Record<string, unknown>;
        if (typeof data.status === 'string') {
          firestoreOrderStatus = data.status;
        }
        if (typeof data.payment_status === 'string') {
          firestorePaymentStatus = data.payment_status;
        } else if (typeof data.paymentStatus === 'string') {
          firestorePaymentStatus = data.paymentStatus;
        }
        if (typeof data.payment_method === 'string') {
          firestorePaymentMethod = data.payment_method;
        }
        if (
          typeof data.payment_reference === 'string' &&
          data.payment_reference.trim().length > 0
        ) {
          authoritativeRef = data.payment_reference.trim();
        }
      }
    } catch {
      return NextResponse.json(
        { error: 'Gagal memeriksa status pesanan saat ini. Coba lagi sebentar.' },
        { status: 503 }
      );
    }
  }

  if (
    firestorePaymentStatus?.toUpperCase() === 'PAID' ||
    (firestoreOrderStatus && ALREADY_PAID_ORDER_STATUSES.has(firestoreOrderStatus))
  ) {
    return NextResponse.json({
      order_code: orderCode,
      paid:
        firestoreOrderStatus !== 'PERLU_CEK_ADMIN' &&
        firestoreOrderStatus !== 'STOK_HABIS_REFUND',
      payment_status: 'PAID',
      order_status: firestoreOrderStatus ?? 'MENUNGGU',
    });
  }

  if (firestoreOrderExists && firestorePaymentMethod === 'cod') {
    return NextResponse.json({
      order_code: orderCode,
      paid: false,
      payment_status: 'COD',
      order_status: firestoreOrderStatus ?? 'MENUNGGU',
    });
  }

  // SECURITY: When Firestore is active, ONLY trust the server-stored payment_reference
  // bound to this exact orderCode. Never allow a client-supplied ?ref= query parameter
  // to mark an arbitrary Firestore order as paid.
  const refToCheck = adminDb
    ? firestoreOrderExists
      ? authoritativeRef
      : null
    : clientFallbackRef || null;

  if (!refToCheck) {
    return NextResponse.json({
      order_code: orderCode,
      paid: false,
      payment_status: 'PENDING',
      order_status: firestoreOrderStatus ?? 'BELUM_BAYAR',
    });
  }

  try {
    const rbpayStatus = await fetchRbpayTransactionStatus(refToCheck);

    let resolvedOrderStatus = firestoreOrderStatus ?? 'BELUM_BAYAR';

    if (rbpayStatus.paid && adminDb && firestoreOrderExists) {
      try {
        const confirmRes = await confirmQrisOrderPayment({
          orderCode,
          gatewayReference: rbpayStatus.reference,
          actor: 'checkout_status_poll',
        });
        if (
          confirmRes.kind === 'updated' ||
          confirmRes.kind === 'already_processed'
        ) {
          resolvedOrderStatus = confirmRes.status;
        }
      } catch (txErr) {
        console.warn('Atomic checkout status sync warning:', txErr);
      }
    }

    return NextResponse.json({
      order_code: orderCode,
      reference: rbpayStatus.reference,
      mode: rbpayStatus.mode,
      paid: rbpayStatus.paid,
      payment_status: rbpayStatus.paid ? 'PAID' : rbpayStatus.raw_status,
      order_status: rbpayStatus.paid
        ? resolvedOrderStatus
        : (firestoreOrderStatus ?? 'BELUM_BAYAR'),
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
      order_status: firestoreOrderStatus ?? 'BELUM_BAYAR',
    });
  }
}
