import { NextRequest, NextResponse } from 'next/server';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/auth/verifyAdmin';
import { isValidOrderCodeFormat, maskCustomerName } from '@/lib/tracking';
import {
  isValidReviewPhotoUrl,
  sanitizePublicReview,
  summarizeReviews,
  validateReviewInput,
} from '@/lib/reviews';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';
import { logAuditEvent } from '@/lib/auditLog';
import type { PublicCustomerReview } from '@/types';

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
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return Date.now();
}

export async function GET(req: NextRequest) {
  const orderCodeParam = req.nextUrl.searchParams.get('orderCode');

  if (!adminDb) {
    if (orderCodeParam) {
      return NextResponse.json({ review: null }, { status: 200 });
    }
    return NextResponse.json(
      { reviews: [], totalReviews: 0, averageRating: 0 },
      { status: 200 }
    );
  }

  try {
    if (orderCodeParam) {
      const normalized = orderCodeParam.trim().toUpperCase();
      if (!isValidOrderCodeFormat(normalized)) {
        return NextResponse.json({ review: null }, { status: 200 });
      }
      const docSnap = await adminDb.collection('reviews').doc(normalized).get();
      if (!docSnap.exists) {
        return NextResponse.json({ review: null }, { status: 200 });
      }
      const raw = docSnap.data() as Record<string, unknown>;
      const review = sanitizePublicReview(
        {
          ...raw,
          createdAtMs: toEpochMs(raw.createdAt ?? raw.createdAtMs),
        },
        docSnap.id
      );
      return NextResponse.json({ review }, { status: 200 });
    }

    const snap = await adminDb
      .collection('reviews')
      .orderBy('createdAt', 'desc')
      .limit(30)
      .get();

    const reviews: PublicCustomerReview[] = snap.docs
      .map((docSnap) => {
        const raw = docSnap.data() as Record<string, unknown>;
        return sanitizePublicReview(
          {
            ...raw,
            createdAtMs: toEpochMs(raw.createdAt ?? raw.createdAtMs),
          },
          docSnap.id
        );
      })
      .filter((r): r is PublicCustomerReview => r !== null);

    const summary = summarizeReviews(reviews);
    return NextResponse.json(
      {
        reviews,
        totalReviews: summary.totalReviews,
        averageRating: summary.averageRating,
      },
      { status: 200 }
    );
  } catch (error) {
    console.warn('GET /api/reviews unavailable:', error);
    return NextResponse.json(
      { reviews: [], totalReviews: 0, averageRating: 0 },
      { status: 200 }
    );
  }
}

async function syncReviewStats(): Promise<void> {
  if (!adminDb) return;
  try {
    const snap = await adminDb.collection('reviews').get();
    const ratings: Array<{ rating: number }> = [];
    for (const docSnap of snap.docs) {
      const rating = Number(docSnap.data()?.rating ?? 0);
      if (Number.isInteger(rating) && rating >= 1 && rating <= 5) {
        ratings.push({ rating });
      }
    }
    const summary = summarizeReviews(ratings);
    await adminDb
      .collection('settings')
      .doc('stats')
      .set(
        {
          averageRating: summary.averageRating,
          totalReviews: summary.totalReviews,
          updated_at: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
  } catch (error) {
    console.warn('syncReviewStats warning:', error);
  }
}

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit({
    key: `reviews-create:${ip}`,
    limit: 3,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    void logAuditEvent({
      category: 'SECURITY',
      action: 'RATE_LIMIT_TRIGGERED',
      actor: ip,
      metadata: { path: '/api/reviews/create', retryAfterSeconds: rl.retryAfterSeconds },
    });
    return NextResponse.json(
      {
        error: `Terlalu banyak pengiriman ulasan dalam waktu singkat. Coba lagi dalam ${rl.retryAfterSeconds} detik.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rl.retryAfterSeconds) },
      }
    );
  }

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Layanan ulasan belum terhubung ke database.' },
      { status: 503 }
    );
  }

  let body: { orderCode?: unknown; rating?: unknown; comment?: unknown };
  try {
    body = (await req.json()) as {
      orderCode?: unknown;
      rating?: unknown;
      comment?: unknown;
    };
  } catch {
    return NextResponse.json(
      { error: 'Payload ulasan tidak valid.' },
      { status: 400 }
    );
  }

  const validation = validateReviewInput({
    orderCode: body.orderCode,
    rating: body.rating,
    comment: body.comment,
  });

  if (!validation.valid || !validation.orderCode || !validation.rating || !validation.comment) {
    return NextResponse.json(
      { error: validation.error || 'Data ulasan tidak valid.' },
      { status: 400 }
    );
  }

  const { orderCode, rating, comment } = validation;

  try {
    const existingReview = await adminDb.collection('reviews').doc(orderCode).get();
    if (existingReview.exists) {
      return NextResponse.json(
        { error: 'Pesanan ini sudah pernah diberi ulasan.' },
        { status: 409 }
      );
    }

    const [orderSnap, trackingSnap] = await Promise.all([
      adminDb.collection('orders').doc(orderCode).get(),
      adminDb.collection('public_tracking').doc(orderCode).get(),
    ]);

    const sourceData = orderSnap.exists
      ? (orderSnap.data() as Record<string, unknown>)
      : trackingSnap.exists
        ? (trackingSnap.data() as Record<string, unknown>)
        : null;

    if (!sourceData) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan.' },
        { status: 404 }
      );
    }

    const status = String(sourceData.status ?? '');
    if (status !== 'SELESAI' && status !== 'completed') {
      return NextResponse.json(
        { error: 'Ulasan hanya dapat dikirim setelah pesanan selesai.' },
        { status: 400 }
      );
    }

    const maskedName =
      typeof sourceData.masked_customer_name === 'string' &&
      sourceData.masked_customer_name.trim()
        ? sourceData.masked_customer_name.trim()
        : maskCustomerName(
            typeof sourceData.customer_name === 'string'
              ? sourceData.customer_name
              : 'Pelanggan'
          );

    // Optional member avatar photo lookup when Authorization header is provided
    let photoURL: string | null = null;
    const authHeader = req.headers.get('authorization');
    if (authHeader?.startsWith('Bearer ') && adminAuth) {
      const token = authHeader.slice('Bearer '.length).trim();
      if (token) {
        try {
          const decoded = await adminAuth.verifyIdToken(token);
          const userSnap = await adminDb.collection('users').doc(decoded.uid).get();
          const userPhoto = userSnap.data()?.photoURL;
          if (isValidReviewPhotoUrl(userPhoto)) {
            photoURL = userPhoto;
          } else if (isValidReviewPhotoUrl(decoded.picture)) {
            photoURL = decoded.picture;
          }
        } catch {
          // Proceed cleanly without avatar if token expired
        }
      }
    }

    const createdAtMs = Date.now();
    await adminDb.collection('reviews').doc(orderCode).set({
      orderCode,
      maskedName,
      rating,
      comment,
      photoURL,
      createdAtMs,
      createdAt: FieldValue.serverTimestamp(),
    });

    await syncReviewStats();

    return NextResponse.json(
      {
        ok: true,
        review: {
          orderCode,
          maskedName,
          rating,
          comment,
          photoURL,
          createdAtMs,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('POST /api/reviews error:', error);
    return NextResponse.json(
      { error: 'Gagal menyimpan ulasan Anda. Coba lagi sebentar.' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  const orderCode = req.nextUrl.searchParams.get('orderCode')?.trim().toUpperCase() ?? '';
  if (!isValidOrderCodeFormat(orderCode)) {
    return NextResponse.json(
      { error: 'Format kode pesanan tidak valid.' },
      { status: 400 }
    );
  }

  try {
    await adminDb.collection('reviews').doc(orderCode).delete();
    await syncReviewStats();
    return NextResponse.json({ ok: true, orderCode }, { status: 200 });
  } catch (error) {
    console.error('DELETE /api/reviews error:', error);
    return NextResponse.json(
      { error: 'Gagal menghapus ulasan.' },
      { status: 500 }
    );
  }
}
