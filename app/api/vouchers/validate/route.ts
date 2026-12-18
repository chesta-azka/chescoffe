import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import {
  evaluateVoucherDiscount,
  isValidVoucherCodeFormat,
  normalizeVoucherCode,
} from '@/lib/vouchers';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';
import { logAuditEvent } from '@/lib/auditLog';
import type { Voucher } from '@/types';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit({
    key: `vouchers-validate:${ip}`,
    limit: 5,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    void logAuditEvent({
      category: 'SECURITY',
      action: 'RATE_LIMIT_TRIGGERED',
      actor: ip,
      metadata: { path: '/api/vouchers/validate', retryAfterSeconds: rl.retryAfterSeconds },
    });
    return NextResponse.json(
      {
        valid: false,
        error: `Terlalu banyak percobaan cek voucher. Coba lagi dalam ${rl.retryAfterSeconds} detik.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rl.retryAfterSeconds) },
      }
    );
  }

  let body: { code?: unknown; subtotal?: unknown; deliveryFee?: unknown };
  try {
    body = (await req.json()) as {
      code?: unknown;
      subtotal?: unknown;
      deliveryFee?: unknown;
    };
  } catch {
    return NextResponse.json(
      { valid: false, error: 'Payload JSON tidak valid.' },
      { status: 400 }
    );
  }

  const code = normalizeVoucherCode(body.code);
  if (!isValidVoucherCodeFormat(code)) {
    return NextResponse.json(
      {
        valid: false,
        error: 'Format kode voucher tidak valid.',
      },
      { status: 400 }
    );
  }

  const subtotal = Math.max(0, Math.round(Number(body.subtotal ?? 0) || 0));
  const deliveryFee = Math.max(0, Math.round(Number(body.deliveryFee ?? 0) || 0));

  if (!adminDb) {
    return NextResponse.json(
      {
        valid: false,
        error: 'Layanan validasi voucher belum tersedia sementara.',
      },
      { status: 503 }
    );
  }

  try {
    const snap = await adminDb.collection('vouchers').doc(code).get();
    if (!snap.exists) {
      return NextResponse.json(
        {
          valid: false,
          error: `Voucher "${code}" tidak ditemukan.`,
        },
        { status: 404 }
      );
    }

    const raw = snap.data() as Record<string, unknown>;
    const voucher: Voucher = {
      code: snap.id,
      type:
        raw.type === 'FIXED' || raw.type === 'PERCENT' || raw.type === 'FREE_ONGKIR'
          ? raw.type
          : 'FIXED',
      value: Number(raw.value ?? 0),
      maxDiscount:
        typeof raw.maxDiscount === 'number' ? raw.maxDiscount : null,
      minOrder: Number(raw.minOrder ?? 0),
      quota: Number(raw.quota ?? 0),
      usedCount: Number(raw.usedCount ?? 0),
      expiresAt: typeof raw.expiresAt === 'string' ? raw.expiresAt : null,
      isActive: raw.isActive !== false,
    };

    const evaluation = evaluateVoucherDiscount({
      voucher,
      subtotal,
      deliveryFee,
    });

    if (!evaluation.valid) {
      return NextResponse.json(
        {
          valid: false,
          error: evaluation.error || 'Voucher tidak dapat digunakan.',
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      valid: true,
      code: voucher.code,
      discountAmount: evaluation.totalDiscount,
      voucher: {
        code: voucher.code,
        type: voucher.type,
        value: voucher.value,
        maxDiscount: voucher.maxDiscount,
        minOrder: voucher.minOrder,
      },
      productDiscount: evaluation.productDiscount,
      shippingDiscount: evaluation.shippingDiscount,
      totalDiscount: evaluation.totalDiscount,
      label: evaluation.label,
    });
  } catch (error) {
    console.error('Validate voucher error:', error);
    return NextResponse.json(
      {
        valid: false,
        error: 'Gagal memeriksa kode voucher. Coba beberapa saat lagi.',
      },
      { status: 500 }
    );
  }
}
