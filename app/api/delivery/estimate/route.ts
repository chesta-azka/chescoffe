import { NextRequest, NextResponse } from 'next/server';
import {
  evaluateRealRoadDeliveryRules,
  type DeliveryRuleItemInput,
} from '@/lib/deliveryRules';
import { isValidCoordinate } from '@/lib/shipping';
import { computeSafeEtaRange } from '@/lib/eta';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';
import type { ProductCategory, ProductVariantId } from '@/types';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit({
    key: `delivery-estimate:${clientIp}`,
    limit: 30,
    windowMs: 60_000,
  });

  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Terlalu banyak permintaan estimasi ongkir. Coba beberapa detik lagi.' },
      {
        status: 429,
        headers: { 'Retry-After': String(rl.retryAfterSeconds) },
      }
    );
  }

  let body: {
    lat?: unknown;
    lng?: unknown;
    subtotal?: unknown;
    fulfillmentType?: unknown;
    items?: unknown;
  };

  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: 'Payload estimasi ongkir tidak valid.' },
      { status: 400 }
    );
  }

  const fulfillmentType: 'delivery' | 'pickup' =
    body.fulfillmentType === 'pickup' ? 'pickup' : 'delivery';

  const lat = Number(body.lat);
  const lng = Number(body.lng);

  if (fulfillmentType === 'delivery' && !isValidCoordinate(lat, lng)) {
    return NextResponse.json(
      { error: 'Koordinat lokasi tujuan tidak valid.' },
      { status: 400 }
    );
  }

  const subtotal = Math.max(0, Math.round(Number(body.subtotal ?? 0) || 0));
  const rawItems = Array.isArray(body.items) ? body.items.slice(0, 30) : [];
  const items: DeliveryRuleItemInput[] = rawItems.map((entry) => {
    const rec = (entry ?? {}) as Record<string, unknown>;
    const variantId: ProductVariantId | undefined =
      rec.variant_id === 'cup' ||
      rec.variant_id === '250ml' ||
      rec.variant_id === '1liter'
        ? rec.variant_id
        : undefined;
    const category: ProductCategory | undefined =
      rec.category === 'Coffee' ||
      rec.category === 'Non-Coffee' ||
      rec.category === 'Literan'
        ? rec.category
        : undefined;
    return {
      variant_id: variantId,
      category,
      quantity: Math.max(1, Math.min(20, Math.round(Number(rec.quantity ?? 1) || 1))),
    };
  });

  try {
    const result = await evaluateRealRoadDeliveryRules({
      fulfillmentType,
      lat: Number.isFinite(lat) ? lat : 0,
      lng: Number.isFinite(lng) ? lng : 0,
      subtotal,
      items,
      timeoutMs: 4000,
    });

    const eta = computeSafeEtaRange({
      fulfillmentType,
      durationSeconds:
        result.route.durationSeconds ??
        (typeof result.route.durationMinutes === 'number'
          ? result.route.durationMinutes * 60
          : null),
      distanceKm: result.evaluation.distanceKm,
    });

    return NextResponse.json(
      {
        route: result.route,
        evaluation: result.evaluation,
        eta,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('POST /api/delivery/estimate error:', error);
    return NextResponse.json(
      { error: 'Gagal menghitung estimasi jarak pengantaran.' },
      { status: 500 }
    );
  }
}
