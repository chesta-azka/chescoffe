import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { fetchRbpayTransactionStatus } from '@/lib/rbpay';
import { isValidOrderCodeFormat } from '@/lib/tracking';
import { confirmQrisOrderPayment } from '@/lib/qris-payment-confirm';
import { isQrisWindowExpired } from '@/lib/qris-payment-state';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const orderCode = (req.nextUrl.searchParams.get('orderCode') ?? '')
    .trim()
    .toUpperCase();
  if (!orderCode || !isValidOrderCodeFormat(orderCode)) {
    return NextResponse.json(
      { error: 'Parameter orderCode wajib valid.' },
      { status: 400 }
    );
  }

  const db = adminDb;
  if (!db) {
    return NextResponse.json(
      { error: 'Database belum terhubung.' },
      { status: 503 }
    );
  }

  try {
    let snap = await db.collection('orders').doc(orderCode).get();
    if (!snap.exists) {
      const fallbackSnap = await db
        .collection('orders')
        .where('order_code', '==', orderCode)
        .limit(1)
        .get();
      if (!fallbackSnap.empty) {
        snap = fallbackSnap.docs[0];
      }
    }

    if (!snap.exists) {
      return NextResponse.json(
        { error: `Pesanan ${orderCode} tidak ditemukan.` },
        { status: 404 }
      );
    }

    const data = snap.data() as Record<string, unknown>;
    const paymentStatus =
      typeof data.payment_status === 'string'
        ? data.payment_status
        : typeof data.paymentStatus === 'string'
          ? data.paymentStatus
          : 'UNPAID';
    const currentStatus =
      typeof data.status === 'string' ? data.status : 'BELUM_BAYAR';
    const paymentMethod =
      typeof data.payment_method === 'string' ? data.payment_method : 'qris';

    const alreadyPaid =
      paymentStatus.toUpperCase() === 'PAID' ||
      (currentStatus !== 'BELUM_BAYAR' &&
        currentStatus !== 'MENUNGGU_PEMBAYARAN' &&
        currentStatus !== 'pending_payment' &&
        currentStatus !== 'EXPIRED' &&
        currentStatus !== 'DIBATALKAN');

    if (alreadyPaid) {
      return NextResponse.json(
        {
          paid: true,
          status: currentStatus,
          paymentStatus: 'PAID',
          stampAwarded: Boolean(data.loyalty_stamp_awarded ?? data.stampAwarded),
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    if (paymentMethod === 'qris') {
      const paymentRef =
        typeof data.payment_reference === 'string' && data.payment_reference.trim()
          ? data.payment_reference.trim()
          : orderCode;
      try {
        const gwStatus = await fetchRbpayTransactionStatus(paymentRef);
        if (gwStatus.paid) {
          const confirmRes = await confirmQrisOrderPayment({
            orderCode,
            gatewayReference: paymentRef,
            actor: 'buyer_check_payment',
          });

          if (
            confirmRes.kind === 'updated' ||
            confirmRes.kind === 'already_processed'
          ) {
            return NextResponse.json(
              {
                paid: true,
                status: confirmRes.status,
                paymentStatus: 'PAID',
                stampAwarded: confirmRes.stampAwarded,
              },
              { headers: { 'Cache-Control': 'no-store, max-age=0' } }
            );
          }
        }
      } catch (gwErr) {
        console.warn('Gateway status check warning:', gwErr);
      }
    }

    const expiresAtMs =
      typeof data.payment_expires_at === 'number'
        ? data.payment_expires_at
        : typeof data.paymentExpiresAt === 'number'
          ? data.paymentExpiresAt
          : null;

    const expired =
      currentStatus === 'EXPIRED' || isQrisWindowExpired(expiresAtMs, Date.now());

    return NextResponse.json(
      {
        paid: false,
        expired,
        status: currentStatus,
        paymentStatus,
        paymentExpiresAt: expiresAtMs,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('GET /api/orders/check-payment error:', error);
    return NextResponse.json(
      { error: 'Gagal memeriksa status pembayaran.' },
      { status: 500 }
    );
  }
}
