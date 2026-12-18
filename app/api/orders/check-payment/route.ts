import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { fetchRbpayTransactionStatus } from '@/lib/rbpay';
import { sendAdminPush } from '@/lib/sendAdminPush';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const orderCode = req.nextUrl.searchParams.get('orderCode')?.trim();
  if (!orderCode) {
    return NextResponse.json({ error: 'Parameter orderCode wajib diisi.' }, { status: 400 });
  }

  const db = adminDb;
  if (!db) {
    return NextResponse.json({ error: 'Database belum terhubung.' }, { status: 503 });
  }

  try {
    const orderRef = db.collection('orders').doc(orderCode);
    const snap = await orderRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: `Pesanan ${orderCode} tidak ditemukan.` }, { status: 404 });
    }

    const data = snap.data() as Record<string, unknown>;
    const paymentStatus = typeof data.payment_status === 'string' ? data.payment_status : 'UNPAID';
    const currentStatus = typeof data.status === 'string' ? data.status : 'BELUM_BAYAR';
    const paymentMethod = typeof data.payment_method === 'string' ? data.payment_method : 'qris';

    if (paymentStatus === 'PAID' || currentStatus !== 'BELUM_BAYAR') {
      return NextResponse.json({
        paid: true,
        status: currentStatus,
        paymentStatus: 'PAID',
      });
    }

    if (paymentMethod === 'qris') {
      const paymentRef = typeof data.payment_reference === 'string' ? data.payment_reference : orderCode;
      try {
        const gwStatus = await fetchRbpayTransactionStatus(paymentRef);
        if (gwStatus.paid) {
          await db.runTransaction(async (tx) => {
            const freshSnap = await tx.get(orderRef);
            if (!freshSnap.exists) return;
            const freshData = freshSnap.data() as Record<string, unknown>;
            if (freshData.payment_status === 'PAID') return;

            tx.update(orderRef, {
              payment_status: 'PAID',
              status: 'MENUNGGU',
              paid_at: FieldValue.serverTimestamp(),
              updated_at: FieldValue.serverTimestamp(),
            });
            tx.set(
              db.collection('public_tracking').doc(orderCode),
              {
                status: 'MENUNGGU',
                updated_at: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
          });

          await sendAdminPush({
            orderCode,
            grandTotal: Number(data.grand_total ?? 0),
            customerName: typeof data.customer_name === 'string' ? data.customer_name : 'Pelanggan',
            paymentMethod: 'qris',
            itemCount: Number(data.item_count ?? 1),
            fulfillmentType: data.fulfillment_type === 'pickup' ? 'pickup' : 'delivery',
          }).catch(() => {});

          return NextResponse.json({
            paid: true,
            status: 'MENUNGGU',
            paymentStatus: 'PAID',
          });
        }
      } catch (gwErr) {
        console.warn('Gateway status check warning:', gwErr);
      }
    }

    return NextResponse.json({
      paid: false,
      status: currentStatus,
      paymentStatus,
      paymentExpiresAt: data.payment_expires_at ?? null,
    });
  } catch (error) {
    console.error('GET /api/orders/check-payment error:', error);
    return NextResponse.json({ error: 'Gagal memeriksa status pembayaran.' }, { status: 500 });
  }
}
