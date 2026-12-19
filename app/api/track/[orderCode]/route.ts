import { NextRequest, NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { buildPublicTrackingPayload, isValidOrderCodeFormat } from '@/lib/tracking';
import type { OrderStatus } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

function toEpochMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (
    value &&
    typeof value === 'object' &&
    'seconds' in value &&
    typeof (value as { seconds: unknown }).seconds === 'number'
  ) {
    return (value as { seconds: number }).seconds * 1000;
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : Date.now();
  }
  return Date.now();
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ orderCode: string }> }
) {
  const { orderCode: rawCode } = await context.params;
  const orderCode = decodeURIComponent(rawCode || '').trim().toUpperCase();

  if (!isValidOrderCodeFormat(orderCode)) {
    return NextResponse.json(
      { error: 'Format kode pesanan tidak valid.' },
      { status: 400 }
    );
  }

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Layanan pelacakan belum tersedia.' },
      { status: 503 }
    );
  }

  try {
    const publicSnap = await adminDb
      .collection('public_tracking')
      .doc(orderCode)
      .get();

    if (publicSnap.exists) {
      const data = publicSnap.data() ?? {};
      const sanitized = buildPublicTrackingPayload({
        order_code: String(data.order_code ?? orderCode),
        customer_name: String(data.masked_customer_name ?? 'Pelanggan'),
        status: (data.status as OrderStatus) ?? 'MENUNGGU',
        fulfillment_type:
          data.fulfillment_type === 'pickup' ? 'pickup' : 'delivery',
        separate_ice: Boolean(data.separate_ice),
        payment_method:
          typeof data.payment_method === 'string'
            ? data.payment_method
            : undefined,
        payment_status:
          typeof data.payment_status === 'string'
            ? data.payment_status
            : typeof data.paymentStatus === 'string'
              ? data.paymentStatus
              : null,
        payment_reference:
          typeof data.payment_reference === 'string'
            ? data.payment_reference
            : null,
        payment_url:
          typeof data.payment_url === 'string' ? data.payment_url : null,
        qris_string:
          typeof data.qris_string === 'string' ? data.qris_string : null,
        qris_image_url:
          typeof data.qris_image_url === 'string' ? data.qris_image_url : null,
        payment_expires_at:
          typeof data.payment_expires_at === 'number'
            ? data.payment_expires_at
            : typeof data.paymentExpiresAt === 'number'
              ? data.paymentExpiresAt
              : null,
        codExpiresAt:
          typeof data.codExpiresAt === 'number' ? data.codExpiresAt : null,
        delivery_lat:
          typeof data.delivery_lat === 'number' ? data.delivery_lat : null,
        delivery_lng:
          typeof data.delivery_lng === 'number' ? data.delivery_lng : null,
        distance_km:
          typeof data.distance_km === 'number' ? data.distance_km : null,
        travel_duration_seconds:
          typeof data.travel_duration_seconds === 'number'
            ? data.travel_duration_seconds
            : null,
        ...(typeof data.courierDelayMinutes !== 'number' &&
        (data.status === 'MENUNGGU' ||
          data.status === 'PENDING_COD' ||
          data.status === 'CONFIRMED_COD' ||
          data.status === 'DITERIMA' ||
          data.status === 'DIBUAT') &&
        typeof data.eta_min_minutes === 'number' &&
        typeof data.eta_max_minutes === 'number'
          ? {
              eta_min_minutes: data.eta_min_minutes,
              eta_max_minutes: data.eta_max_minutes,
              eta_label:
                typeof data.eta_label === 'string' ? data.eta_label : null,
            }
          : {}),
        subtotal: Number(data.subtotal ?? 0),
        member_discount_amount: Number(data.member_discount_amount ?? 0),
        free_drink_discount_amount: Number(
          data.free_drink_discount_amount ?? 0
        ),
        delivery_fee: Number(data.delivery_fee ?? 0),
        grand_total: Number(data.grand_total ?? 0),
        deliveryProofPhoto:
          typeof data.deliveryProofPhoto === 'string'
            ? data.deliveryProofPhoto
            : null,
        courierNote:
          typeof data.courierNote === 'string' ? data.courierNote : null,
        courierDelayMinutes:
          typeof data.courierDelayMinutes === 'number'
            ? data.courierDelayMinutes
            : null,
        courierNoteUpdatedAt:
          typeof data.courierNoteUpdatedAt === 'number'
            ? data.courierNoteUpdatedAt
            : null,
        arrivedAtGate: Boolean(data.arrivedAtGate ?? data.courierArrivedAtGate),
        courierArrivedAtGate: Boolean(
          data.courierArrivedAtGate ?? data.arrivedAtGate
        ),
        courierArrivedAtGateAt:
          typeof data.courierArrivedAtGateAt === 'number'
            ? data.courierArrivedAtGateAt
            : null,
        items_summary: Array.isArray(data.items_summary)
          ? data.items_summary
          : [],
      });

      return NextResponse.json(
        {
          order: {
            ...sanitized,
            // Preserve pre-masked name cleanly without double-masking
            masked_customer_name:
              typeof data.masked_customer_name === 'string' &&
              data.masked_customer_name.trim()
                ? data.masked_customer_name.trim()
                : sanitized.masked_customer_name,
            created_at_ms: toEpochMs(data.created_at ?? data.updated_at),
            completed_at_ms: data.completedAt
              ? toEpochMs(data.completedAt)
              : sanitized.status === 'SELESAI'
                ? toEpochMs(data.updated_at)
                : null,
          },
        },
        {
          status: 200,
          headers: {
            'Cache-Control': 'no-store, max-age=0',
          },
        }
      );
    }

    let orderSnap = await adminDb.collection('orders').doc(orderCode).get();
    if (!orderSnap.exists) {
      const fallbackSnap = await adminDb
        .collection('orders')
        .where('order_code', '==', orderCode)
        .limit(1)
        .get();
      if (!fallbackSnap.empty) {
        orderSnap = fallbackSnap.docs[0];
      }
    }
    if (!orderSnap.exists) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan.' },
        { status: 404 }
      );
    }

    const raw = orderSnap.data() ?? {};
    const sanitized = buildPublicTrackingPayload({
      order_code: String(raw.order_code ?? orderCode),
      customer_name: String(raw.customer_name ?? 'Pelanggan'),
      status: (raw.status as OrderStatus) ?? 'MENUNGGU',
      fulfillment_type:
        raw.fulfillment_type === 'pickup' ? 'pickup' : 'delivery',
      separate_ice: Boolean(raw.separate_ice),
      payment_method:
        typeof raw.payment_method === 'string' ? raw.payment_method : undefined,
      payment_status:
        typeof raw.payment_status === 'string'
          ? raw.payment_status
          : typeof raw.paymentStatus === 'string'
            ? raw.paymentStatus
            : null,
      payment_reference:
        typeof raw.payment_reference === 'string' ? raw.payment_reference : null,
      payment_url: typeof raw.payment_url === 'string' ? raw.payment_url : null,
      qris_string: typeof raw.qris_string === 'string' ? raw.qris_string : null,
      qris_image_url:
        typeof raw.qris_image_url === 'string' ? raw.qris_image_url : null,
      payment_expires_at:
        typeof raw.payment_expires_at === 'number'
          ? raw.payment_expires_at
          : typeof raw.paymentExpiresAt === 'number'
            ? raw.paymentExpiresAt
            : null,
      codExpiresAt:
        typeof raw.codExpiresAt === 'number' ? raw.codExpiresAt : null,
      delivery_lat:
        typeof raw.delivery_lat === 'number' ? raw.delivery_lat : null,
      delivery_lng:
        typeof raw.delivery_lng === 'number' ? raw.delivery_lng : null,
      distance_km: typeof raw.distance_km === 'number' ? raw.distance_km : null,
      travel_duration_seconds:
        typeof raw.travel_duration_seconds === 'number'
          ? raw.travel_duration_seconds
          : null,
      ...(typeof raw.courierDelayMinutes !== 'number' &&
      (raw.status === 'MENUNGGU' ||
        raw.status === 'PENDING_COD' ||
        raw.status === 'CONFIRMED_COD' ||
        raw.status === 'DITERIMA' ||
        raw.status === 'DIBUAT') &&
      typeof raw.eta_min_minutes === 'number' &&
      typeof raw.eta_max_minutes === 'number'
        ? {
            eta_min_minutes: raw.eta_min_minutes,
            eta_max_minutes: raw.eta_max_minutes,
            eta_label:
              typeof raw.eta_label === 'string' ? raw.eta_label : null,
          }
        : {}),
      subtotal: Number(raw.subtotal ?? 0),
      member_discount_amount: Number(raw.member_discount_amount ?? 0),
      free_drink_discount_amount: Number(raw.free_drink_discount_amount ?? 0),
      delivery_fee: Number(raw.delivery_fee ?? 0),
      grand_total: Number(raw.grand_total ?? 0),
      deliveryProofPhoto:
        typeof raw.deliveryProofPhoto === 'string'
          ? raw.deliveryProofPhoto
          : null,
      courierNote:
        typeof raw.courierNote === 'string' ? raw.courierNote : null,
      courierDelayMinutes:
        typeof raw.courierDelayMinutes === 'number'
          ? raw.courierDelayMinutes
          : null,
      courierNoteUpdatedAt:
        typeof raw.courierNoteUpdatedAt === 'number'
          ? raw.courierNoteUpdatedAt
          : null,
      arrivedAtGate: Boolean(raw.arrivedAtGate ?? raw.courierArrivedAtGate),
      courierArrivedAtGate: Boolean(
        raw.courierArrivedAtGate ?? raw.arrivedAtGate
      ),
      courierArrivedAtGateAt:
        typeof raw.courierArrivedAtGateAt === 'number'
          ? raw.courierArrivedAtGateAt
          : null,
      items_summary: Array.isArray(raw.items_summary) ? raw.items_summary : [],
    });

    return NextResponse.json(
      {
        order: {
          ...sanitized,
          created_at_ms: toEpochMs(raw.created_at ?? raw.updated_at),
          completed_at_ms: raw.completedAt
            ? toEpochMs(raw.completedAt)
            : sanitized.status === 'SELESAI'
              ? toEpochMs(raw.updated_at)
              : null,
        },
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, max-age=0',
        },
      }
    );
  } catch (error) {
    console.error('Public tracking fetch error:', error);
    return NextResponse.json(
      { error: 'Gagal memuat status pesanan.' },
      { status: 500 }
    );
  }
}
