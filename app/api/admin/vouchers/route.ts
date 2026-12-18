import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import { logAuditEvent } from '@/lib/auditLog';
import {
  isValidVoucherCodeFormat,
  normalizeVoucherCode,
  sanitizeVoucherPayload,
} from '@/lib/vouchers';
import type { Voucher } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function mapVoucherDoc(id: string, raw: Record<string, unknown>): Voucher {
  return {
    code: id,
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
    created_at:
      typeof raw.created_at === 'string' ? raw.created_at : undefined,
    updated_at:
      typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
  };
}

export async function GET(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  try {
    const snap = await adminDb.collection('vouchers').get();

    const toMs = (raw: unknown): number => {
      if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
      if (typeof raw === 'string') {
        const parsed = Date.parse(raw);
        return Number.isFinite(parsed) ? parsed : 0;
      }
      if (raw && typeof raw === 'object') {
        const ts = raw as { toMillis?: () => number; seconds?: number };
        if (typeof ts.toMillis === 'function') return ts.toMillis();
        if (typeof ts.seconds === 'number') return ts.seconds * 1000;
      }
      return 0;
    };

    const vouchers: Voucher[] = snap.docs
      .map((docSnap) => {
        const raw = docSnap.data() as Record<string, unknown>;
        return {
          voucher: mapVoucherDoc(docSnap.id, raw),
          sortMs: toMs(raw.created_at ?? raw.createdAt ?? raw.updated_at),
        };
      })
      .sort((a, b) => b.sortMs - a.sortMs)
      .map((entry) => entry.voucher);

    return NextResponse.json(
      { vouchers },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Admin GET vouchers error:', error);
    return NextResponse.json(
      { error: 'Gagal memuat daftar voucher.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400 }
    );
  }

  const parsed = sanitizeVoucherPayload(body, 0);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const ref = adminDb.collection('vouchers').doc(parsed.voucher.code);
    const existing = await ref.get();
    if (existing.exists) {
      return NextResponse.json(
        { error: `Kode voucher "${parsed.voucher.code}" sudah ada.` },
        { status: 409 }
      );
    }

    await ref.set({
      ...parsed.voucher,
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
      created_by: auth.admin.email,
    });

    void logAuditEvent({
      category: 'ADMIN',
      action: 'VOUCHER_CREATED',
      actor: auth.admin.email,
      metadata: { code: parsed.voucher.code, type: parsed.voucher.type, value: parsed.voucher.value },
    });

    return NextResponse.json(
      { ok: true, voucher: parsed.voucher },
      { status: 201 }
    );
  } catch (error) {
    console.error('Admin POST voucher error:', error);
    return NextResponse.json(
      { error: 'Gagal membuat voucher baru.' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400 }
    );
  }

  const code = normalizeVoucherCode(body.code);
  if (!isValidVoucherCodeFormat(code)) {
    return NextResponse.json(
      { error: 'Kode voucher tidak valid.' },
      { status: 400 }
    );
  }

  try {
    const ref = adminDb.collection('vouchers').doc(code);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: `Voucher "${code}" tidak ditemukan.` },
        { status: 404 }
      );
    }

    const current = mapVoucherDoc(snap.id, snap.data() as Record<string, unknown>);
    const mergedRaw: Record<string, unknown> = {
      ...current,
      ...body,
      code,
    };

    const parsed = sanitizeVoucherPayload(mergedRaw, current.usedCount);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    await ref.update({
      ...parsed.voucher,
      updated_at: FieldValue.serverTimestamp(),
      updated_by: auth.admin.email,
    });

    void logAuditEvent({
      category: 'ADMIN',
      action: 'VOUCHER_UPDATED',
      actor: auth.admin.email,
      metadata: { code, isActive: parsed.voucher.isActive, quota: parsed.voucher.quota },
    });

    return NextResponse.json({ ok: true, voucher: parsed.voucher });
  } catch (error) {
    console.error('Admin PATCH voucher error:', error);
    return NextResponse.json(
      { error: 'Gagal memperbarui voucher.' },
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

  const queryCode = req.nextUrl.searchParams.get('code');
  let code = normalizeVoucherCode(queryCode);
  if (!code) {
    try {
      const body = (await req.json()) as { code?: unknown };
      code = normalizeVoucherCode(body.code);
    } catch {
      // Ignore empty body
    }
  }

  if (!isValidVoucherCodeFormat(code)) {
    return NextResponse.json(
      { error: 'Kode voucher tidak valid.' },
      { status: 400 }
    );
  }

  try {
    await adminDb.collection('vouchers').doc(code).delete();
    void logAuditEvent({
      category: 'ADMIN',
      action: 'VOUCHER_DELETED',
      actor: auth.admin.email,
      metadata: { code },
    });
    return NextResponse.json({ ok: true, code });
  } catch (error) {
    console.error('Admin DELETE voucher error:', error);
    return NextResponse.json(
      { error: 'Gagal menghapus voucher.' },
      { status: 500 }
    );
  }
}
