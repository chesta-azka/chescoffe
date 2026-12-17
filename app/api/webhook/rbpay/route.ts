import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import {
  getRbpayApiSecret,
  isPaidWebhookStatus,
  verifyRbpayWebhookSignature,
} from '@/lib/rbpay';

export const runtime = 'nodejs';

const ORDER_CODE_PATTERN = /^CHES-[A-Z0-9]{4,10}$/;

function extractStringField(
  obj: Record<string, unknown>,
  keys: string[]
): string | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  const webhookSecret = getRbpayApiSecret();
  if (!webhookSecret) {
    return NextResponse.json(
      { error: 'RBPay API Secret belum dikonfigurasi di server.' },
      { status: 503 }
    );
  }

  const rawBody = await req.text();
  if (!rawBody) {
    return NextResponse.json(
      { error: 'Payload webhook kosong.' },
      { status: 400 }
    );
  }

  const signature =
    req.headers.get('x-rbpay-signature') ||
    req.headers.get('x-callback-signature') ||
    req.headers.get('x-signature');

  const isValidSignature = verifyRbpayWebhookSignature(
    rawBody,
    signature,
    webhookSecret
  );

  if (!isValidSignature) {
    return NextResponse.json(
      { error: 'Signature webhook RBPay tidak valid.' },
      { status: 401 }
    );
  }

  let parsed: Record<string, unknown>;
  try {
    const json: unknown = JSON.parse(rawBody);
    if (typeof json !== 'object' || json === null || Array.isArray(json)) {
      throw new Error('Not an object');
    }
    parsed = json as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: 'Format JSON webhook tidak valid.' },
      { status: 400 }
    );
  }

  const nestedData =
    typeof parsed.data === 'object' &&
    parsed.data !== null &&
    !Array.isArray(parsed.data)
      ? (parsed.data as Record<string, unknown>)
      : parsed;

  const orderCode =
    extractStringField(nestedData, [
      'order_code',
      'order_id',
      'merchant_ref',
      'reference_id',
    ]) ||
    extractStringField(parsed, [
      'order_code',
      'order_id',
      'merchant_ref',
      'reference_id',
    ]);

  if (!orderCode || !ORDER_CODE_PATTERN.test(orderCode)) {
    return NextResponse.json(
      { error: 'Kode pesanan pada payload webhook tidak valid.' },
      { status: 400 }
    );
  }

  const paymentStatus =
    extractStringField(nestedData, [
      'status',
      'payment_status',
      'transaction_status',
    ]) ||
    extractStringField(parsed, [
      'status',
      'payment_status',
      'transaction_status',
    ]);

  const gatewayReference =
    extractStringField(nestedData, [
      'ref_id',
      'reference',
      'transaction_id',
      'id',
    ]) ||
    extractStringField(parsed, ['ref_id', 'reference', 'transaction_id', 'id']);

  if (!isPaidWebhookStatus(paymentStatus)) {
    return NextResponse.json(
      {
        received: true,
        order_code: orderCode,
        updated: false,
        status: paymentStatus ?? 'UNKNOWN',
      },
      { status: 200 }
    );
  }

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  try {
    const db = adminDb;
    const orderRef = db.collection('orders').doc(orderCode);
    const publicTrackingRef = db.collection('public_tracking').doc(orderCode);

    const txResult = await db.runTransaction(async (tx) => {
      const snapshot = await tx.get(orderRef);

      if (!snapshot.exists) {
        return { kind: 'not_found' as const };
      }

      const currentData = snapshot.data() as Record<string, unknown> | undefined;
      const currentStatus =
        typeof currentData?.status === 'string' ? currentData.status : '';

      // Atomic idempotent check: never regress or double-process already paid/completed orders
      if (
        currentStatus === 'DITERIMA' ||
        currentStatus === 'PESANAN_MASUK' ||
        currentStatus === 'DIBUAT' ||
        currentStatus === 'DITERIMA_KURIR' ||
        currentStatus === 'KURIR_JALAN' ||
        currentStatus === 'SELESAI' ||
        currentStatus === 'DIBATALKAN'
      ) {
        return {
          kind: 'already_processed' as const,
          status: currentStatus,
        };
      }

      tx.update(orderRef, {
        status: 'DITERIMA',
        paid_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
        ...(gatewayReference ? { payment_reference: gatewayReference } : {}),
      });

      tx.set(
        publicTrackingRef,
        {
          order_code: orderCode,
          status: 'DITERIMA',
          updated_at: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return { kind: 'updated' as const, status: 'DITERIMA' as const };
    });

    if (txResult.kind === 'not_found') {
      return NextResponse.json(
        { error: `Pesanan ${orderCode} tidak ditemukan.` },
        { status: 404 }
      );
    }

    if (txResult.kind === 'already_processed') {
      return NextResponse.json(
        {
          received: true,
          order_code: orderCode,
          updated: false,
          status: txResult.status,
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      {
        received: true,
        order_code: orderCode,
        updated: true,
        status: txResult.status,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('RBPay webhook Firestore update failed:', error);
    return NextResponse.json(
      { error: 'Gagal memperbarui status pesanan di database.' },
      { status: 500 }
    );
  }
}
