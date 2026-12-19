import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import { logAuditEvent } from '@/lib/auditLog';
import { DEFAULT_STORE_SETTINGS } from '@/lib/seed-data';
import { sanitizeTextInput } from '@/lib/security';
import {
  isValidCoordinate,
  isValidIndonesianWhatsApp,
  normalizeIndonesianPhone,
} from '@/lib/shipping';
import { isStoreOpenFromMode, parseStoreMode } from '@/lib/store-mode';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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

  if (body.seedDefaults === true) {
    try {
      await Promise.all([
        adminDb
          .collection('store_settings')
          .doc('main')
          .set(
            {
              ...DEFAULT_STORE_SETTINGS,
              updated_at: FieldValue.serverTimestamp(),
            },
            { merge: true }
          ),
        adminDb
          .collection('settings')
          .doc('store')
          .set(
            {
              isOpen: DEFAULT_STORE_SETTINGS.is_open,
              updated_at: FieldValue.serverTimestamp(),
            },
            { merge: true }
          ),
      ]);
      return NextResponse.json({
        ok: true,
        seeded: true,
        updated_by: auth.admin.email,
      });
    } catch (error) {
      console.error('Admin seed store settings error:', error);
      return NextResponse.json(
        { error: 'Gagal menyinkronkan pengaturan awal toko.' },
        { status: 500 }
      );
    }
  }

  const updatePayload: Record<string, unknown> = {
    updated_at: FieldValue.serverTimestamp(),
  };

  const parsedMode = parseStoreMode(body.store_mode ?? body.storeMode);
  if (parsedMode) {
    updatePayload.store_mode = parsedMode;
    updatePayload.is_open = isStoreOpenFromMode(parsedMode);
  } else if (typeof body.is_open === 'boolean') {
    updatePayload.is_open = body.is_open;
    updatePayload.store_mode = body.is_open ? 'OPEN' : 'CLOSED';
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

  if (body.max_delivery_km !== undefined) {
    const maxKm = Number(body.max_delivery_km);
    if (!Number.isFinite(maxKm) || maxKm < 1 || maxKm > 100) {
      return NextResponse.json(
        { error: 'Jarak maksimal pengantaran harus antara 1–100 km.' },
        { status: 400 }
      );
    }
    updatePayload.max_delivery_km = Math.round(maxKm);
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

  if (typeof body.pickup_gate_name === 'string') {
    const gateName = sanitizeTextInput(body.pickup_gate_name, 120);
    if (gateName.length < 2) {
      return NextResponse.json(
        { error: 'Nama titik gerbang pick-up minimal 2 karakter.' },
        { status: 400 }
      );
    }
    updatePayload.pickup_gate_name = gateName;
  }

  if (
    body.pickup_gate_lat !== undefined &&
    body.pickup_gate_lng !== undefined
  ) {
    const lat = Number(body.pickup_gate_lat);
    const lng = Number(body.pickup_gate_lng);
    if (!isValidCoordinate(lat, lng)) {
      return NextResponse.json(
        { error: 'Koordinat lokasi gerbang pick-up tidak valid.' },
        { status: 400 }
      );
    }
    updatePayload.pickup_gate_lat = lat;
    updatePayload.pickup_gate_lng = lng;
  }

  if (typeof body.first_buyer_promo_enabled === 'boolean') {
    updatePayload.first_buyer_promo_enabled = body.first_buyer_promo_enabled;
  }

  if (typeof body.first_buyer_promo_type === 'string') {
    if (
      body.first_buyer_promo_type !== 'FIXED' &&
      body.first_buyer_promo_type !== 'PERCENT'
    ) {
      return NextResponse.json(
        { error: 'Tipe promo order pertama harus FIXED atau PERCENT.' },
        { status: 400 }
      );
    }
    updatePayload.first_buyer_promo_type = body.first_buyer_promo_type;
  }

  if (body.first_buyer_promo_value !== undefined) {
    const val = Number(body.first_buyer_promo_value);
    if (!Number.isFinite(val) || val < 0 || val > 500000) {
      return NextResponse.json(
        { error: 'Nilai promo order pertama tidak valid.' },
        { status: 400 }
      );
    }
    updatePayload.first_buyer_promo_value = Math.round(val);
  }

  if (body.first_buyer_promo_max_discount !== undefined) {
    const maxDisc = Number(body.first_buyer_promo_max_discount);
    if (!Number.isFinite(maxDisc) || maxDisc < 1000 || maxDisc > 500000) {
      return NextResponse.json(
        { error: 'Batas maksimal diskon order pertama minimal Rp 1.000.' },
        { status: 400 }
      );
    }
    updatePayload.first_buyer_promo_max_discount = Math.round(maxDisc);
  }

  if (body.cod_max_amount !== undefined || body.codMaxAmount !== undefined) {
    const rawCodMax = Number(body.cod_max_amount ?? body.codMaxAmount);
    if (!Number.isFinite(rawCodMax) || rawCodMax < 10000 || rawCodMax > 1000000) {
      return NextResponse.json(
        { error: 'Batas maksimal COD harus antara Rp 10.000 hingga Rp 1.000.000.' },
        { status: 400 }
      );
    }
    updatePayload.cod_max_amount = Math.round(rawCodMax);
  }

  try {
    const writes: Promise<unknown>[] = [
      adminDb
        .collection('store_settings')
        .doc('main')
        .set(updatePayload, { merge: true }),
    ];

    if (
      typeof updatePayload.is_open === 'boolean' ||
      typeof updatePayload.cod_max_amount === 'number'
    ) {
      writes.push(
        adminDb
          .collection('settings')
          .doc('store')
          .set(
            {
              ...(typeof updatePayload.is_open === 'boolean'
                ? {
                    isOpen: updatePayload.is_open,
                    storeMode: updatePayload.store_mode,
                  }
                : {}),
              ...(typeof updatePayload.cod_max_amount === 'number'
                ? {
                    codMaxAmount: updatePayload.cod_max_amount,
                    cod_max_amount: updatePayload.cod_max_amount,
                  }
                : {}),
              updated_at: FieldValue.serverTimestamp(),
            },
            { merge: true }
          )
      );
    }

    await Promise.all(writes);

    void logAuditEvent({
      category: 'ADMIN',
      action:
        typeof updatePayload.is_open === 'boolean'
          ? updatePayload.store_mode === 'PICKUP_ONLY'
            ? 'STORE_PICKUP_ONLY'
            : updatePayload.is_open
              ? 'STORE_OPENED'
              : 'STORE_CLOSED'
          : 'STORE_SETTINGS_UPDATED',
      actor: auth.admin.email,
      metadata: {
        is_open: typeof updatePayload.is_open === 'boolean' ? updatePayload.is_open : undefined,
        store_mode: typeof updatePayload.store_mode === 'string' ? updatePayload.store_mode : undefined,
        changedFields: Object.keys(updatePayload).filter((k) => k !== 'updated_at').join(', '),
      },
    });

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
