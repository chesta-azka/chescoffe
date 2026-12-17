import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/auth/verifyAdmin';
import {
  isValidIndonesianWhatsApp,
  normalizeIndonesianPhone,
} from '@/lib/shipping';

export const runtime = 'nodejs';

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

  const updatePayload: Record<string, unknown> = {
    updated_at: FieldValue.serverTimestamp(),
  };

  if (typeof body.is_open === 'boolean') {
    updatePayload.is_open = body.is_open;
  }

  if (body.delivery_per_km_fee !== undefined) {
    const perKm = Number(body.delivery_per_km_fee);
    if (!Number.isFinite(perKm) || perKm < 0 || perKm > 100000) {
      return NextResponse.json(
        { error: 'Tarif ongkir per km harus antara Rp 0 hingga Rp 100.000.' },
        { status: 400 }
      );
    }
    updatePayload.delivery_per_km_fee = Math.round(perKm);
  }

  if (body.delivery_base_fee !== undefined) {
    const baseFee = Number(body.delivery_base_fee);
    if (!Number.isFinite(baseFee) || baseFee < 0 || baseFee > 500000) {
      return NextResponse.json(
        { error: 'Tarif zona dalam tidak valid.' },
        { status: 400 }
      );
    }
    updatePayload.delivery_base_fee = Math.round(baseFee);
  }

  if (typeof body.admin_whatsapp === 'string') {
    const rawWa = body.admin_whatsapp.trim();
    if (!isValidIndonesianWhatsApp(rawWa)) {
      return NextResponse.json(
        { error: 'Nomor WA Admin harus diawali 08... atau 628....' },
        { status: 400 }
      );
    }
    updatePayload.admin_whatsapp = normalizeIndonesianPhone(rawWa);
  }

  try {
    await adminDb
      .collection('store_settings')
      .doc('main')
      .set(updatePayload, { merge: true });

    return NextResponse.json({
      ok: true,
      updated_by: auth.admin.email,
    });
  } catch (error) {
    console.error('Admin update store settings error:', error);
    return NextResponse.json(
      { error: 'Gagal menyimpan pengaturan toko di Firestore.' },
      { status: 500 }
    );
  }
}
